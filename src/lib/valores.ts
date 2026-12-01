/** '1.234,56' | '1234,56' | '1234.56' → número (ou null se inválido). */
export function parseValorBR(bruto: string): number | null {
  let v = bruto.trim()
  if (!v) return null
  // Negativo de relatório contábil: "12,34-" ou "(12,34)".
  if (/^\(.*\)$/.test(v)) v = `-${v.slice(1, -1)}`
  else if (/^[^-]*\d-$/.test(v)) v = `-${v.slice(0, -1)}`
  const normalizado = v.includes(",")
    ? v.replace(/\./g, "").replace(",", ".")
    : v
  const limpo = normalizado.replace(/[^\d.-]/g, "")
  // Sem dígito ("abc", "-") não é valor: antes virava 0 e passava como R$ 0,00.
  if (!/\d/.test(limpo)) return null
  const n = Number(limpo)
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
