export const SITUACOES_COBRANCA = [
  { valor: "aberta", rotulo: "Abertas" },
  { valor: "vencidas", rotulo: "Vencidas" },
  { valor: "paga", rotulo: "Pagas" },
  { valor: "cancelada", rotulo: "Canceladas" },
  { valor: "todas", rotulo: "Todas" },
] as const

export function lerSituacaoCobranca(bruto: string | null | undefined) {
  return SITUACOES_COBRANCA.find((s) => s.valor === bruto)?.valor ?? "aberta"
}
