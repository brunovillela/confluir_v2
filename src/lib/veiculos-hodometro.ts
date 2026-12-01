/**
 * Hodômetro atual de um veículo = a ÚLTIMA leitura registrada, venha de onde
 * vier (saída, devolução, abastecimento, checklist ou manutenção) — pedido da
 * gestão em 01/12/2026. É ela que baliza manutenção, checklist, saída e o que
 * mais depender do km do carro. Funções puras (sem banco), testadas à parte.
 */

export type FonteKm = "saida" | "devolucao" | "abastecimento" | "checklist" | "manutencao"

export type LeituraKm = {
  km: number
  /** Dia (Brasília), AAAA-MM-DD. */
  dia: string
  /** Hora (Brasília), HH:MM — nula quando o lançamento só tem a data. */
  hora: string | null
  fonte: FonteKm
}

export const ROTULO_FONTE_KM: Record<FonteKm, string> = {
  saida: "saída",
  devolucao: "devolução",
  abastecimento: "abastecimento",
  checklist: "checklist",
  manutencao: "manutenção",
}

const FMT_DIA = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
const FMT_HORA = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
})

/**
 * Leitura a partir do km e do momento do lançamento. `instante` é um
 * timestamp (vira dia e hora de Brasília); `dia` é a data pura do lançamento,
 * usada quando não há instante. Km nulo, zero ou inválido não é leitura.
 */
export function leitura(
  fonte: FonteKm,
  km: unknown,
  instante: unknown,
  dia?: unknown
): LeituraKm | null {
  if (km === null || km === undefined || km === "") return null
  const v = Number(km)
  if (!Number.isFinite(v) || v <= 0) return null
  const t = instante ? Date.parse(String(instante)) : NaN
  if (Number.isFinite(t)) {
    const d = new Date(t)
    return { km: v, dia: FMT_DIA.format(d), hora: FMT_HORA.format(d), fonte }
  }
  const soDia = String(dia ?? "").slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(soDia)) return null
  return { km: v, dia: soDia, hora: null, fonte }
}

/**
 * A leitura mais recente: o dia mais novo; no mesmo dia, a hora mais tarde
 * quando as duas têm hora — sem hora de um dos lados (ou na mesma hora), vale
 * o km maior, porque no mesmo dia o carro só anda para a frente.
 */
export function maisRecente(leituras: (LeituraKm | null | undefined)[]): LeituraKm | null {
  let melhor: LeituraKm | null = null
  for (const l of leituras) {
    if (!l) continue
    if (!melhor || depois(l, melhor)) melhor = l
  }
  return melhor
}

function depois(a: LeituraKm, b: LeituraKm): boolean {
  if (a.dia !== b.dia) return a.dia > b.dia
  if (a.hora && b.hora && a.hora !== b.hora) return a.hora > b.hora
  return a.km > b.km
}

/** Leituras de uma linha de veiculos_disponibilidade (saída e devolução). */
export function leiturasDaMovimentacao(m: Record<string, unknown>): LeituraKm[] {
  return [
    leitura("saida", m.hodometro_retirada, m.retirada_em, m.data_retirada),
    // Devolução sem data é movimentação em aberto: não tem km de volta.
    m.data_devolucao || m.devolucao_em
      ? leitura("devolucao", m.hodometro_devolucao, m.devolucao_em, m.data_devolucao)
      : null,
  ].filter((l): l is LeituraKm => l !== null)
}

/** Momento-limite (Brasília); hora nula = qualquer hora do dia. */
export type MomentoKm = { dia: string; hora: string | null }

/**
 * A leitura foi registrada até o momento? No mesmo dia, sem hora de um dos
 * lados, conta como anterior (na dúvida, quem lança confere o km).
 */
export function registradaAte(l: LeituraKm, limite: MomentoKm): boolean {
  if (l.dia !== limite.dia) return l.dia < limite.dia
  if (!l.hora || !limite.hora) return true
  return l.hora <= limite.hora
}

/** A última leitura registrada até o momento — a referência de um lançamento retroativo. */
export function ultimaAte(leituras: (LeituraKm | null | undefined)[], limite: MomentoKm): LeituraKm | null {
  return maisRecente(leituras.filter((l): l is LeituraKm => Boolean(l) && registradaAte(l as LeituraKm, limite)))
}

/** Momento (Brasília) de um instante ISO ou de uma data pura. */
export function momentoKm(instanteOuDia: string): MomentoKm | null {
  const l = leitura("checklist", 1, /T/.test(instanteOuDia) ? instanteOuDia : null, instanteOuDia)
  return l ? { dia: l.dia, hora: l.hora } : null
}

/** Texto curto da leitura: "48.350 km (devolução em 20/11/2026)". */
export function descreverLeitura(l: LeituraKm): string {
  return `${l.km.toLocaleString("pt-BR")} km (${ROTULO_FONTE_KM[l.fonte]} em ${l.dia.split("-").reverse().join("/")}${l.hora ? ` às ${l.hora}` : ""})`
}
