import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { seNaoPuderIr } from "@/lib/eventos-constantes"
import { type DefinicaoParte, definicaoDaParte } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote E da análise da Área do associado: avisos e e-mails
// (itens 18, 32, 37, 38 e 39). Os módulos de aviso têm "server-only" e leem o
// banco: as regras deles são conferidas lendo os arquivos. O catálogo das
// partes e a frase "se não puder ir" são puros e rodam de verdade.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")
/** Quantas vezes `parte` aparece em `codigo`. */
const vezes = (codigo: string, parte: string) => codigo.split(parte).length - 1

/**
 * O código sem os comentários (um literal citado num comentário não conta).
 * Texto entre aspas fica; comentário sai.
 */
function semComentarios(codigo: string): string {
  return codigo.replace(
    /("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)|\/\*[\s\S]*?\*\/|\/\/[^\n]*/g,
    (_m, texto: string | undefined) => texto ?? ""
  )
}

/** O código lido, sem comentários e com os espaços juntados. */
const codigo = (arquivo: string) => plano(semComentarios(ler(arquivo)))

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(texto: string, inicio: string, fim: string): string {
  const i = texto.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = texto.indexOf(fim, i + inicio.length)
  return texto.slice(i, j < 0 ? undefined : j)
}

/**
 * Os argumentos de cada chamada `nome(...)` do código (já sem comentários):
 * do parêntese de abertura ao que fecha, pulando o que está entre aspas.
 */
function chamadas(texto: string, nome: string): string[] {
  const achadas: string[] = []
  let de = 0
  for (;;) {
    const i = texto.indexOf(`${nome}(`, de)
    if (i < 0) return achadas
    let nivel = 0
    let aspas: string | null = null
    let k = i + nome.length
    for (; k < texto.length; k++) {
      const c = texto[k]
      if (aspas) {
        if (c === "\\") k++
        else if (c === aspas) aspas = null
        continue
      }
      if (c === '"' || c === "'") aspas = c
      else if (c === "(") nivel++
      else if (c === ")" && --nivel === 0) break
    }
    achadas.push(texto.slice(i, k + 1))
    de = k + 1
  }
}

const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"
const MANUAL_INSCRICOES = "src/conteudo/ajuda/eventos/inscricoes.mdx"
const MANUAL_HOSPEDAGEM = "src/conteudo/ajuda/hospedagem/index.mdx"
const AVISOS = "src/lib/db/portal-avisos.ts"
const CONDICAO = "src/lib/db/filiacao-condicao-avisos.ts"
const EMERGENCIAL = "src/lib/db/hospedagem-emergencial.ts"
const GARANTIDA = "src/lib/db/hospedagem-garantida.ts"
const EVENTOS_PORTAL = "src/lib/db/eventos-portal.ts"
const LEMBRETES = "src/lib/db/portal-lembretes.ts"
const ACOES_EVENTOS = "src/app/portal/eventos/actions.ts"

const eventos = (): DefinicaoParte => definicaoDaParte("eventos")

// ── Item 18 ──────────────────────────────────────────────────────────────────

test.describe("item 18: Eventos suspensa ou desabilitada vale só para o portal", () => {
  test("o efeito da suspensão diz que o bloqueio é pelo portal", () => {
    expect(eventos().efeitoSuspensa).toContain("confirmações de presença pelo portal ficam bloqueadas")
  })

  test("o cartão explica que as páginas públicas continuam e onde se pausa", () => {
    const obs = eventos().observacao ?? ""
    expect(obs.startsWith("Vale só para o portal")).toBe(true)
    expect(obs).toContain("a página pública de cada evento")
    expect(obs).toContain("a página da inscrição aberta pelo e-mail")
    expect(obs).toContain("use o próprio evento em Eventos")
  })

  test("o manual tem o aviso ao lado do da Votação", () => {
    const manual = ler(MANUAL_AREA)
    const votacao = manual.indexOf('<Aviso tipo="nota" titulo="Votação: vale só para o portal">')
    const evento = manual.indexOf('<Aviso tipo="nota" titulo="Eventos: vale só para o portal">')
    expect(votacao).toBeGreaterThanOrEqual(0)
    expect(evento).toBeGreaterThan(votacao)
    const aviso = plano(trecho(manual, 'titulo="Eventos: vale só para o portal">', "</Aviso>"))
    expect(aviso).toContain("a página da inscrição aberta pelo e-mail")
    expect(aviso).toContain("use o próprio evento em Eventos")
  })

  test("a decisão registrada continua: as páginas públicas não passam pela trava da parte", () => {
    expect(plano(ler("src/app/portal/eventos/layout.tsx"))).toContain(
      "(/inscricao/<token>) continuam: servem também a quem não é filiado."
    )
    expect(semComentarios(ler("src/app/inscricao/[token]/actions.ts"))).not.toContain("bloqueioDaParte")
    expect(semComentarios(ler("src/app/evento/[slug]/actions.ts"))).not.toContain("bloqueioDaParte")
  })
})

// ── Item 32 ──────────────────────────────────────────────────────────────────

test.describe("item 32: a opção do lembrete da véspera diz o que acontece desligada", () => {
  const opcao = () => eventos().opcoes.find((o) => o.chave === "lembrete_vespera")

  test("rótulo e ajuda: o sino é do portal; desligado, só o e-mail; para ninguém, o próprio evento", () => {
    const o = opcao()
    expect(o?.tipo).toBe("booleano")
    expect(o?.padrao).toBe(true)
    expect(o?.rotulo).toContain("também no portal (sino)")
    expect(o?.ajuda).toContain("só por e-mail")
    expect(o?.ajuda).toContain("no próprio evento")
    expect(o?.ajuda).toContain("Lembrar os confirmados na véspera")
  })

  test("o efeito da desabilitação avisa que o lembrete por e-mail continua", () => {
    const efeito = eventos().efeitoDesabilitada ?? ""
    expect(efeito).toContain("O lembrete da véspera continua por e-mail aos confirmados")
    expect(efeito).toContain("use o próprio evento")
  })

  test("os manuais citam o e-mail que vai no lugar do lembrete do portal", () => {
    const area = plano(ler(MANUAL_AREA))
    expect(area).toContain("lembrete da véspera também no portal (sino)")
    expect(area).toContain("os filiados confirmados recebem só o e-mail")
    const inscricoes = plano(ler(MANUAL_INSCRICOES))
    expect(inscricoes).toContain("o filiado recebe o mesmo e-mail que os convidados")
    expect(inscricoes).toContain("Lembrar os confirmados na véspera")
  })

  test("só texto: o e-mail substituto continua indo a todos os confirmados (decisão do dono pendente)", () => {
    expect(codigo(LEMBRETES)).toContain('lembretesVesperaInscritos(amb, { incluirFiliados: pular.has("eventosVespera") })')
    const inscritos = trecho(codigo(EVENTOS_PORTAL), "export async function lembretesVesperaInscritos(", "function marcarLembradas")
    expect(inscritos).not.toContain("portal_avisos_preferencias")
  })
})

// ── Item 37 ──────────────────────────────────────────────────────────────────

test.describe("item 37: com o portal fora do ar, os e-mails da desfiliação saem", () => {
  test("o catálogo e o manual citam a exceção (empresa informada pela opção; concluída sempre)", () => {
    expect(definicaoDaParte("portal").efeitoDesabilitada).toContain(
      "menos os da contribuição assistencial e os e-mails da desfiliação: o de empresa informada (com a opção de Minha filiação ligada) e o de desfiliação concluída"
    )
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain(
      "menos os da contribuição assistencial e os e-mails da desfiliação: o de empresa informada (com a opção de Minha filiação ligada) e o de desfiliação concluída"
    )
  })

  test("o aviso tem a marca, documentada", () => {
    const tipo = trecho(ler(AVISOS), "export type AvisoPortal = {", "\n}")
    expect(tipo).toContain("emailMesmoComPortalForaDoAr?: boolean")
  })

  test('o "só no sino" do portal fora do ar vale só sem a marca', () => {
    const corpo = trecho(codigo(AVISOS), "export async function avisarFiliado(", "export type AvisoDoFiliado")
    expect(corpo).not.toContain('if (portalForaDoAr(partes, aviso.link)) return "sino"')
    expect(corpo).toContain("const foraDoAr = portalForaDoAr(partes, aviso.link)")
    expect(corpo).toContain('if (foraDoAr && !aviso.emailMesmoComPortalForaDoAr) return "sino"')
  })

  test("com a marca: sem celular, preferência valendo, e nada no e-mail leva ao portal", () => {
    const corpo = trecho(codigo(AVISOS), "export async function avisarFiliado(", "export type AvisoDoFiliado")
    // O celular nem é consultado; a notificação só sai com `celular`.
    expect(corpo).toContain("const celular = foraDoAr ? false : await temPushPortal(cpf, { client, tenantId })")
    expect(corpo.indexOf("enviarPushPortal(")).toBeGreaterThan(corpo.indexOf("if (celular) {"))
    // A preferência do tipo vem depois do corte e vale para a marca também.
    expect(corpo.indexOf("if (!prefs[aviso.evento]) return \"sino\"")).toBeGreaterThan(
      corpo.indexOf("if (foraDoAr && !aviso.emailMesmoComPortalForaDoAr)")
    )
    // Sem origem não há botão nem List-Unsubscribe; o rodapé das preferências sai.
    expect(corpo).toContain('const origem = foraDoAr ? "" : (contexto?.origem ?? (await origemAtual().catch(() => "")))')
    expect(corpo).toContain('const rodape = foraDoAr ? "" : rodapePreferenciasAvisos(origem)')
    expect(corpo).toContain("aviso.html.replace(RODAPE_SEM_LINK, rodape)")
    expect(corpo).toContain('cabecalhos: origem ? { "List-Unsubscribe":')
    expect(vezes(corpo, "rodapePreferenciasAvisos(")).toBe(1)
  })

  test("a desfiliação concluída leva a marca sempre; a empresa informada, pela opção (decisão de 15/12/2026)", () => {
    const todo = codigo(CONDICAO)
    expect(vezes(todo, "emailMesmoComPortalForaDoAr: true")).toBe(2)
    const desfiliacao = trecho(todo, 'tipo: "desfiliacoes"', "Cinco por vez")
    expect(desfiliacao).toContain("emailMesmoComPortalForaDoAr: true")
    const informados = trecho(todo, 'tipo: "informados"', 'tipo: "desfiliacoes"')
    expect(informados).toContain("...(emailEmpresaInformada ? { emailMesmoComPortalForaDoAr: true } : { soSino: true })")
    // Com o portal fora do ar, o e-mail não leva o botão para o portal fechado.
    expect(informados).toContain("origem && !portalForaDoAr ? botaoEmail(")
    // A opção e o estado do portal saem da leitura que já existia: nenhuma a mais.
    expect(todo).toContain("partes?.partes.desfiliacao.opcoes.email_empresa_informada !== false")
    expect(todo).toContain('partes?.partes.portal.estado === "desabilitada"')
    expect(vezes(todo, "lerConfigPortal(")).toBe(1)
  })
})

// ── Item 38 ──────────────────────────────────────────────────────────────────

test.describe("item 38: avisos da hospedagem feitos pelo hotel ou pela equipe não somem com a parte desabilitada", () => {
  test("cupom emergencial: sai com a parte desabilitada e não manda ao Atendimento", () => {
    const [aviso, ...outros] = chamadas(codigo(EMERGENCIAL), "avisarFiliado").filter((c) => c.includes("emergencial"))
    expect(outros).toHaveLength(0)
    expect(aviso).toContain("mesmoComParteDesabilitada: true")
    expect(aviso).toContain("Se não foi você, avise o sindicato.")
    expect(aviso).not.toContain("em Atendimento")
  })

  test("reserva confirmada: o sino sai com a parte desabilitada", () => {
    const corpo = trecho(codigo(GARANTIDA), "export async function enviarEmailReservaConfirmada(", "async function reservaDoCupom")
    const [sino] = chamadas(corpo, "avisarFiliado")
    expect(sino).toContain("mesmoComParteDesabilitada: true")
  })

  /**
   * Avisos de hospedagem que ficam SEM a marca, de propósito: a vaga oferecida
   * pela lista de espera. Com a Hospedagem desabilitada, a fila nem oferece e
   * a vaga já oferecida não se confirma (nem pelo link do e-mail) — o aviso
   * levaria a uma confirmação que não acontece. Cada item é um trecho único
   * do texto da chamada.
   */
  const OFERTAS_DA_FILA = ["Surgiu vaga no", "Sua vaga na hospedagem vence em breve"]

  test("todo aviso de hospedagem leva a marca, menos as vagas da lista de espera", () => {
    const arquivos = ["src/lib/db/hospedagem.ts", GARANTIDA, EMERGENCIAL]
    const semMarca: string[] = []
    const ofertasAchadas = new Set<string>()
    let total = 0
    for (const arquivo of arquivos) {
      for (const c of chamadas(codigo(arquivo), "avisarFiliado")) {
        if (!c.includes('evento: "hospedagem"')) continue
        total++
        if (c.includes("mesmoComParteDesabilitada: true")) continue
        const oferta = OFERTAS_DA_FILA.find((t) => c.includes(t))
        if (oferta) {
          ofertasAchadas.add(oferta)
          continue
        }
        semMarca.push(`${arquivo}: ${c.slice(0, 160)}`)
      }
    }
    expect(total).toBeGreaterThanOrEqual(6)
    expect(semMarca).toEqual([])
    // A lista de exceções não pode ficar velha.
    expect([...ofertasAchadas].sort()).toEqual([...OFERTAS_DA_FILA].sort())
  })

  test("os manuais dizem que o filiado é avisado mesmo com a Hospedagem desabilitada", () => {
    const area = plano(ler(MANUAL_AREA))
    expect(area).toContain("a reserva e o cupom que a equipe ou o hotel fez ou cancelou")
    const hospedagem = plano(ler(MANUAL_HOSPEDAGEM))
    expect(hospedagem).toContain("mesmo com a Hospedagem desabilitada na Área do associado")
  })
})

// ── Item 39 ──────────────────────────────────────────────────────────────────

test.describe("item 39: os e-mails de eventos seguem a opção de cancelar pelo portal", () => {
  test("seNaoPuderIr: portal, sindicato e organização", () => {
    expect(seNaoPuderIr("portal")).toContain("cancele a inscrição no portal")
    expect(seNaoPuderIr("sindicato")).toContain("avise o sindicato")
    expect(seNaoPuderIr("sindicato")).not.toContain("portal")
    // A frase que o lembrete dos inscritos sem sino já usava.
    expect(seNaoPuderIr("organizacao")).toBe(
      "Se não puder ir, avise a organização para liberar a vaga para quem está na fila."
    )
    for (const c of ["portal", "sindicato", "organizacao"] as const) {
      expect(seNaoPuderIr(c).startsWith("Se não puder ir, ")).toBe(true)
      expect(seNaoPuderIr(c).endsWith(" para liberar a vaga para quem está na fila.")).toBe(true)
    }
  })

  test("o recibo e a véspera usam a função, com a opção; os inscritos sem sino, a organização", () => {
    const todo = codigo(EVENTOS_PORTAL)
    expect(todo).not.toContain("cancele a inscrição no portal")
    expect(todo).not.toContain("avise a organização")
    expect(vezes(todo, 'seNaoPuderIr(opcoes.permitirCancelar ? "portal" : "sindicato")')).toBe(2)
    expect(vezes(todo, 'seNaoPuderIr("organizacao")')).toBe(1)
    // Sem a opção, a frase de sempre (cancelar pelo portal).
    expect(vezes(todo, "opcoes: { permitirCancelar: boolean } = { permitirCancelar: true }")).toBe(2)
  })

  test("a inscrição pelo portal lê a opção ainda na requisição e a passa ao recibo", () => {
    const acao = trecho(codigo(ACOES_EVENTOS), "export async function inscreverAction(", "export async function")
    const leitura = acao.indexOf('opcoesDaParte("eventos").catch(')
    expect(leitura).toBeGreaterThanOrEqual(0)
    expect(leitura).toBeLessThan(acao.indexOf("depoisDaResposta("))
    expect(acao).toContain("{ permitirCancelar }")
  })

  test("o tick lê a configuração uma vez e repassa a opção à véspera", () => {
    const todo = codigo(LEMBRETES)
    expect(vezes(todo, "lerConfigPortal(")).toBe(1)
    expect(todo).toContain("const pular = etapasPuladas(cfg)")
    expect(todo).toContain("cfg?.partes.eventos.opcoes.permitir_cancelar ?? true")
    expect(todo).toContain("lembretesVesperaEventos(amb, { permitirCancelar })")
  })

  test("o manual de inscrições explica a frase", () => {
    expect(plano(ler(MANUAL_INSCRICOES))).toContain("pedem para avisar o sindicato")
  })
})
