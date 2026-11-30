/**
 * QUEM ESTÁ ATIVO (30/11/2026). Módulo puro.
 *
 * O desligamento grava o último dia do contrato — às vezes no futuro (aviso
 * prévio trabalhado). A pessoa continua ativa até esse dia, inclusive: some
 * dos ativos só a partir do dia seguinte.
 */

export function vinculoAtivo(demissao: string | null | undefined, hoje: string): boolean {
  return !demissao || String(demissao).slice(0, 10) >= hoje
}

/** Filtro PostgREST equivalente, para `.or(...)` em vinculos_trabalhistas. */
export function filtroVinculoAtivo(hoje: string): string {
  return `contrato_demissao.is.null,contrato_demissao.gte.${hoje}`
}
