/**
 * Marcos do lembrete da ordem vencida em autorização, em dias depois do
 * vencimento: 0 (vence hoje), 3, e depois a cada 7 (10, 17, 24…). Devolve o
 * último marco já alcançado — o tick que pular um dia ainda manda o lembrete.
 */
export function marcoDoLembrete(dias: number): number | null {
  if (dias < 0) return null
  if (dias < 3) return 0
  if (dias < 10) return 3
  return 3 + 7 * Math.floor((dias - 3) / 7)
}
