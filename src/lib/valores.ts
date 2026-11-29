/** '1.234,56' | '1234,56' | '1234.56' → número (ou null se inválido). */
export function parseValorBR(bruto: string): number | null {
  const v = bruto.trim()
  if (!v) return null
  const normalizado = v.includes(",")
    ? v.replace(/\./g, "").replace(",", ".")
    : v
  const n = Number(normalizado.replace(/[^\d.-]/g, ""))
  return Number.isFinite(n) ? n : null
}

/**
 * Dinheiro digitado: como parseValorBR, mas sem vírgula o ponto seguido de
 * grupos de 3 dígitos é milhar — "2.450" é R$ 2.450, não R$ 2,45 ("1234.56"
 * segue decimal). Não serve para litros ("42.123" de bomba tem 3 casas).
 */
export function parseMoedaBR(bruto: string): number | null {
  const v = bruto.trim()
  if (!v.includes(",") && /^-?\s*(R\$\s*)?\d{1,3}(\.\d{3})+$/i.test(v)) {
    return parseValorBR(v.replace(/\./g, ""))
  }
  return parseValorBR(v)
}
