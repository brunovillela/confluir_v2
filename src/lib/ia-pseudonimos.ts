/**
 * NOMES TROCADOS POR CÓDIGOS ANTES DA IA (Onda 4 do ponto, 04/12/2026, LGPD).
 * A IA recebe "F01", "F02"… — código que não se flexiona ("Funcionária 03",
 * "funcionários 01 e 02" escapariam da volta); a resposta volta com os nomes,
 * trocados aqui. Módulo puro.
 */

/** Nome → código para a IA, e a volta. */
export function pseudonimos(nomes: string[]): { codigo: (nome: string) => string; restaurar: <T>(v: T) => T } {
  const ida = new Map<string, string>()
  for (const n of nomes) if (!ida.has(n)) ida.set(n, `F${String(ida.size + 1).padStart(2, "0")}`)
  const volta = new Map([...ida].map(([n, c]) => [c, n]))
  const trocar = (t: string) => t.replace(/\bF\d{2,3}\b/g, (c) => volta.get(c) ?? c)
  const restaurar = <T,>(v: T): T => {
    if (typeof v === "string") return trocar(v) as T
    if (Array.isArray(v)) return v.map((x) => restaurar(x)) as T
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, restaurar(x)])) as T
    return v
  }
  return { codigo: (n) => ida.get(n) ?? n, restaurar }
}
