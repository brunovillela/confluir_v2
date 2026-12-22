import { formatarMoeda } from "@/lib/formato"

/**
 * QUEM ESTÁ COM DINHEIRO (22/12/2026): lembrete pessoal do responsável pelo
 * caixa. Não entra no saldo, no extrato nem na prestação. Lógica pura.
 */
export type LembreteCaixa = {
  id: string
  nome: string
  valor: number
  /** 'AAAA-MM-DD' */
  entregueEm: string
  observacao: string | null
  devolvidoEm: string | null
}

/** "hoje", "há 1 dia", "há 12 dias" (datas de calendário). */
export function haQuantosDias(entregueEm: string, hoje: string): string {
  const dias = Math.round((Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${entregueEm}T00:00:00Z`)) / 86_400_000)
  if (!(dias > 0)) return "hoje"
  return dias === 1 ? "há 1 dia" : `há ${dias} dias`
}

export function totalComOutros(lista: Pick<LembreteCaixa, "valor">[]): number {
  return lista.reduce((s, l) => s + Math.round(l.valor * 100), 0) / 100
}

/** A conta da gaveta: saldo do sistema menos o que está com outras pessoas. */
export function contaDaGaveta(lista: Pick<LembreteCaixa, "valor">[], saldo: number): string {
  const total = totalComOutros(lista)
  const resto = (Math.round(saldo * 100) - Math.round(total * 100)) / 100
  const inicio = `${formatarMoeda(total)} com outras pessoas.`
  return resto < 0
    ? `${inicio} É mais do que o saldo do caixa (${formatarMoeda(saldo)}): confira os valores.`
    : `${inicio} Pelo saldo, na gaveta deve haver ${formatarMoeda(resto)}.`
}

/** Aviso em Prestar contas: "R$ 100,00 com José e R$ 50,00 com Ana". Null = nada em aberto. */
export function resumoDosLembretes(lista: Pick<LembreteCaixa, "nome" | "valor">[]): string | null {
  if (lista.length === 0) return null
  const partes = lista.slice(0, 3).map((l) => `${formatarMoeda(l.valor)} com ${l.nome}`)
  const resto = lista.length - partes.length
  if (resto > 0) partes.push(`mais ${resto} ${resto === 1 ? "anotação" : "anotações"}`)
  return partes.length === 1 ? partes[0] : `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`
}
