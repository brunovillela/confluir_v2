import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative, sep } from "node:path"

import { expect, test } from "playwright/test"

import { livreDoPrimeiroAcesso, ROTAS_LIVRES_DO_PRIMEIRO_ACESSO } from "@/app/portal/primeiro-acesso/regras"
import {
  conferirContraOGravado,
  conferirPedidoDaParte,
  normalizarOpcoes,
  opcoesPadrao,
  outraParteDoCanal,
  parteDoLink,
  PARTES_LIVRES_DO_PRIMEIRO_ACESSO,
  PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO,
  PARTES_PORTAL,
  rotaDoMenu,
  voltaDoPedido,
  type ChaveParte,
} from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote LM da análise da Área do associado: testes e custo
// (itens 36, 51, 43, 55, 56, 57 e 58). O item 43 é e2e (tests/e2e/celular.spec.ts).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

// ── Item 36: regras da gravação do painel ───────────────────────────────────

test.describe("item 36: regras da gravação (painel)", () => {
  const hoje = "2026-12-15"

  test("conferirPedidoDaParte: estado que a parte não admite", () => {
    const inicio = conferirPedidoDaParte({ parte: "inicio", estado: "desabilitada", retornoPrevisto: null, hoje })
    expect(inicio?.campo).toBe("estado")
    expect(inicio?.erro).toBe("“Início” não admite esse estado. Recarregue a página.")
    // Meu cadastro suspende, mas não desabilita.
    expect(conferirPedidoDaParte({ parte: "cadastro", estado: "desabilitada", retornoPrevisto: null, hoje })?.campo).toBe(
      "estado"
    )
    expect(conferirPedidoDaParte({ parte: "cadastro", estado: "suspensa", retornoPrevisto: null, hoje })).toBeNull()
  })

  test("conferirPedidoDaParte: a volta é a partir de amanhã", () => {
    const pedir = (retornoPrevisto: string) =>
      conferirPedidoDaParte({ parte: "hospedagem", estado: "suspensa", retornoPrevisto, hoje })
    for (const recusada of [hoje, "2026-12-14", "2025-01-01"]) {
      const r = pedir(recusada)
      expect(r?.campo, recusada).toBe("retorno_previsto")
      expect(r?.erro).toBe("A volta automática precisa ser uma data a partir de amanhã.")
    }
    expect(pedir("2026-12-16")).toBeNull()
    expect(pedir("  ")).toBeNull()
  })

  test("conferirPedidoDaParte: data mal formada é recusada", () => {
    for (const ruim of ["2026-1-5", "16/12/2026", "2026-12-16T00:00"]) {
      expect(
        conferirPedidoDaParte({ parte: "hospedagem", estado: "desabilitada", retornoPrevisto: ruim, hoje })?.campo,
        ruim
      ).toBe("retorno_previsto")
    }
  })

  test("com a parte habilitada, a volta é ignorada (a gravação a descarta)", () => {
    expect(conferirPedidoDaParte({ parte: "hospedagem", estado: "habilitada", retornoPrevisto: "2020-01-01", hoje })).toBeNull()
    expect(voltaDoPedido("habilitada", "2027-01-01")).toBeNull()
    expect(voltaDoPedido("suspensa", " 2027-01-01 ")).toBe("2027-01-01")
    expect(voltaDoPedido("suspensa", "")).toBeNull()
  })

  test("conferirContraOGravado: a trava de versão", () => {
    const base = { parte: "hospedagem" as const, estado: "suspensa" as const, estadoDaOutraParteDoCanal: null }
    expect(conferirContraOGravado({ ...base, versaoLida: "2026-12-01T10:00:00Z", atualizadaEm: "2026-12-02T10:00:00Z" })).toBe(
      "versao"
    )
    // A página abriu com a parte nunca gravada, e alguém gravou depois.
    expect(conferirContraOGravado({ ...base, versaoLida: "", atualizadaEm: "2026-12-02T10:00:00Z" })).toBe("versao")
    // null (ou ausente) não confere.
    expect(conferirContraOGravado({ ...base, versaoLida: null, atualizadaEm: "2026-12-02T10:00:00Z" })).toBeNull()
    expect(conferirContraOGravado({ ...base, versaoLida: undefined, atualizadaEm: "2026-12-02T10:00:00Z" })).toBeNull()
    // "" com a parte nunca gravada: a mesma versão.
    expect(conferirContraOGravado({ ...base, versaoLida: "", atualizadaEm: null })).toBeNull()
    expect(conferirContraOGravado({ ...base, versaoLida: "2026-12-02T10:00:00Z", atualizadaEm: "2026-12-02T10:00:00Z" })).toBeNull()
  })

  test("conferirContraOGravado: Atendimento e O sindicato nunca desabilitados juntos", () => {
    const pedir = (parte: "atendimento" | "sindicato", estado: "desabilitada" | "suspensa", outra: "desabilitada" | "habilitada") =>
      conferirContraOGravado({ parte, estado, versaoLida: null, atualizadaEm: null, estadoDaOutraParteDoCanal: outra })
    const recusa = pedir("atendimento", "desabilitada", "desabilitada")
    expect(recusa).toEqual({
      erro: "Atendimento e O sindicato não podem ficar desabilitados ao mesmo tempo: o associado precisa de um canal.",
      campo: "estado",
    })
    expect(pedir("sindicato", "desabilitada", "desabilitada")).toEqual(recusa)
    // A regra de hoje: suspender o Atendimento com O sindicato desabilitado passa.
    expect(pedir("atendimento", "suspensa", "desabilitada")).toBeNull()
    expect(pedir("atendimento", "desabilitada", "habilitada")).toBeNull()
    expect(outraParteDoCanal("atendimento")).toBe("sindicato")
    expect(outraParteDoCanal("sindicato")).toBe("atendimento")
    expect(outraParteDoCanal("hospedagem")).toBeNull()
  })

  test("a versão vem antes do canal, na ordem de salvarParte", () => {
    expect(
      conferirContraOGravado({
        parte: "atendimento",
        estado: "desabilitada",
        versaoLida: "a",
        atualizadaEm: "b",
        estadoDaOutraParteDoCanal: "desabilitada",
      })
    ).toBe("versao")
  })

  test("lista vazia de assuntos volta ao padrão (o mínimo da lista)", () => {
    expect(normalizarOpcoes("atendimento", { assuntos: [] }).assuntos).toEqual(opcoesPadrao("atendimento").assuntos)
    expect(opcoesPadrao("atendimento").assuntos.length).toBeGreaterThan(0)
  })

  test("salvarParte usa as funções puras, e as regras não ficaram duplicadas lá", () => {
    const salvar = trecho(ler("src/lib/db/portal-partes.ts"), "export async function salvarParte(", "\n}\n")
    expect(salvar).toContain("conferirPedidoDaParte({")
    expect(salvar).toContain("hoje: hojeSP(),")
    expect(salvar).toContain("conferirContraOGravado({")
    expect(salvar).toContain('if (recusaDoGravado === "versao") return recusaPorVersao(def, gravada)')
    expect(salvar).not.toContain("DATA_ISO")
    expect(salvar).not.toContain("não podem ficar desabilitados")
    // As conferências do pedido vêm antes da leitura; as do gravado, depois.
    expect(salvar.indexOf("conferirPedidoDaParte(")).toBeLessThan(salvar.indexOf("await lerConfigPortal()"))
    expect(salvar.indexOf("if (!atual.lida)")).toBeLessThan(salvar.indexOf("conferirContraOGravado("))
  })
})

// ── Item 51: as duas listas do que abre antes do primeiro acesso ────────────

/** As páginas do portal (page.tsx), com o segmento dinâmico trocado por "x". */
function paginasDoPortal(): string[] {
  const base = join(raiz, "src", "app")
  const saida: string[] = []
  const andar = (dir: string) => {
    for (const nome of readdirSync(dir)) {
      const p = join(dir, nome)
      if (statSync(p).isDirectory()) andar(p)
      else if (nome === "page.tsx") {
        const rel = relative(base, dir).split(sep).join("/")
        saida.push(`/${rel.replace(/\[[^\]]+\]/g, "x")}`)
      }
    }
  }
  andar(join(base, "portal"))
  return saida
}

/** (a) Rota aberta no portão cuja parte não é livre no servidor nem só-para-cancelar. */
function rotasSemParteLivre(
  rotas: readonly string[],
  livres: readonly ChaveParte[],
  soCancelar: readonly ChaveParte[]
): string[] {
  return rotas.filter((rota) => {
    const parte = parteDoLink(rota)
    return !parte || (!livres.includes(parte) && !soCancelar.includes(parte))
  })
}

/**
 * (b) Parte livre no servidor cuja rota do menu o portão fecha. Os avisos
 * são a exceção declarada: livres no servidor (desligar avisos é opt-out),
 * mas no portão só /portal/avisos/preferencias abre — a lista de avisos não.
 * A parte "portal" não tem rota.
 */
function livresFechadasNoPortao(livres: readonly ChaveParte[], abre: (caminho: string) => boolean): ChaveParte[] {
  return livres.filter((parte) => {
    if (parte === "avisos") return false
    const rota = rotaDoMenu(parte)
    return rota !== null && !abre(rota)
  })
}

/** (c) Página de parte fechada que o portão deixa passar (um prefixo livre cobrindo outra parte). */
function paginasFechadasQueAbrem(
  paginas: readonly string[],
  livres: readonly ChaveParte[],
  soCancelar: readonly ChaveParte[],
  abre: (caminho: string) => boolean
): string[] {
  return paginas.filter((rota) => {
    const parte = parteDoLink(rota)
    if (!parte || livres.includes(parte) || soCancelar.includes(parte)) return false
    return abre(rota)
  })
}

test.describe("item 51: as duas listas do que abre antes do primeiro acesso batem", () => {
  test("(a) cada rota aberta no portão é de uma parte livre ou só para cancelar", () => {
    expect(
      rotasSemParteLivre(ROTAS_LIVRES_DO_PRIMEIRO_ACESSO, PARTES_LIVRES_DO_PRIMEIRO_ACESSO, PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO)
    ).toEqual([])
  })

  test("(b) cada parte livre no servidor abre no portão (menos a lista de avisos)", () => {
    expect(livresFechadasNoPortao(PARTES_LIVRES_DO_PRIMEIRO_ACESSO, livreDoPrimeiroAcesso)).toEqual([])
    // A exceção dos avisos, declarada: as preferências abrem, a lista não.
    expect(PARTES_LIVRES_DO_PRIMEIRO_ACESSO).toContain("avisos")
    expect(livreDoPrimeiroAcesso("/portal/avisos/preferencias")).toBe(true)
    expect(livreDoPrimeiroAcesso("/portal/avisos")).toBe(false)
  })

  test("as só-para-cancelar abrem no portão e ficam fora da lista do servidor", () => {
    expect([...PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO].sort()).toEqual(["eventos", "hospedagem"])
    for (const parte of PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO) {
      expect(PARTES_LIVRES_DO_PRIMEIRO_ACESSO, parte).not.toContain(parte)
      expect(livreDoPrimeiroAcesso(rotaDoMenu(parte) ?? ""), parte).toBe(true)
    }
  })

  test("(c) nenhuma página de parte fechada passa pelo portão", () => {
    const paginas = paginasDoPortal()
    // Sem isto, um erro na varredura (nenhuma página achada) passaria calado.
    expect(paginas).toContain("/portal/inicio")
    expect(paginas).toContain("/portal/carteirinha")
    expect(
      paginasFechadasQueAbrem(
        paginas,
        PARTES_LIVRES_DO_PRIMEIRO_ACESSO,
        PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO,
        livreDoPrimeiroAcesso
      )
    ).toEqual([])
  })

  test("as duas listas só têm partes do catálogo, sem repetir", () => {
    const chaves = PARTES_PORTAL.map((p) => p.chave as string)
    for (const lista of [PARTES_LIVRES_DO_PRIMEIRO_ACESSO, PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO]) {
      expect(new Set(lista).size).toBe(lista.length)
      for (const parte of lista) expect(chaves).toContain(parte)
    }
  })

  test("a conferência morde: listas que deixam de bater são acusadas", () => {
    // Tirar a Votação da lista do servidor: a rota dela fica órfã.
    const semVotacao = PARTES_LIVRES_DO_PRIMEIRO_ACESSO.filter((p) => p !== "votacao")
    expect(
      rotasSemParteLivre(ROTAS_LIVRES_DO_PRIMEIRO_ACESSO, semVotacao, PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO)
    ).toEqual(["/portal/votacao"])
    // Liberar a Contribuição só no servidor: o portão continua fechado.
    expect(livresFechadasNoPortao([...PARTES_LIVRES_DO_PRIMEIRO_ACESSO, "contribuicao"], livreDoPrimeiroAcesso)).toEqual([
      "contribuicao",
    ])
    // Liberar a Contribuição só no portão: a rota não tem parte livre.
    expect(
      rotasSemParteLivre(
        [...ROTAS_LIVRES_DO_PRIMEIRO_ACESSO, "/portal/contribuicao"],
        PARTES_LIVRES_DO_PRIMEIRO_ACESSO,
        PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO
      )
    ).toEqual(["/portal/contribuicao"])
    // Uma página da Agenda sob /portal/eventos passaria pelo prefixo dos Eventos.
    expect(
      paginasFechadasQueAbrem(
        ["/portal/eventos/agenda/x", "/portal/eventos/x"],
        PARTES_LIVRES_DO_PRIMEIRO_ACESSO,
        PARTES_SO_PARA_CANCELAR_ANTES_DO_PRIMEIRO_ACESSO,
        livreDoPrimeiroAcesso
      )
    ).toEqual(["/portal/eventos/agenda/x"])
  })

  test("o servidor usa a lista do catálogo, e a dele saiu", () => {
    const codigo = ler("src/lib/db/portal-partes.ts")
    expect(codigo).toContain("!PARTES_LIVRES_DO_PRIMEIRO_ACESSO.includes(chave)")
    expect(codigo).not.toMatch(/const LIVRES_DO_PRIMEIRO_ACESSO\b/)
    expect(ler("src/app/portal/primeiro-acesso/regras.ts")).toContain("PARTES_LIVRES_DO_PRIMEIRO_ACESSO")
  })
})

// ── Item 43: o portal a 375 px (o teste é e2e; aqui, só a ordem) ────────────

test.describe("item 43: o primeiro acesso é medido antes das telas fechadas", () => {
  test("o teste do primeiro acesso vem antes do laço das telas do portal", () => {
    // No modo serial, a falha de um teste pula os seguintes: com pendência,
    // o Início falha de propósito e o primeiro acesso nunca seria medido.
    const codigo = trecho(ler("tests/e2e/celular.spec.ts"), 'test.describe.serial("portal a 375 px"', "\n})\n")
    const primeiroAcesso = codigo.indexOf('test("/portal/primeiro-acesso')
    const laco = codigo.indexOf("for (const { rota, h1 } of TELAS_PORTAL)")
    expect(primeiroAcesso).toBeGreaterThanOrEqual(0)
    expect(laco).toBeGreaterThanOrEqual(0)
    expect(primeiroAcesso).toBeLessThan(laco)
  })
})

// ── Item 55: o Início não consulta nada atrás do "Antes de começar" ─────────

test.describe("item 55: Início com o primeiro acesso pendente", () => {
  test("a guarda vem logo depois da sessão, antes de qualquer consulta", () => {
    const pagina = ler("src/app/portal/inicio/page.tsx")
    expect(pagina).toContain('import { primeiroAcessoDaSessao } from "@/lib/db/portal-primeiro-acesso"')
    expect(pagina).toContain("await primeiroAcessoDaSessao()")
    const guarda = pagina.search(/pendente && !preview\) return <CascaDoPrimeiroAcesso \/>/)
    expect(guarda).toBeGreaterThan(pagina.indexOf("await requireVisualizacaoPortal()"))
    expect(guarda).toBeLessThan(pagina.indexOf("partesDoInicio()"))
    expect(guarda).toBeLessThan(pagina.indexOf("nomeEntidade()"))
  })

  test("o comentário do portão diz que o Início não monta os blocos", () => {
    const portao = ler("src/components/portal/guarda-primeiro-acesso.tsx")
    expect(portao).toContain("menos o Início, que é a abertura do")
    expect(portao).toContain("livreDoPrimeiroAcesso com o caminho e a busca")
  })
})

// ── Item 56: quem avisa em lote lê a configuração uma vez ───────────────────

/** Os argumentos de cada chamada `nome(` no código (parênteses contados). */
function chamadas(codigo: string, nome: string): string[] {
  const saida: string[] = []
  let i = codigo.indexOf(`${nome}(`)
  while (i >= 0) {
    const abre = i + nome.length
    let fundo = 0
    let j = abre
    for (; j < codigo.length; j++) {
      if (codigo[j] === "(") fundo++
      else if (codigo[j] === ")" && --fundo === 0) break
    }
    saida.push(codigo.slice(abre + 1, j))
    i = codigo.indexOf(`${nome}(`, j)
  }
  return saida
}

/** O último argumento é um objeto com `partes` (o ambiente com a configuração já lida). */
const levaPartes = (args: string) => /\{[^{}]*\bpartes\b[^{}]*\}\s*,?\s*$/.test(args)

test.describe("item 56: avisarFiliado recebe a configuração já lida", () => {
  test("o ambiente do aviso aceita a configuração e a usa antes de ler", () => {
    const avisos = ler("src/lib/db/portal-avisos.ts")
    expect(avisos).toContain("partes?: ConfigPortal | null")
    const corpo = trecho(avisos, "export async function avisarFiliado(", "export type AvisoDoFiliado")
    // Só a configuração lida de fato: a que falhou (`lida` false) não vale pelo lote.
    expect(corpo).toMatch(/const partes = amb\.partes\?\.lida\s*\?\s*amb\.partes\s*:\s*await configDasPartes\(/)
    // O comentário não promete mais a leitura dividida fora da renderização.
    expect(avisos).toContain("avisa em lote lê uma vez e passa em `amb.partes`")
    expect(avisos).not.toContain("a leitura dividida com a página (`configDoPortal`)")
  })

  const lotes: { arquivo: string; inicio: string; fim: string; avisos: number }[] = [
    {
      arquivo: "src/lib/db/votacao-aviso.ts",
      inicio: "export async function avisarResultadoPublicado(",
      fim: "\n}\n",
      avisos: 1,
    },
    {
      arquivo: "src/lib/db/contribuicao-avisos.ts",
      inicio: "export async function avisarFaltasDaRemessa(",
      fim: "\n}\n",
      avisos: 1,
    },
    {
      arquivo: "src/lib/db/contribuicao-avisos.ts",
      inicio: "export async function lembretesPixVencendo(",
      fim: "\n}\n",
      avisos: 1,
    },
    { arquivo: "src/lib/db/cobrancas.ts", inicio: "export async function gerarCobrancas(", fim: "\n}\n", avisos: 1 },
    {
      arquivo: "src/lib/db/eventos-portal.ts",
      inicio: "export async function lembretesVesperaEventos(",
      fim: "\n}\n",
      avisos: 1,
    },
    { arquivo: "src/lib/db/eventos-emails.ts", inicio: "async function sinoDoPortal(", fim: "\n}\n", avisos: 1 },
    {
      arquivo: "src/lib/db/filiacao-condicao-avisos.ts",
      inicio: "Cinco por vez",
      fim: "\n}\n",
      avisos: 1,
    },
  ]
  for (const { arquivo, inicio, fim, avisos } of lotes) {
    test(`cada aviso do lote leva a configuração: ${arquivo} › ${inicio}`, () => {
      const lote = trecho(ler(arquivo), inicio, fim)
      const args = chamadas(lote, "avisarFiliado")
      expect(args.length, "o lote mudou: confira as chamadas").toBe(avisos)
      for (const a of args) expect(levaPartes(a), a.slice(-120)).toBe(true)
    })
  }

  test("o lembrete do último dia lê uma vez e repassa a lembrarAssembleia", () => {
    const codigo = ler("src/lib/db/votacao-aviso.ts")
    const dia = trecho(codigo, "export async function lembretesUltimoDiaVotacao(", "async function lembrarAssembleia(")
    expect(dia).toContain("if (partes === undefined) partes = await lerConfigPortal(db).catch(() => null)")
    expect(dia).toContain("{ ...amb, partes },")
    const lembrar = trecho(codigo, "async function lembrarAssembleia(", "\n}\n")
    expect(lembrar).toContain("partes: ConfigPortal | null }")
    const args = chamadas(lembrar, "avisarFiliado")
    expect(args.length).toBe(1)
    expect(args[0].trim().endsWith("amb")).toBe(true)
  })

  test("as decisões dos lotes saem da mesma leitura", () => {
    const contribuicao = ler("src/lib/db/contribuicao-avisos.ts")
    expect(contribuicao).not.toContain("estadoDaParte(")
    expect(contribuicao).not.toContain("opcoesDaParte(")
    expect(contribuicao).toContain('partes?.partes.contribuicao.estado === "desabilitada"')
    expect(contribuicao).toContain("partes?.partes.contribuicao.opcoes.lembrete_pix_dias ?? DIAS_ANTES_DO_VENCIMENTO")
    const resultado = trecho(ler("src/lib/db/votacao-aviso.ts"), "export async function avisarResultadoPublicado(", "\n}\n")
    expect(resultado).not.toContain("opcoesDaParte(")
    expect(resultado).toContain("const opcoes = partes?.partes.votacao.opcoes ?? null")
    const condicao = ler("src/lib/db/filiacao-condicao-avisos.ts")
    // Uma leitura só, para as boas-vindas e para todos os avisos do lote.
    expect(condicao).toContain("const partes = linhas.length > 0 ? await lerConfigPortal({ client, tenantId })")
    expect(condicao.match(/lerConfigPortal\(/g)?.length).toBe(1)
  })
})

// ── Item 57: ações e rotas de arquivo leem uma vez e repassam ───────────────

test.describe("item 57: ações e rotas de arquivo não releem configuração e sessão", () => {
  test("os comentários dizem que o cache() vale só na renderização", () => {
    const partes = ler("src/lib/db/portal-partes.ts")
    expect(partes).not.toContain("a página e as ações")
    expect(partes).not.toContain("Início, páginas e ações")
    expect(partes).toContain("leitura durante a renderização (casca, layout e página)")
    const conta = ler("src/lib/db/portal-primeiro-acesso.ts")
    expect(conta).not.toContain("bloqueioDaParte das páginas e ações")
  })

  test("bloqueioDaParte aceita a configuração e a pessoa por fora do amb", () => {
    const bloqueio = trecho(ler("src/lib/db/portal-partes.ts"), "export async function bloqueioDaParte(", "\n}\n")
    expect(bloqueio.replace(/\s+/g, " ")).toContain("cfg?: ConfigPortal pessoa?: { cpf: string; filiacaoId: string }")
    expect(bloqueio).toContain("const cfg = op.cfg ?? (await ler(amb))")
    // A ausência do amb continua ligando o primeiro acesso: a config não vai por ele.
    expect(bloqueio).toContain("!amb &&")
    expect(bloqueio).toContain("bloqueioDoPrimeiroAcesso(op.pessoa ? { pessoa: op.pessoa, cfg } : {})")
  })

  test("bloqueioDoPrimeiroAcesso só usa a pessoa sem o cookie do Ver como filiado, e nunca rejeita", () => {
    const conta = ler("src/lib/db/portal-primeiro-acesso.ts")
    const bloqueio = trecho(conta, "export async function bloqueioDoPrimeiroAcesso(", "\n}\n")
    const tentativa = trecho(bloqueio, "try {", "} catch {")
    expect(tentativa).toContain("op.pessoa && !(await alvoDaVisualizacao())")
    expect(tentativa.indexOf("alvoDaVisualizacao()")).toBeLessThan(tentativa.indexOf("calcularSemFalhar(op.pessoa.cpf"))
    expect(tentativa).toContain(": await primeiroAcessoDaSessao()")
    expect(bloqueio).toContain("p = NADA")
    // O cache continua pela chave (cpf, filiadoId): a casca e a página dividem a conta.
    expect(conta).toMatch(/pendenciasDoPrimeiroAcesso = cache\(\s*\(cpf: string, filiadoId: string\)/)
    expect(conta).toContain("cfgDada ??")
  })

  test("Meu cadastro, a declaração e o extrato leem a configuração uma vez", () => {
    for (const arquivo of [
      "src/app/portal/cadastro/actions.ts",
      "src/app/portal/carteirinha/declaracao/route.ts",
      "src/app/portal/contribuicao/extrato/route.ts",
    ]) {
      const codigo = ler(arquivo)
      expect(codigo, arquivo).not.toContain("opcoesDaParte(")
      expect(codigo, arquivo).toContain("await configDoPortal()")
    }
    expect(ler("src/app/portal/carteirinha/declaracao/route.ts")).toContain(
      'bloqueioDaParte("carteirinha", undefined, { cfg, pessoa: vis.filiado })'
    )
    expect(ler("src/app/portal/contribuicao/extrato/route.ts")).toContain(
      'bloqueioDaParte("contribuicao", undefined, { cfg, pessoa: vis.filiado })'
    )
    const cadastro = ler("src/app/portal/cadastro/actions.ts")
    const dono = trecho(cadastro, "async function donoDaConta(", "\n}\n")
    expect(dono).not.toContain("requireSessaoPortal")
    expect(dono).toContain("vis.filiado.filiacaoId")
    const emprego = trecho(cadastro, "export async function informarMudancaEmpregoAction(", "\n}\n")
    expect(emprego).not.toContain("requireSessaoPortal")
    // Meu cadastro é livre do primeiro acesso: nos campos, só a configuração.
    // Pedir a conta e informar emprego esperam por ele (decisão de 15/12/2026)
    // e passam a pessoa já lida, como a Hospedagem.
    expect(cadastro.match(/bloqueioDaParte\("cadastro", undefined, \{ cfg \}\)/g)?.length).toBe(2)
    expect(cadastro.match(/esperaPrimeiroAcesso: (true|pedido), pessoa: vis\.filiado \}/g)?.length).toBe(2)
  })

  test("a Hospedagem passa o filiado que a action já leu", () => {
    const acoes = ler("src/app/portal/hospedagem/actions.ts")
    expect(acoes).toContain('return bloqueioDaParte("hospedagem", undefined, { pessoa: filiado })')
    expect(acoes).not.toContain("bloqueioDaHospedagem()")
    expect(acoes.match(/bloqueioDaHospedagem\(filiado\)/g)?.length).toBe(3)
  })
})

// ── Item 58: a causa da falha chega ao Sentry ───────────────────────────────

test.describe("item 58: falhas de leitura com o código do banco", () => {
  test("as leituras do primeiro acesso penduram o código no erro", () => {
    const conta = ler("src/lib/db/portal-primeiro-acesso.ts")
    expect(conta).toContain(
      "Object.assign(new Error(`primeiro acesso: falha ao ler o cadastro: ${mensagemErro(error)}`), { code: error.code })"
    )
    expect(conta).toContain(
      "Object.assign(new Error(`primeiro acesso: falha ao ler o termo em vigor: ${mensagemErro(error)}`), { code: error.code })"
    )
    expect(ler("src/lib/db/filiacao-contatos-emergencia.ts")).toContain(
      "Object.assign(new Error(`Falha ao listar contatos de emergência: ${mensagemErro(error)}`), { code: error.code })"
    )
  })

  test("registrarFalha manda só o código, como tag", () => {
    const registrar = trecho(ler("src/lib/db/portal-primeiro-acesso.ts"), "function registrarFalha(", "\n}\n")
    expect(registrar).toContain('tags: { area: "primeiro-acesso", etapa, codigo }')
    expect(registrar).toContain('typeof c === "string" && c ? c : "sem-codigo"')
    expect(registrar).not.toContain("extra")
    expect(registrar).not.toContain("cause")
  })

  test("a leitura da configuração guarda o código, e o primeiro acesso o registra", () => {
    const partes = ler("src/lib/db/portal-partes.ts")
    expect(partes).toContain("falha?: { codigo: string | null }")
    expect(partes).toContain("falha: { codigo: error.code ?? null }")
    const ler_ = trecho(partes, "export async function lerConfigPortal(", "\n}\n")
    // Sem Sentry na leitura: cada página mandaria dois eventos.
    expect(ler_).not.toContain("captureException")
    expect(ler_).toContain('console.error("portal_partes:", error.code ?? "sem código", error.message)')
    expect(ler("src/lib/db/portal-primeiro-acesso.ts")).toContain(
      'Object.assign(new Error("a leitura de portal_partes falhou"), { code: cfg.falha?.codigo ?? undefined })'
    )
  })
})
