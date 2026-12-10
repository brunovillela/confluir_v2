/**
 * TIPOS DE MOVIMENTAÇÃO DO CAIXA. Entram no saldo: o aporte (verba do
 * Financeiro) e a devolução (10/12/2026: compra paga em dinheiro pelo caixa e
 * cancelada pelo vendedor — o dinheiro volta ao caixa). Os demais saem:
 * compra, perda e acerto de fechamento.
 */
export const TIPOS_CREDITO_CAIXA = ["aporte", "devolucao"] as const

export function ehCreditoCaixa(tipo: string): boolean {
  return (TIPOS_CREDITO_CAIXA as readonly string[]).includes(tipo)
}
