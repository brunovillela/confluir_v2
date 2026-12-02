import { CONDICAO_COLETIVA } from "@/lib/filiacao"

/**
 * O que a reversão de uma filiação coletiva desfaz (02/12/2026). Conta só quem
 * a reversão altera: o cadastro criado ou alterado pelo lote. Já era ativo,
 * ignorado e quem desistiu no prazo ficam como estão. Client-safe.
 */
export type ImpactoReversao = {
  total: number
  /** Já filiados Ativos: a reversão os tira do quadro. */
  ativos: number
  /** Já informados à empresa, ainda não Ativos. */
  aguardando: number
  /** Ainda em processo, dentro do prazo de desistência. */
  emProcesso: number
  /** Mudaram de condição por fora do lote (desfiliação, falecimento…). */
  outras: number
}

export function impactoDaReversao(
  itens: { resultado: string | null; filiacao_id: string | null; condicaoAtual: string | null }[]
): ImpactoReversao {
  const r: ImpactoReversao = { total: 0, ativos: 0, aguardando: 0, emProcesso: 0, outras: 0 }
  for (const i of itens) {
    if (!i.filiacao_id || (i.resultado !== "criado" && i.resultado !== "recarimbado")) continue
    r.total++
    if (i.condicaoAtual === "Ativo") r.ativos++
    else if (i.condicaoAtual === "Filiação aguarda fonte") r.aguardando++
    else if (i.condicaoAtual === CONDICAO_COLETIVA) r.emProcesso++
    else r.outras++
  }
  return r
}

/** Alguém já passou do prazo: pede a confirmação com as contagens e o aviso à empresa. */
export function reversaoDepoisDoPrazo(r: ImpactoReversao): boolean {
  return r.ativos + r.aguardando > 0
}

/** Identifica o que a pessoa viu na tela: se mudar até o envio, a reversão é recusada. */
export function marcaDoImpacto(r: ImpactoReversao): string {
  return `${r.total}-${r.ativos}-${r.aguardando}-${r.outras}`
}
