/**
 * Base de informações e assistente de redação dos documentos controlados:
 * regras puras. O que pode servir de fonte, o que vai para a IA e a conferência
 * do que ela devolve (referências, conflitos, dados e leis a confirmar). Sem
 * banco: usado nas telas, no servidor e nos testes de unidade.
 */

import { estadoDoTermino } from "@/lib/documentos-constantes"
import { normalizar, selecionarArtigos } from "@/lib/ajuda/selecao"
import { corpoEmTexto, escreverCorpo, type Bloco } from "@/lib/oficio-formatacao"

// ── Tipos de fonte e precedência ─────────────────────────────────────────────

/** O que a gestão põe na Base. */
export type TipoFonte = "estatuto" | "regimento" | "acordo" | "deliberacao" | "outro"
/** O que uma referência aponta: a Base ou um documento controlado em vigor. */
export type TipoCitacao = TipoFonte | "controlado" | "lei"

export const ROTULO_FONTE: Record<TipoFonte, string> = {
  estatuto: "Estatuto",
  regimento: "Regimento",
  acordo: "Acordo coletivo",
  deliberacao: "Deliberação",
  outro: "Outro documento",
}

/** Tipos que entram por um documento em PDF (acordo e deliberação têm tela própria). */
export const TIPOS_FONTE_DOCUMENTO = ["estatuto", "regimento", "outro"] as const
export type TipoFonteDocumento = (typeof TIPOS_FONTE_DOCUMENTO)[number]
export function ehTipoFonteDocumento(v: unknown): v is TipoFonteDocumento {
  return (TIPOS_FONTE_DOCUMENTO as readonly unknown[]).includes(v)
}

/**
 * Ordem de precedência (1 = prevalece). Regimento, acordo e os demais não têm
 * lugar na ordem: o conflito é apontado sem dizer qual vale.
 */
const NIVEL_CONTROLADO: Record<string, number> = { politica: 3, manual: 4, procedimento: 5, instrucao: 6 }
export function nivelDaFonte(tipo: TipoCitacao, tipoControlado?: string | null): number | null {
  if (tipo === "estatuto") return 1
  if (tipo === "deliberacao") return 2
  if (tipo === "controlado") return NIVEL_CONTROLADO[tipoControlado ?? ""] ?? null
  return null
}

/** O que a permissão de quem escreve alcança: a IA não mostra o que a pessoa não veria na área de origem. */
export type AlcanceDasFontes = {
  acordos: boolean
  deliberacoes: boolean
  /** Só o que todos que usam o painel podem ler (revisão em cadeia, sem pessoa pedindo). */
  soPublico?: boolean
}

/** A revisão em cadeia roda sem ninguém pedindo: só lê o que qualquer leitor do documento também lê. */
export const ALCANCE_DA_CADEIA: AlcanceDasFontes = { acordos: false, deliberacoes: false, soPublico: true }

export function alcancaFonte(tipo: TipoFonte, a: AlcanceDasFontes): boolean {
  if (tipo === "acordo") return a.acordos
  if (tipo === "deliberacao") return a.deliberacoes
  return true
}

// ── O que pode ser usado agora ───────────────────────────────────────────────

export type EstadoFonte =
  | { origem: "deliberacao"; sigilo: string; situacao: string }
  | { origem: "acordo"; negociacao: boolean; situacao: string; vigenciaFim: string | null; clausulas: number; extraidas: boolean; revisado: boolean }
  | {
      origem: "documento"
      situacao: string
      restrito: boolean
      controlado: boolean
      vigente: { temArquivo: boolean; termino: string | null; semVigencia: boolean } | null
      paginas: { total: number; semTexto: number; aConferir: number }
    }

/**
 * Por que a fonte não pode ser usada (null = pode). Conferido a cada uso: o
 * sigilo, a vigência e o texto mudam depois que a fonte entra na Base.
 */
export function impedimentoDaFonte(f: EstadoFonte, hoje: string): string | null {
  if (f.origem === "deliberacao") {
    if (f.sigilo !== "livre") return "O sigilo desta deliberação não permite o uso."
    return f.situacao === "cancelada" ? "A deliberação foi cancelada." : null
  }
  if (f.origem === "acordo") {
    if (f.negociacao) return "É um documento de negociação, que não pode ser usado."
    if (f.situacao !== "vigente") return "O acordo não está vigente."
    if (f.vigenciaFim && f.vigenciaFim.slice(0, 10) < hoje) return "A vigência do acordo terminou."
    if (f.clausulas === 0) return "O acordo ainda não tem cláusulas registradas."
    return f.extraidas && !f.revisado ? "As cláusulas lidas do PDF ainda não foram revisadas." : null
  }
  if (f.controlado) return "Documento controlado já é consultado sem precisar entrar na Base."
  if (f.situacao !== "ativo") return "O documento não está em uso."
  if (f.restrito) return "O documento é de acesso restrito."
  if (!f.vigente) return "O documento não tem versão vigente."
  if (estadoDoTermino(f.vigente.termino, f.vigente.semVigencia, hoje) === "vencida") return "A vigência do documento terminou."
  if (!f.vigente.temArquivo) return "O documento está sem o arquivo."
  if (f.paginas.total === 0) return "Falta ler o PDF da versão vigente."
  if (f.paginas.semTexto > 0) return `Falta ler ${f.paginas.semTexto === 1 ? "1 página" : `${f.paginas.semTexto} páginas`} do PDF.`
  if (f.paginas.aConferir > 0) return `Falta conferir ${f.paginas.aConferir === 1 ? "1 página" : `${f.paginas.aConferir} páginas`} do texto.`
  return null
}

/** Abaixo disso, a página é tratada como imagem e precisa de leitura própria. */
const MINIMO_DA_PAGINA = 40
/** Texto de cada página do PDF; null = sem texto selecionável, a ler de outro jeito. */
export function paginasLidas(paginas: string[]): (string | null)[] {
  return paginas.map((p) => {
    const t = p.replace(/\0/g, "").trim()
    return t.length < MINIMO_DA_PAGINA ? null : t
  })
}

// ── O que vai para a IA ──────────────────────────────────────────────────────

export type Ponteiro = { fonte_versao_id?: string; acordo_id?: string; deliberacao_id?: string }
/** Pedaço citável de uma fonte: página, cláusula, parte ou deliberação. */
export type TrechoFonte = {
  chave: string
  tipo: TipoCitacao
  nivel: number | null
  /** Como a referência aparece no documento. Da deliberação, só a ata e a data. */
  rotulo: string
  texto: string
  ponteiro: Ponteiro
}
export type TrechoNumerado = TrechoFonte & { id: string }

const ORCAMENTO = 60_000

/** Os trechos que tratam do assunto, dentro do limite, da fonte que prevalece para a menor. */
export function escolherTrechos(assunto: string, trechos: TrechoFonte[], orcamento = ORCAMENTO): TrechoNumerado[] {
  const porChave = new Map(trechos.map((t) => [t.chave, t]))
  const { artigos, semCasamento } = selecionarArtigos(
    assunto,
    trechos.map((t) => ({ area: t.tipo, slug: t.chave, titulo: t.rotulo, texto: t.texto })),
    { orcamento }
  )
  if (semCasamento) return []
  return artigos
    .map((a) => ({ ...porChave.get(a.slug)!, texto: a.trechos.join("\n[…]\n") }))
    .sort((a, b) => (a.nivel ?? 99) - (b.nivel ?? 99))
    .map((t, i) => ({ ...t, id: `F${i + 1}` }))
}

/** Os trechos no pedido, cada um com o seu número. O texto não consegue abrir nem fechar um bloco. */
export function fontesParaPrompt(trechos: TrechoNumerado[]): string {
  return trechos
    .map((t) => {
      const ordem = t.nivel === null ? "sem ordem definida" : String(t.nivel)
      const rotulo = t.rotulo.replace(/["<>]/g, "'")
      return `<fonte id="${t.id}" nome="${rotulo}" precedencia="${ordem}"${t.tipo === "deliberacao" ? ' transcrever="nunca"' : ""}>\n${semMarcaDeBloco(t.texto)}\n</fonte>`
    })
    .join("\n")
}

export function semMarcaDeBloco(t: string): string {
  return t.replace(/<(\/?)(fonte|fontes|rascunho|pedido|documento)\b/gi, "‹$1$2")
}

// ── O que volta da IA ────────────────────────────────────────────────────────

export type Sugestao = {
  paragrafos: { texto: string; fontes: string[] }[]
  conflitos: { descricao: string; fontes: string[] }[]
}

/** Lê a resposta e fica só com as fontes que foram enviadas. */
export function lerSugestao(dados: Record<string, unknown>, trechos: TrechoNumerado[]): Sugestao {
  const validas = new Set(trechos.map((t) => t.id))
  const itens = (v: unknown, campo: string) =>
    (Array.isArray(v) ? v : []).flatMap((x: unknown) => {
      const o = (x ?? {}) as Record<string, unknown>
      const texto = typeof o[campo] === "string" ? (o[campo] as string).trim() : ""
      const fontes = [...new Set((Array.isArray(o.fontes) ? o.fontes : []).map(String))].filter((f) => validas.has(f))
      return texto ? [{ texto, fontes }] : []
    })
  return {
    paragrafos: itens(dados.paragrafos, "texto"),
    conflitos: itens(dados.conflitos, "descricao").map((c) => ({ descricao: c.texto, fontes: c.fontes })),
  }
}

const palavras = (t: string) => normalizar(t).match(/[a-z0-9]+/g) ?? []

/** O texto repete um trecho longo da deliberação? (A deliberação é citada, não transcrita.) */
export function transcreve(texto: string, original: string, limite = 12): boolean {
  const o = palavras(original)
  const n = Math.min(limite, o.length)
  if (n < 6) return false
  const alvo = ` ${palavras(texto).join(" ")} `
  for (let i = 0; i + n <= o.length; i++) if (alvo.includes(` ${o.slice(i, i + n).join(" ")} `)) return true
  return false
}

const NUMERO = String.raw`(?:\s+(?:n[º°o.]{1,2}\s*)?\d[\d.]*(?:[/-]\d+)*)`
const NORMA = [
  String.raw`(?:[Ll]ei(?:\s+[Cc]omplementar|\s+[Ff]ederal|\s+[Ee]stadual|\s+[Mm]unicipal)?|[Dd]ecreto(?:-[Ll]ei)?|[Mm]edida\s+[Pp]rovisória|[Pp]ortaria(?:\s+[A-Z][A-Za-z/]*)?|[Rr]esolução(?:\s+[A-Z][A-Za-z/]*)?|[Ii]nstrução\s+[Nn]ormativa(?:\s+[A-Z][A-Za-z/]*)?|[Ee]menda\s+[Cc]onstitucional|[Ss]úmula(?:\s+[Vv]inculante)?|[Nn]orma\s+[Rr]egulamentadora|[Oo]rientação\s+[Jj]urisprudencial|LC|MP|EC|IN)` + NUMERO,
  String.raw`NR[\s-]?\d{1,2}|(?:ABNT\s+)?NBR(?:\s+ISO)?\s*\d[\d.]*(?::\d{4})?|ISO\s+\d{3,}(?::\d{4})?`,
  String.raw`Constituição(?:\s+(?:Federal|da\s+República))?(?:\s+de\s+1988)?|CF(?:/88)?|CLT|LGPD|Consolidação\s+das\s+Leis\s+do\s+Trabalho|Lei\s+Geral\s+de\s+Proteção\s+de\s+Dados(?:\s+Pessoais)?`,
  String.raw`Código\s+(?:Civil|Penal|Tributário(?:\s+Nacional)?|Eleitoral|de\s+(?:Processo|Trânsito|Defesa|Ética)(?:\s+(?:Civil|Penal|Brasileiro|do\s+Consumidor))?)`,
].join("|")
/** "art. 7º, inciso XIII, da Constituição", "Lei nº 1.234/2020, art. 5º", "NR-17"… */
const REFERENCIA_LEGAL = new RegExp(
  String.raw`(?<![\p{L}\d])(?:(?:[Aa]rt(?:igo)?s?\.?|[Ii]ncisos?|[Aa]líneas?|[Pp]arágrafos?|§§?)\s*[^;:.\n[\]]{1,60}?(?:\s(?:da|do|das|dos|de)\s))?(?:${NORMA})(?:,?\s+(?:[Aa]rt(?:igo)?s?\.?|§§?)\s*\d+[º°]?(?:-[A-Z])?)?(?![\p{L}\d])`,
  "gu"
)

/** Marca cada referência legal como "a conferir"; o que já está entre colchetes fica como está. */
export function marcarReferenciasLegais(texto: string): string {
  return texto
    .split(/(\[[^\]]*\])/)
    .map((p) => (p.startsWith("[") ? p : p.replace(REFERENCIA_LEGAL, (m) => `[CONFERIR: ${m.trim()}]`)))
    .join("")
}

const A_CONFERIR = /\[CONFERIR:?\s*([^\]]*)\]/gi

/** As referências que ainda esperam a confirmação de uma pessoa, na ordem do texto. */
export function referenciasAConferir(texto: string | null | undefined): string[] {
  return [...(texto ?? "").matchAll(A_CONFERIR)].map((m) => m[1].trim())
}

/** Tira a marca da referência que a pessoa confirmou (a n-ésima do texto). */
export function confirmarReferencia(texto: string, indice: number): string {
  let i = 0
  return texto.replace(A_CONFERIR, (m, ref: string) => (i++ === indice ? ref.trim() : m))
}

/** Das leis que a pessoa disse ter conferido, as que estão mesmo no texto e já sem a marca. */
export function leisConferidas(texto: string, informadas: string[]): string[] {
  const pendentes = new Set(referenciasAConferir(texto))
  const corrido = corpoEmTexto(texto)
  return [...new Set(informadas.map((l) => l.trim()))].filter((l) => l !== "" && l.length <= 200 && corrido.includes(l) && !pendentes.has(l))
}

/** Texto simples da IA ("- item", "1. item") no formato do editor. */
export function textoParaCorpo(texto: string): string {
  const blocos: Bloco[] = []
  for (const linha of texto.replace(/\r\n?/g, "\n").split("\n")) {
    const limpa = corpoEmTexto(linha).replace(/\*\*|__/g, "").replace(/^\s*#+\s*/, "")
    if (!limpa.trim()) continue
    const m = limpa.match(/^(\s*)(?:([-•*–])|(\d{1,2})[.)])\s+(.*)$/)
    if (!m) {
      blocos.push({ tipo: "p", alinhamento: null, recuo: 0, trechos: [{ texto: limpa.trim() }] })
      continue
    }
    const ordenada = Boolean(m[3])
    const item = { nivel: Math.min(4, Math.floor(m[1].replace(/\t/g, "  ").length / 2)), trechos: [{ texto: m[4].trim() }] }
    const ultimo = blocos.at(-1)
    // O subitem segue na lista aberta, mesmo que o marcador mude.
    if (ultimo?.tipo === "lista" && (ultimo.ordenada === ordenada || item.nivel > 0)) ultimo.itens.push(item)
    else blocos.push({ tipo: "lista", ordenada, itens: [{ ...item, nivel: 0 }] })
  }
  return escreverCorpo(blocos)
}
