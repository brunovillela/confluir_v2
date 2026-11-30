/**
 * "Na relação sem desconto" (30/11/2026): filiado que a empresa lista na
 * relação com valor zero. Não é falta (a empresa listar sem desconto costuma
 * ter motivo), mas pede acompanhamento: o caso é registrado como efeito
 * suspensivo de inadimplência com prazo para rever, e o motivo começa por
 * PREFIXO_SEM_DESCONTO — é assim que o relatório reconhece o acompanhamento.
 */
export const PREFIXO_SEM_DESCONTO = "Na relação sem desconto"

export const MOTIVOS_SEM_DESCONTO = [
  "Afastamento pelo INSS",
  "Licença (maternidade, sem vencimentos, outra)",
  "A empresa suspendeu o desconto — cobrar",
  "Outro",
] as const

/** Prazos para rever o caso, em dias. */
export const PRAZOS_SEM_DESCONTO = [30, 60, 90, 180] as const

export function motivoSemDesconto(motivo: string, observacao: string | null): string {
  return `${PREFIXO_SEM_DESCONTO}: ${motivo}${observacao ? ` — ${observacao}` : ""}`
}

/** O motivo gravado é de acompanhamento de "sem desconto"? Devolve o texto depois do prefixo. */
export function lerMotivoSemDesconto(motivo: string | null): string | null {
  if (!motivo?.startsWith(PREFIXO_SEM_DESCONTO)) return null
  return motivo.slice(PREFIXO_SEM_DESCONTO.length).replace(/^:\s*/, "")
}
