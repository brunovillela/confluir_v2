import { podeAcessar, type Permissoes } from "@/lib/permissoes"

/**
 * Link de uma ordem de pagamento para quem está vendo (11/12/2026): quem tem o
 * Financeiro abre a página da ordem; os demais (quem autoriza, quem cuida de
 * contratos ou de custeios) abrem o extrato em PDF pela rota de /painel/aprovar,
 * pois o proxy barra /painel/financeiro/… para quem não tem o módulo.
 */
export function hrefOrdemPara(permissoes: Permissoes | null, ordemId: string): string {
  return podeAcessar(permissoes, "financeiro_pagamento", ["financeiro_leitura"])
    ? `/painel/financeiro/ordens/${ordemId}`
    : `/painel/aprovar/ordens/${ordemId}/extrato`
}
