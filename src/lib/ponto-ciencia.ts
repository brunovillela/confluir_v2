/**
 * CIÊNCIA DO ESPELHO DE PONTO (ondas da operação do ponto, Onda 4 —
 * 29/11/2026). Módulo puro (servidor).
 *
 * O funcionário responde ao espelho liberado: concordo, ou contesto com o
 * motivo. A resposta guarda o código (hash) do espelho naquele momento — as
 * marcações do mês e as horas realizadas, o que ele viu. Se o espelho muda
 * (correção, contestação aceita), o código muda e a ciência é pedida de novo.
 * Saldos e horas pagas ficam fora do código: vêm depois (contracheque,
 * cascata) e não mudam o que aconteceu no mês.
 */

import { createHash } from "node:crypto"

export type EspelhoParaHash = {
  marcacoes: { dias?: { data: string; ocorrencia?: string | null; marcacoes?: string[] }[] } | null
  horas_realizadas_70: number | string | null
  horas_realizadas_100: number | string | null
  arquivo: string | null
}

const num = (v: number | string | null) => (v === null || v === undefined || v === "" ? null : Number(Number(v).toFixed(2)))

/** Código do espelho: muda quando muda o que o funcionário viu. */
export function hashEspelho(r: EspelhoParaHash): string {
  const dias = (r.marcacoes?.dias ?? [])
    .map((d) => [d.data, d.ocorrencia ?? null, [...(d.marcacoes ?? [])]] as const)
    .sort((a, b) => a[0].localeCompare(b[0]))
  const base = JSON.stringify({ dias, he70: num(r.horas_realizadas_70), he100: num(r.horas_realizadas_100), arquivo: r.arquivo ?? null })
  return createHash("sha256").update(base).digest("hex")
}

export type RespostaCiencia = {
  id: string
  resposta: "concordo" | "contesto"
  motivo: string | null
  hash: string
  respondidoEm: string
  decisao: "aceita" | "mantida" | "substituida" | null
  respostaGestao: string | null
  decididoEm: string | null
  /** Contestação aceita, corrigida fora do espelho: o Pessoal pediu a nova ciência (Onda 3, 04/12/2026). */
  reabertaEm?: string | null
}

export type SituacaoCiencia =
  /** Sem resposta válida: o funcionário precisa responder. */
  | "pendente"
  /** Respondeu, mas o espelho mudou depois: responder de novo. */
  | "espelho_mudou"
  | "concordou"
  /** Contestou e o Pessoal ainda não respondeu. */
  | "contestada"
  /** O Pessoal aceitou a contestação: o espelho vai ser corrigido. */
  | "aceita"
  /** O Pessoal manteve o espelho, com a resposta ao funcionário. */
  | "mantida"

export const ROTULO_CIENCIA: Record<SituacaoCiencia, string> = {
  pendente: "sem ciência",
  espelho_mudou: "espelho mudou — nova ciência",
  concordou: "de acordo",
  contestada: "contestado — aguardando o Pessoal",
  aceita: "contestação aceita — aguardando correção",
  mantida: "contestação respondida — espelho mantido",
}

/** Situação pela última resposta (a mais recente) e o código atual do espelho. */
export function situacaoCiencia(ultima: RespostaCiencia | null, hashAtual: string): SituacaoCiencia {
  if (!ultima) return "pendente"
  if (ultima.hash !== hashAtual) return "espelho_mudou"
  if (ultima.resposta === "concordo") return "concordou"
  // Aceita e corrigida fora do espelho (horas pagas, ausência): o Pessoal pede a
  // nova ciência à mão — antes ficava "aguardando correção" para sempre.
  if (ultima.decisao === "aceita") return ultima.reabertaEm ? "espelho_mudou" : "aceita"
  if (ultima.decisao === "mantida") return "mantida"
  return "contestada"
}

/** Pede a ação do funcionário? (sem resposta, ou o espelho mudou). */
export const cienciaAFazer = (s: SituacaoCiencia) => s === "pendente" || s === "espelho_mudou"

/** Fecha o mês para o funcionário? (de acordo, ou contestação respondida). */
export const cienciaResolvida = (s: SituacaoCiencia) => s === "concordou" || s === "mantida"

export type ResumoFechamento = {
  liberados: number
  comCiencia: number
  semCiencia: number
  contestacoesAbertas: number
  aguardandoCorrecao: number
  justificativasADecidir: number
}

/** Frases do que falta, para a confirmação de finalizar a remessa. */
export function pendenciasDoFechamento(r: ResumoFechamento): string[] {
  const out: string[] = []
  if (r.contestacoesAbertas) out.push(`${r.contestacoesAbertas} contestação(ões) do espelho sem resposta`)
  if (r.aguardandoCorrecao) out.push(`${r.aguardandoCorrecao} contestação(ões) aceita(s) com o espelho ainda sem correção`)
  if (r.justificativasADecidir) out.push(`${r.justificativasADecidir} justificativa(s) de dias do ponto sem decisão`)
  if (r.semCiencia) out.push(`${r.semCiencia} de ${r.liberados} funcionário(s) sem ciência do espelho`)
  return out
}
