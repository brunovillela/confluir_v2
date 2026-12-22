import { formatarMoeda } from "@/lib/formato"

/**
 * DESATIVAR CONTA DE CAIXA (22/12/2026): conta desativada sai dos totais e o
 * responsável perde Meu caixa — com dinheiro nela, ninguém prestaria contas.
 * Lógica pura; a tela mostra e a action confere.
 */
export type EstadoParaDesativar = {
  saldo: number
  prestacaoPendente: boolean
  aportesPendentes: number
  aReconhecer: number
}

/** O que falta resolver antes de desativar; lista vazia = pode. */
export function faltaParaDesativar(e: EstadoParaDesativar): string[] {
  const falta: string[] = []
  if (e.prestacaoPendente) falta.push("decidir a prestação de contas que está aguardando")
  if (e.aportesPendentes > 0) {
    falta.push(
      e.aportesPendentes === 1
        ? "o responsável confirmar ou recusar o aporte pendente"
        : `o responsável confirmar ou recusar os ${e.aportesPendentes} aportes pendentes`
    )
  }
  if (e.aReconhecer > 0) {
    falta.push(
      e.aReconhecer === 1
        ? "o responsável avaliar a despesa a reconhecer"
        : `o responsável avaliar as ${e.aReconhecer} despesas a reconhecer`
    )
  }
  if (Math.round(e.saldo * 100) !== 0 && !e.prestacaoPendente) {
    falta.push(`o responsável prestar contas do saldo de ${formatarMoeda(e.saldo)}`)
  }
  return falta
}

/**
 * Responsável que não pode mais prestar contas (saiu, está afastado): o
 * Financeiro acerta e desativa, com motivo. A prestação já enviada é ele
 * mesmo quem decide, então ela não entra nesta saída.
 */
export function podeAcertarEDesativar(e: EstadoParaDesativar): boolean {
  return !e.prestacaoPendente && faltaParaDesativar(e).length > 0
}
