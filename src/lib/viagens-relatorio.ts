import type { ModalPassagem, TipoItemViagem } from "@/lib/viagens-constantes"

/**
 * Contas do relatório de viagens de uma pessoa (ficha do diretor, página do
 * funcionário, Minhas viagens). Puro, testado em tests/unidade/viagens-relatorio.spec.ts.
 */

type ItemContavel = {
  tipo: TipoItemViagem
  modal: ModalPassagem | null
  checkin: string | null
  checkout: string | null
  valor: number | null
}

type ViagemContavel = {
  inicio: string | null
  createdAt: string
  itens: ItemContavel[]
}

export type ResumoAnoViagens = {
  ano: number
  viagens: number
  passagens: number
  aereas: number
  rodoviarias: number
  noites: number
  valor: number
}

/** Noites entre check-in e check-out (datas AAAA-MM-DD); 0 se faltar uma ou estiver invertido. */
export function noitesDaHospedagem(checkin: string | null, checkout: string | null): number {
  if (!checkin || !checkout) return 0
  const ini = Date.parse(`${checkin.slice(0, 10)}T00:00:00Z`)
  const fim = Date.parse(`${checkout.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(ini) || Number.isNaN(fim) || fim <= ini) return 0
  return Math.round((fim - ini) / 86_400_000)
}

/** O que a entidade pagou pela viagem: a soma dos itens com valor (no quarto coletivo, a parte da pessoa). */
export function valorDaViagem(v: { itens: { valor: number | null }[] }): number {
  return Math.round(v.itens.reduce((t, i) => t + (i.valor ?? 0), 0) * 100) / 100
}

/** Ano da viagem: o da primeira data (ida ou check-in); sem datas, o do pedido. */
export function anoDaViagem(v: { inicio: string | null; createdAt: string }): number {
  return Number((v.inicio ?? v.createdAt).slice(0, 4))
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

function juntar(partes: string[]): string {
  return partes.length <= 1 ? (partes[0] ?? "") : `${partes.slice(0, -1).join(", ")} e ${partes.at(-1)}`
}

/**
 * Descrição da compra gerada pela fatura da agência (01/12/2026): é o que a
 * auditoria das ordens lê, e ela exige quantidade e finalidade — "Passagens e
 * hospedagens — fatura X" era sempre apontado. Ex.: "Fatura nº 417 da agência:
 * 2 passagens rodoviárias e 1 hospedagem (2 diárias), para 2 pessoas, nas
 * viagens nº 12 (Encontro de Formação) e nº 15 (Plenária em Macaé)."
 */
export function descricaoDaFatura(
  numero: string,
  itens: {
    tipo: TipoItemViagem
    modal: ModalPassagem | null
    checkin: string | null
    checkout: string | null
    beneficiarioNome: string
    viagemNumero: number | null
    finalidade: string | null
  }[]
): string {
  const aereas = itens.filter((i) => i.tipo === "passagem" && i.modal !== "rodoviaria").length
  const rodoviarias = itens.filter((i) => i.tipo === "passagem" && i.modal === "rodoviaria").length
  const hospedagens = itens.filter((i) => i.tipo === "hospedagem")
  const noites = hospedagens.reduce((s, i) => s + noitesDaHospedagem(i.checkin, i.checkout), 0)
  const oQue = [
    aereas ? plural(aereas, "passagem aérea", "passagens aéreas") : "",
    rodoviarias ? plural(rodoviarias, "passagem rodoviária", "passagens rodoviárias") : "",
    hospedagens.length
      ? `${plural(hospedagens.length, "hospedagem", "hospedagens")}${noites ? ` (${plural(noites, "diária", "diárias")})` : ""}`
      : "",
  ].filter(Boolean)
  const pessoas = new Set(itens.map((i) => i.beneficiarioNome)).size
  const viagens = new Map<number | null, string | null>()
  for (const i of itens) if (!viagens.has(i.viagemNumero)) viagens.set(i.viagemNumero, i.finalidade)
  const corte = (s: string) => (s.length > 80 ? `${s.slice(0, 79).trimEnd()}…` : s)
  const quais = [...viagens]
    .sort((a, b) => (a[0] ?? 0) - (b[0] ?? 0))
    .map(([n, fim]) => `nº ${n ?? "—"}${fim ? ` (${corte(fim)})` : ""}`)
  return `Fatura nº ${numero.trim()} da agência: ${juntar(oQue)}, para ${plural(pessoas, "pessoa", "pessoas")}, ${quais.length === 1 ? "na viagem" : "nas viagens"} ${juntar(quais)}.`
}

/** Um resumo por ano, do mais recente ao mais antigo. */
export function resumirViagensPorAno(viagens: ViagemContavel[]): ResumoAnoViagens[] {
  const porAno = new Map<number, ResumoAnoViagens>()
  for (const v of viagens) {
    const ano = anoDaViagem(v)
    const r =
      porAno.get(ano) ??
      { ano, viagens: 0, passagens: 0, aereas: 0, rodoviarias: 0, noites: 0, valor: 0 }
    r.viagens++
    for (const i of v.itens) {
      if (i.tipo === "passagem") {
        r.passagens++
        if (i.modal === "rodoviaria") r.rodoviarias++
        else r.aereas++
      } else {
        r.noites += noitesDaHospedagem(i.checkin, i.checkout)
      }
    }
    r.valor = Math.round((r.valor + valorDaViagem(v)) * 100) / 100
    porAno.set(ano, r)
  }
  return [...porAno.values()].sort((a, b) => b.ano - a.ano)
}
