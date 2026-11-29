/**
 * Opções do "Baixar confirmados…" (19/11/2026). Puro, fora do `server-only`:
 * o painel do cliente monta a URL com estes nomes e as rotas leem de volta com
 * `lerOpcoesRelacao`, então os dois lados não desencontram.
 */

export type QuemNaRelacao = "todos" | "filiados" | "convidados" | "nao_filiados"
export type FormatoRelacao = "xlsx" | "pdf" | "assinatura"
/** Recorte pela presença registrada na porta (26/11/2026). */
export type PresencaNaRelacao = "todos" | "presentes" | "ausentes"

export type OpcoesRelacao = {
  quem: QuemNaRelacao
  /** Inclui a lista de espera, além dos confirmados. */
  espera: boolean
  /** CPF parcial (***.456.789-**): basta para conferir na porta. */
  cpfParcial: boolean
  /** Leva e-mail e telefone. Desligado para arquivo que vai a terceiro. */
  contato: boolean
  /**
   * presentes: quem teve presença registrada (qualquer situação); ausentes: os
   * confirmados sem presença. Com `dia`, conta só aquele dia do evento.
   */
  presenca: PresencaNaRelacao
  dia: string | null
  /**
   * Agrupa por quem convidou (29/11/2026): no PDF, uma folha por grupo — cada
   * diretor recebe na porta a lista dos seus convidados. No Excel, ordena.
   */
  agrupar: boolean
}

export const QUEM_NA_RELACAO: { valor: QuemNaRelacao; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos" },
  { valor: "filiados", rotulo: "Só filiados" },
  { valor: "convidados", rotulo: "Só convidados" },
  { valor: "nao_filiados", rotulo: "Só não filiados" },
]

export const PRESENCA_NA_RELACAO: { valor: PresencaNaRelacao; rotulo: string }[] = [
  { valor: "todos", rotulo: "Todos os confirmados" },
  { valor: "presentes", rotulo: "Só quem veio" },
  { valor: "ausentes", rotulo: "Só quem faltou" },
]

export const OPCOES_PADRAO: OpcoesRelacao = {
  quem: "todos",
  espera: false,
  cpfParcial: false,
  contato: true,
  presenca: "todos",
  dia: null,
  agrupar: false,
}

export function lerOpcoesRelacao(sp: URLSearchParams): OpcoesRelacao {
  const quem = sp.get("quem") as QuemNaRelacao | null
  return {
    // `filiados=1` era o parâmetro do primeiro "Excel só filiados".
    quem: QUEM_NA_RELACAO.some((q) => q.valor === quem) ? quem! : sp.get("filiados") === "1" ? "filiados" : "todos",
    espera: sp.get("espera") === "1",
    cpfParcial: sp.get("cpf") === "parcial",
    contato: sp.get("contato") !== "0",
    presenca: PRESENCA_NA_RELACAO.some((p) => p.valor === sp.get("presenca"))
      ? (sp.get("presenca") as PresencaNaRelacao)
      : "todos",
    dia: sp.get("dia") || null,
    agrupar: sp.get("agrupar") === "1",
  }
}

export function urlRelacao(eventoId: string, formato: FormatoRelacao, o: OpcoesRelacao): string {
  const sp = new URLSearchParams()
  if (formato === "assinatura") sp.set("assinatura", "1")
  if (o.quem !== "todos") sp.set("quem", o.quem)
  if (o.espera) sp.set("espera", "1")
  if (o.cpfParcial) sp.set("cpf", "parcial")
  if (!o.contato) sp.set("contato", "0")
  if (o.presenca !== "todos") sp.set("presenca", o.presenca)
  if (o.presenca !== "todos" && o.dia) sp.set("dia", o.dia)
  if (o.agrupar) sp.set("agrupar", "1")
  const q = sp.toString()
  return `/painel/eventos/${eventoId}/confirmados/${formato === "xlsx" ? "xlsx" : "pdf"}${q ? `?${q}` : ""}`
}

/** "012.345.678-90" → "***.345.678-**": os dígitos do meio bastam para conferir. */
export function cpfParcial(cpf: string | null): string | null {
  const d = (cpf ?? "").replace(/\D/g, "")
  if (d.length !== 11) return cpf ? "***" : null
  return `***.${d.slice(3, 6)}.${d.slice(6, 9)}-**`
}

/** Recorte em palavras, para o subtítulo do PDF e o livro de exportações. */
export function descreverRecorte(o: OpcoesRelacao, rotuloDia?: string | null): string {
  const base =
    o.presenca === "presentes"
      ? "quem veio"
      : o.presenca === "ausentes"
        ? "confirmados que faltaram"
        : o.espera
          ? "confirmados e lista de espera"
          : "confirmados"
  const partes = [
    o.presenca !== "todos" && rotuloDia ? `${base} em ${rotuloDia}` : base,
    o.quem !== "todos" ? QUEM_NA_RELACAO.find((q) => q.valor === o.quem)!.rotulo.toLowerCase() : null,
    o.cpfParcial ? "CPF parcial" : null,
    o.contato ? null : "sem contato",
    o.agrupar ? "por quem convidou" : null,
  ]
  return partes.filter(Boolean).join(" · ")
}

/** Grupo de quem não foi convidado: chegou pelo link público ou pelo portal. */
export const GRUPO_SEM_CONVITE = "Inscritos pelo link público ou pelo portal"
/** Convidado lançado sem dizer quem convidou. */
export const GRUPO_SEM_QUEM_CONVIDOU = "Convidados sem indicação de quem convidou"

/** Em qual grupo a pessoa cai quando a relação sai por quem convidou. */
export function grupoDoConvite(convidado: boolean, convidadoPor: string | null): string {
  if (!convidado) return GRUPO_SEM_CONVITE
  const quem = (convidadoPor ?? "").trim().replace(/\s+/g, " ")
  return quem || GRUPO_SEM_QUEM_CONVIDOU
}

/**
 * Agrupa mantendo a ordem de cada grupo. Os grupos de quem convidou vêm em
 * ordem alfabética (sem diferenciar maiúscula e acento — "joão" e "João" são
 * o mesmo grupo); depois os sem indicação e, por último, os inscritos sem
 * convite.
 */
export function agruparPorConvite<T>(
  linhas: T[],
  chave: (l: T) => { convidado: boolean; convidadoPor: string | null }
): { titulo: string; linhas: T[] }[] {
  const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  const grupos = new Map<string, { titulo: string; linhas: T[] }>()
  for (const l of linhas) {
    const k = chave(l)
    const titulo = grupoDoConvite(k.convidado, k.convidadoPor)
    const id = norm(titulo)
    const g = grupos.get(id) ?? { titulo, linhas: [] }
    g.linhas.push(l)
    grupos.set(id, g)
  }
  const peso = (titulo: string) =>
    titulo === GRUPO_SEM_CONVITE ? 2 : titulo === GRUPO_SEM_QUEM_CONVIDOU ? 1 : 0
  return [...grupos.values()].sort(
    (a, b) => peso(a.titulo) - peso(b.titulo) || a.titulo.localeCompare(b.titulo, "pt-BR", { sensitivity: "base" })
  )
}
