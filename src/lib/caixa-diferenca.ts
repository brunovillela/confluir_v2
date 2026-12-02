import { formatarMoeda } from "@/lib/formato"

/**
 * Diferença de caixa na prestação de contas: o dinheiro que o responsável
 * contou × o saldo que o sistema calcula. O acerto de fechamento continua
 * zerando o saldo calculado; o que muda é que a diferença precisa de
 * explicação e fica escrita no acerto e na prestação. Lógica pura.
 */

/** Positivo = sobra dinheiro; negativo = falta; null = não declarado. */
export function diferencaDeCaixa(declarado: number | null, saldo: number): number | null {
  if (declarado === null) return null
  return (Math.round(declarado * 100) - Math.round(saldo * 100)) / 100
}

/** "falta de R$ 10,00" / "sobra de R$ 10,00" / null quando bate. */
export function rotuloDaDiferenca(declarado: number | null, saldo: number): string | null {
  const d = diferencaDeCaixa(declarado, saldo)
  if (!d) return null
  return `${d < 0 ? "falta" : "sobra"} de ${formatarMoeda(Math.abs(d))}`
}

/** O que fica escrito quando não bate (ou não foi declarado); null = bateu. */
export function registroDaDiferenca(declarado: number | null, saldo: number): string | null {
  if (declarado === null) {
    return `Dinheiro em mãos não declarado; saldo do sistema ${formatarMoeda(saldo)}`
  }
  const rotulo = rotuloDaDiferenca(declarado, saldo)
  if (!rotulo) return null
  return `Diferença de caixa: ${rotulo} (declarado ${formatarMoeda(declarado)}, saldo do sistema ${formatarMoeda(saldo)})`
}
