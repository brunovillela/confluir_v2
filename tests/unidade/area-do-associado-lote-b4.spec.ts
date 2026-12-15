import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

import { expect, test } from "playwright/test"

import {
  ajudaDaRotaPortal,
  areasAjudaPortal,
  artigoForaDaAjuda,
  mapaAjudaPortal,
  parteDoArtigoPortal,
  saidaDaAjudaPortal,
} from "@/lib/ajuda/mapa-portal"
import { parteDoLink } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote B4 da análise da Área do associado: testes que amarram
// as regras do portal ao código.
// - Item 15: toda action e toda rota do portal passa pela trava da parte
//   (bloqueioDaParte), ou está numa lista de exceções com o motivo.
// - Item 52: as regras da Ajuda do portal (mapa-portal.ts).
// - Item 59: a renderização vai ao Auth uma vez só, para as sessões e para o
//   carimbo de auditoria (src/lib/auth.ts e src/lib/sessao-atual.ts).
// As actions e o auth.ts dependem do banco e de "server-only": a conferência
// deles é estática, lendo o arquivo.

const raiz = process.cwd()
const APP = join(raiz, "src", "app")
/** Fim de linha do Windows vira \n: as expressões abaixo contam com ele. */
const ler = (arquivo: string) => readFileSync(arquivo, "utf8").replace(/\r\n/g, "\n")
/** O arquivo relativo a src/app, com barras normais: as chaves das listas abaixo. */
const relApp = (arquivo: string) => relative(APP, arquivo).split(sep).join("/")

function arquivosDe(dir: string, aceita: (nome: string) => boolean): string[] {
  const saida: string[] = []
  const andar = (d: string) => {
    for (const nome of readdirSync(d)) {
      const p = join(d, nome)
      if (statSync(p).isDirectory()) andar(p)
      else if (aceita(nome)) saida.push(p)
    }
  }
  andar(dir)
  return saida.sort()
}

/**
 * O código sem os comentários: um bloqueioDaParte( citado num comentário não
 * guarda nada. Uma passada só, da esquerda para a direita: o que abre
 * primeiro ganha — texto entre aspas fica (um "https://" não vira
 * comentário), comentário sai.
 */
function semComentarios(codigo: string): string {
  return codigo.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_m, texto: string | undefined) => texto ?? ""
  )
}

/** A diretiva de verdade, no começo da linha — não a citada em comentário (regras.ts, validacao.ts…). */
const DIRETIVA = /^["']use server["']/m

type Trecho = { nome: string; exportado: boolean; funcao: boolean; corpo: string }

/** Começo de declaração de topo: tudo o que está dentro de função vem recuado. */
const INICIO_DE_TOPO = /^(?:export|async|function|const|let|var|type|interface|class|enum|import)\b/
const NOME_DO_TRECHO =
  /^(export\s+)?(?:default\s+)?(?:async\s+)?(?:(function)\s*\*?\s*|(?:const|let|var|class|type|interface|enum)\s+)([A-Za-z_$][\w$]*)/

/** O código (já sem comentários) fatiado pelas declarações de topo, cada uma com o corpo até a próxima. */
function trechosDeTopo(codigo: string): Trecho[] {
  const saida: Trecho[] = []
  let atual: (Omit<Trecho, "corpo"> & { linhas: string[] }) | null = null
  const fechar = () => {
    if (atual) saida.push({ nome: atual.nome, exportado: atual.exportado, funcao: atual.funcao, corpo: atual.linhas.join("\n") })
  }
  for (const linha of codigo.split("\n")) {
    if (INICIO_DE_TOPO.test(linha)) {
      fechar()
      const m = NOME_DO_TRECHO.exec(linha)
      atual = m ? { nome: m[3], exportado: Boolean(m[1]), funcao: Boolean(m[2]), linhas: [linha] } : null
    } else if (atual) {
      atual.linhas.push(linha)
    }
  }
  fechar()
  return saida
}

const GUARDA = "bloqueioDaParte("

/**
 * Os ajudantes de guarda do arquivo: as funções NÃO exportadas cujo corpo
 * chama bloqueioDaParte( — direto ou por outro ajudante (repete até
 * estabilizar). Hoje: bloqueio, bloqueioDoAtendimento, bloqueioDaEmergencia,
 * donoDaConta, bloqueioDaHospedagem e bloqueioDoEmailDeVotacao.
 */
function ajudantesDeGuarda(trechos: Trecho[]): Set<string> {
  const ajudantes = new Set<string>()
  for (let mudou = true; mudou; ) {
    mudou = false
    for (const t of trechos) {
      if (t.exportado || ajudantes.has(t.nome) || !chamaGuarda(t.corpo, ajudantes)) continue
      ajudantes.add(t.nome)
      mudou = true
    }
  }
  return ajudantes
}

function chamaGuarda(corpo: string, ajudantes: Set<string>): boolean {
  if (corpo.includes(GUARDA)) return true
  return [...ajudantes].some((nome) => new RegExp(`(^|[^\\w$.])${nome}\\(`).test(corpo))
}

type ConferenciaDasAcoes = {
  /** As actions exportadas do arquivo. */
  exportadas: string[]
  /** Exportada que não chama a guarda nem um ajudante, e não está na lista. */
  semGuarda: string[]
  /** export const/default/{…}: o Next aceita, mas a conferência abaixo não enxerga. */
  proibidas: string[]
  /** Nome na lista de exceções que não existe mais ou que já chama a guarda. */
  listaVelha: string[]
}

/** A conferência de um arquivo "use server": pura, para os casos de exemplo abaixo também morderem. */
function conferirAcoes(arquivo: string, codigo: string, isentas: Record<string, string> = {}): ConferenciaDasAcoes {
  const limpo = semComentarios(codigo.replace(/\r\n/g, "\n"))
  const trechos = trechosDeTopo(limpo)
  const ajudantes = ajudantesDeGuarda(trechos)
  const acoes = trechos.filter((t) => t.exportado && t.funcao)
  const proibidas = limpo
    .split("\n")
    .filter((l) => /^export\s+(?:const|let|var|default|class|enum)\b|^export\s*(?:\{|\*)/.test(l))
    .map((l) => `${arquivo}: ${l.trim().slice(0, 80)}`)
  const semGuarda = acoes
    .filter((t) => !(t.nome in isentas) && !chamaGuarda(t.corpo, ajudantes))
    .map((t) => `${arquivo} › ${t.nome}`)
  const listaVelha = Object.keys(isentas).flatMap((nome) => {
    const acao = acoes.find((t) => t.nome === nome)
    if (!acao) return [`${arquivo} › ${nome}: não existe mais`]
    return chamaGuarda(acao.corpo, ajudantes) ? [`${arquivo} › ${nome}: já chama a guarda`] : []
  })
  return { exportadas: acoes.map((t) => t.nome), semGuarda, proibidas, listaVelha }
}

/**
 * Actions que não passam pela trava da parte DE PROPÓSITO, com o motivo.
 * Action nova sem bloqueioDaParte: ou chama a guarda, ou entra aqui.
 */
const ACOES_ISENTAS: Record<string, Record<string, string>> = {
  "portal/actions.ts": {
    loginFiliadoSenha: "entrada no portal: só confere o portal fora do ar (portalForaDoAr)",
    pedirCodigoFiliado: "entrada no portal: só confere o portal fora do ar (portalForaDoAr)",
    confirmarCodigoFiliado: "entrada no portal: só confere o portal fora do ar (portalForaDoAr)",
  },
  "portal/acompanhamento/actions.ts": {
    desistirAction: "desistência da filiação coletiva: direito com prazo",
  },
  "portal/avisos/actions.ts": {
    marcarAvisosLidosAction: "marcar aviso como lido não muda dado do associado",
    marcarAvisosDoLinkLidosAction: "marcar aviso como lido não muda dado do associado",
    marcarTodosAvisosLidosAction: "marcar aviso como lido não muda dado do associado",
  },
  "portal/avisos/preferencias/actions.ts": {
    salvarPreferenciasPortalAction: "deixar de receber avisos (opt-out) vale sempre",
  },
  "portal/lgpd/actions.ts": {
    alterarComunicadosPortal: "deixar de receber comunicados (opt-out) é direito do titular",
  },
  "portal/desfiliacao/actions.ts": {
    desistirFiliacaoColetiva: "desistência da filiação coletiva: direito com prazo",
    linkDesistenciaAction: "só a gestão, no Ver como filiado: o associado não grava nada",
  },
  "portal/eventos/actions.ts": {
    cancelarAction: "cancelar a inscrição solta a vaga: nunca é bloqueado",
  },
  "portal/hospedagem/actions.ts": {
    cancelarMeuCupom: "cancelar nunca é bloqueado: barrar faria a reserva virar falta e punição",
    cancelarReservaPortal: "cancelar nunca é bloqueado: barrar faria a reserva virar falta e punição",
    cancelarEsperaPortal: "cancelar nunca é bloqueado: barrar faria a reserva virar falta e punição",
  },
}

/** Arquivos inteiros fora da trava, com o motivo. */
const ARQUIVOS_ISENTOS: Record<string, string> = {
  "portal/oposicao/actions.ts": "contribuição assistencial: fluxo próprio do trabalhador, fora das partes do portal",
}

/** Fora de src/app/portal, mas do associado: a vaga da lista de espera pelo link do e-mail. */
const ACOES_DE_FORA = [join(APP, "hospedagem", "oferta", "[token]", "actions.ts")]

function arquivosDeAcoes(): { arquivo: string; codigo: string }[] {
  return [...arquivosDe(join(APP, "portal"), (n) => /\.tsx?$/.test(n)), ...ACOES_DE_FORA]
    .map((p) => ({ arquivo: relApp(p), codigo: ler(p) }))
    .filter(({ codigo }) => DIRETIVA.test(semComentarios(codigo)))
}

test.describe("Área do associado: toda action do portal passa pela trava da parte (item 15)", () => {
  test("cada action exportada chama bloqueioDaParte, um ajudante que a chama, ou está na lista com o motivo", () => {
    const arquivos = arquivosDeAcoes()
    // Sem isto, um erro na varredura (nenhum arquivo achado) passaria calado.
    expect(arquivos.length).toBeGreaterThanOrEqual(13)
    const nomes = arquivos.map((a) => a.arquivo)
    for (const conhecido of [...Object.keys(ACOES_ISENTAS), ...Object.keys(ARQUIVOS_ISENTOS), "hospedagem/oferta/[token]/actions.ts"]) {
      expect(nomes, "arquivo da lista não existe mais ou perdeu o \"use server\"").toContain(conhecido)
    }

    const semGuarda: string[] = []
    const proibidas: string[] = []
    const listaVelha: string[] = []
    const vazios: string[] = []
    for (const { arquivo, codigo } of arquivos) {
      const r = conferirAcoes(arquivo, codigo, ACOES_ISENTAS[arquivo])
      proibidas.push(...r.proibidas)
      if (r.exportadas.length === 0) vazios.push(arquivo)
      if (arquivo in ARQUIVOS_ISENTOS) continue
      semGuarda.push(...r.semGuarda)
      listaVelha.push(...r.listaVelha)
    }
    expect(vazios, "arquivo \"use server\" sem nenhuma action achada: a varredura não o leu direito").toEqual([])
    expect(
      semGuarda,
      "action do portal sem a trava da parte: chame bloqueioDaParte (direto ou por um ajudante do arquivo) " +
        "ou ponha o nome em ACOES_ISENTAS, com o motivo"
    ).toEqual([])
    expect(proibidas, "num arquivo \"use server\" do portal, exporte as actions como export async function").toEqual([])
    expect(listaVelha, "ACOES_ISENTAS desatualizada: tire o nome da lista").toEqual([])
  })

  test("nenhuma action escrita dentro de página ou componente do portal (ela escaparia da conferência)", () => {
    const inline = arquivosDe(join(APP, "portal"), (n) => /\.tsx?$/.test(n))
      .filter((p) => /^[ \t]+["']use server["']/m.test(semComentarios(ler(p))))
      .map(relApp)
    expect(inline, "mova a action para um actions.ts, onde a trava é conferida").toEqual([])
  })

  test("a conferência morde: exemplos com e sem a trava", () => {
    const sem = conferirAcoes(
      "x.ts",
      `"use server"\n\nexport async function gravar(fd: FormData) {\n  await salvar(fd)\n}\n`
    )
    expect(sem.semGuarda).toEqual(["x.ts › gravar"])

    // Guarda por uma cadeia de ajudantes do mesmo arquivo.
    const cadeia = conferirAcoes(
      "x.ts",
      [
        `"use server"`,
        `function trava() {`,
        `  return bloqueioDaParte("cadastro")`,
        `}`,
        `async function dono() {`,
        `  const b = await trava()`,
        `  return b`,
        `}`,
        `export async function gravar() {`,
        `  if (await dono()) return`,
        `}`,
      ].join("\n")
    )
    expect(cadeia.semGuarda).toEqual([])

    // Citada só em comentário não vale; nem o método de outro objeto com o mesmo nome.
    const comentario = conferirAcoes(
      "x.ts",
      [
        `"use server"`,
        `function trava() {`,
        `  return bloqueioDaParte("cadastro")`,
        `}`,
        `/** Sem bloqueioDaParte("cadastro") de propósito. */`,
        `export async function gravar() {`,
        `  // await bloqueioDaParte("cadastro")`,
        `  await outro.trava()`,
        `}`,
      ].join("\n")
    )
    expect(comentario.semGuarda).toEqual(["x.ts › gravar"])

    const exportConst = conferirAcoes("x.ts", `"use server"\nexport const gravar = async () => {}\n`)
    expect(exportConst.proibidas).toHaveLength(1)

    const velha = conferirAcoes(
      "x.ts",
      `"use server"\nexport async function guardada() {\n  await bloqueioDaParte("cadastro")\n}\n`,
      { sumiu: "motivo", guardada: "motivo" }
    )
    expect(velha.listaVelha).toEqual(["x.ts › sumiu: não existe mais", "x.ts › guardada: já chama a guarda"])

    // A diretiva citada em comentário não faz do arquivo um arquivo de actions.
    expect(DIRETIVA.test(semComentarios(`/**\n * Sem "use server": é importado pelo cliente.\n */\nexport const x = 1\n`))).toBe(false)
    expect(semComentarios(`const url = "https://exemplo.org" // fim`)).toBe(`const url = "https://exemplo.org" `)
  })
})

/** Rotas (route.ts) que não conferem a parte DE PROPÓSITO, com o motivo. */
const ROTAS_ISENTAS: Record<string, string> = {
  "portal/lgpd/meus-dados/route.ts": "portabilidade dos dados: direito do titular, a parte LGPD não se desabilita",
  "portal/oposicao/comprovante/[id]/carta/route.ts": "comprovante da oposição: fluxo do trabalhador, fora das partes",
  "portal/oposicao/comprovante/[id]/pdf/route.ts": "comprovante da oposição: fluxo do trabalhador, fora das partes",
}

/** O anexo do Atendimento lê a configuração inteira (lerConfigPortal) para conferir a parte e o portal. */
const GUARDAS_DE_ROTA = ["bloqueioDaParte(", "estadoDaParte(", "configDaParte(", "lerConfigPortal("]

test.describe("Área do associado: toda rota do portal confere a parte (item 15)", () => {
  test("cada route.ts confere a parte, ou está na lista com o motivo", () => {
    const rotas = arquivosDe(join(APP, "portal"), (n) => n === "route.ts")
    expect(rotas.length).toBeGreaterThanOrEqual(8)
    const semGuarda: string[] = []
    const listaVelha: string[] = []
    for (const p of rotas) {
      const arquivo = relApp(p)
      const codigo = semComentarios(ler(p))
      const confere = GUARDAS_DE_ROTA.some((g) => codigo.includes(g))
      if (arquivo in ROTAS_ISENTAS) {
        if (confere) listaVelha.push(`${arquivo}: já confere a parte`)
      } else if (!confere) {
        semGuarda.push(arquivo)
      }
    }
    for (const arquivo of Object.keys(ROTAS_ISENTAS)) {
      if (!existsSync(join(APP, ...arquivo.split("/")))) listaVelha.push(`${arquivo}: não existe mais`)
    }
    expect(
      semGuarda,
      "rota do portal sem a trava da parte: chame bloqueioDaParte ou estadoDaParte, ou ponha em ROTAS_ISENTAS com o motivo"
    ).toEqual([])
    expect(listaVelha, "ROTAS_ISENTAS desatualizada: tire a rota da lista").toEqual([])
  })
})

/** Os page.tsx de src/app/portal, com a rota de cada um ([id] vira um segmento qualquer). */
function paginasDoPortal(): { rota: string; arquivo: string }[] {
  return arquivosDe(join(APP, "portal"), (n) => n === "page.tsx").map((arquivo) => {
    const dir = relApp(join(arquivo, ".."))
    return { rota: `/${dir.replace(/\[[^\]]+\]/g, "x")}`, arquivo }
  })
}

test.describe("Área do associado: páginas sem parte são só as conhecidas (item 15)", () => {
  // Página nova fora das rotas de PARTES_PORTAL escaparia do estado da parte
  // (o layout, o menu e a conferência das páginas acima): ou ela ganha uma
  // parte, ou entra aqui de propósito.
  test("parteDoLink nulo só na entrada, no acompanhamento e no Como entrar", () => {
    const semParte = paginasDoPortal()
      .filter(({ rota }) => parteDoLink(rota) === null)
      .map(({ rota }) => rota)
      .sort()
    expect(
      semParte,
      "página do portal sem parte: ponha a rota numa parte de PARTES_PORTAL ou acrescente-a a esta lista"
    ).toEqual(["/portal", "/portal/acompanhamento", "/portal/como-entrar"])
  })
})

test.describe("Ajuda do portal: para onde vai quem não achou a resposta (item 52)", () => {
  test("primeiro acesso pendente: os canais de O sindicato, não o Atendimento", () => {
    const saida = saidaDaAjudaPortal([], { primeiroAcessoPendente: true })
    expect(saida.canal).toBe("sindicato")
    expect(saida.href).toBe("/portal/sindicato")
  })

  test("Atendimento desabilitado: O sindicato", () => {
    expect(saidaDaAjudaPortal(["atendimento"]).canal).toBe("sindicato")
  })

  test("os dois desabilitados (salvarParte recusa, mas se acontecer): vale o Atendimento", () => {
    expect(saidaDaAjudaPortal(["atendimento", "sindicato"]).canal).toBe("atendimento")
  })

  test("sem nada desabilitado: o Atendimento, já com o formulário aberto", () => {
    const saida = saidaDaAjudaPortal()
    expect(saida.canal).toBe("atendimento")
    expect(saida.href).toBe("/portal/atendimento?nova=1")
  })
})

test.describe("Ajuda do portal: a parte de cada artigo (item 52)", () => {
  test("a Desfiliação, artigo da área Contribuição, é de Minha filiação", () => {
    expect(parteDoArtigoPortal("contribuicao", "desfiliacao")).toBe("desfiliacao")
    expect(parteDoArtigoPortal("contribuicao")).toBe("contribuicao")
  })

  test("as boas-vindas seguem o Início (não se desabilita); Como entrar não é de parte nenhuma", () => {
    expect(parteDoArtigoPortal("visao-geral")).toBe("inicio")
    expect(parteDoArtigoPortal("visao-geral", "como-entrar")).toBeNull()
  })

  test("Contribuição desabilitada: a área fica, só com a Desfiliação (um direito)", () => {
    const contribuicao = areasAjudaPortal(["contribuicao"]).find((a) => a.slug === "contribuicao")
    expect(contribuicao?.artigos.map((a) => a.slug)).toEqual(["desfiliacao"])
    expect(artigoForaDaAjuda("contribuicao", "desfiliacao", ["contribuicao"])).toBe(false)
    expect(artigoForaDaAjuda("contribuicao", "index", ["contribuicao"])).toBe(true)
  })
})

test.describe("Ajuda do portal: o \"?\" de cada seção (item 52)", () => {
  test("toda seção do mapa acha o artigo no manifesto (slug renomeado quebra aqui)", () => {
    const mapa = mapaAjudaPortal()
    expect(mapa.map((e) => e.prefixo).sort()).toEqual(
      [
        "/portal/inicio",
        "/portal/sindicato",
        "/portal/primeiro-acesso",
        "/portal/cadastro",
        "/portal/carteirinha",
        "/portal/contribuicao",
        "/portal/hospedagem",
        "/portal/convenios",
        "/portal/saude",
        "/portal/votacao",
        "/portal/eventos",
        "/portal/noticias",
        "/portal/atendimento",
        "/portal/avisos",
        "/portal/oposicao",
        "/portal/lgpd",
        "/portal/desfiliacao",
      ].sort()
    )
    const href = (prefixo: string) => mapa.find((e) => e.prefixo === prefixo)?.href
    expect(href("/portal/desfiliacao")).toBe("/portal/ajuda/contribuicao/desfiliacao")
    expect(href("/portal/sindicato")).toBe("/portal/ajuda/visao-geral")
    expect(href("/portal/primeiro-acesso")).toBe("/portal/ajuda/visao-geral")
  })

  test("parte desabilitada: a seção dela sai do mapa, as outras ficam", () => {
    const semContribuicao = mapaAjudaPortal(["contribuicao"]).map((e) => e.prefixo)
    expect(semContribuicao).toContain("/portal/desfiliacao")
    expect(semContribuicao).not.toContain("/portal/contribuicao")
    expect(mapaAjudaPortal(["hospedagem"]).map((e) => e.prefixo)).not.toContain("/portal/hospedagem")
  })

  test("o prefixo casa por segmento; subpágina herda o artigo da seção", () => {
    const mapa = mapaAjudaPortal()
    expect(ajudaDaRotaPortal(mapa, "/portal/eventosX")).toEqual({ href: "/portal/ajuda", titulo: null })
    expect(ajudaDaRotaPortal(mapa, "/portal/hospedagem/reserva/1").href).toBe("/portal/ajuda/hospedagem")
  })
})

test.describe("Layout raiz: uma ida ao Auth por renderização (item 59)", () => {
  const AUTH = semComentarios(ler(join(raiz, "src", "lib", "auth.ts")))
  // O carimbo de auditoria do createAdminClient (usuarioIdAtual → authUserAtual)
  // também lê o usuário: as duas leituras precisam ser a mesma, com um cache só.
  const SESSAO = semComentarios(ler(join(raiz, "src", "lib", "sessao-atual.ts")))
  const trecho = (nome: string) => trechosDeTopo(AUTH).find((t) => t.nome === nome)?.corpo ?? ""
  const trechoDaSessao = (nome: string) => trechosDeTopo(SESSAO).find((t) => t.nome === nome)?.corpo ?? ""
  const idasAoAuth = (codigo: string) => codigo.split("auth.getUser()").length - 1

  test("só usuarioDaRequisicao, com cache, vai ao Auth (sessões e auditoria juntas)", () => {
    expect(idasAoAuth(AUTH) + idasAoAuth(SESSAO)).toBe(1)
    const ida = trechoDaSessao("usuarioDaRequisicao")
    expect(ida).toContain("export const usuarioDaRequisicao = cache(")
    expect(ida).toContain("auth.getUser()")
    // As sessões usam essa mesma função (o import fica fora dos trechos).
    expect(AUTH).toMatch(/import\s*\{[^}]*\busuarioDaRequisicao\b[^}]*\}\s*from\s*"@\/lib\/sessao-atual"/)
    // A auditoria também: authUserAtual só põe o try/catch (fora de uma
    // requisição devolve null) em volta da mesma leitura.
    const auditoria = trechoDaSessao("authUserAtual")
    expect(auditoria).toContain("authUserAtual = cache(")
    expect(auditoria).toContain("await usuarioDaRequisicao()")
    expect(trechoDaSessao("usuarioIdAtual")).toContain("await authUserAtual()")
  })

  test("todas as sessões e o alternador partem do mesmo usuário", () => {
    for (const nome of [
      "getSessaoPainel",
      "getSessaoPortal",
      "getSessaoAcompanhamento",
      "getSessaoTrabalhador",
      "getSessaoHotel",
      "areasDaConta",
    ]) {
      expect(trecho(nome), nome).toContain("await usuarioDaRequisicao()")
    }
  })

  test("o alternador usa a sessão do portal (com cache) em vez de reler identidade e cadastro", () => {
    const areas = trecho("areasDaConta")
    expect(areas).toContain("getSessaoPortal()")
    expect(areas).not.toContain("identidadeDaConta(")
    expect(areas).not.toContain("buscarFiliadoPorCpf(")
    // O portal fora do ar continua tirando a entrada do alternador.
    expect(areas).toContain("situacaoDoPortal()")
  })
})
