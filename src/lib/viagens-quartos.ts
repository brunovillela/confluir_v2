/**
 * Quartos divididos em Viagens (docs/plano-viagens-quartos.md): divisão do
 * valor, nome do quarto e ordem das sugestões. Puro, testado em
 * tests/unidade/viagens-quartos.spec.ts; seguro para o client.
 */
import { semAcento } from "@/lib/texto"

export type DivisaoQuarto = "igual" | "noites" | "manual"

export const ROTULO_DIVISAO: Record<DivisaoQuarto, string> = {
  igual: "Igual para todos",
  noites: "Por noites",
  manual: "Definir à mão",
}

/** "quarto duplo", "quarto triplo"… pelo número de ocupantes. */
export function nomeDoQuarto(ocupantes: number): string {
  const nomes: Record<number, string> = { 1: "individual", 2: "duplo", 3: "triplo", 4: "quádruplo" }
  return `quarto ${nomes[ocupantes] ?? `para ${ocupantes} pessoas`}`
}

/** Noites entre o check-in e o check-out (AAAA-MM-DD). */
export function noitesDe(checkin: string, checkout: string): number {
  const dia = (d: string) => Date.parse(`${d.slice(0, 10)}T00:00:00Z`)
  return Math.max(0, Math.round((dia(checkout) - dia(checkin)) / 86_400_000))
}

/**
 * Divide o total (em centavos) pelos pesos: todos 1 = igual; noites = por
 * noites. A sobra do arredondamento vai para a maior parte, e a soma bate.
 */
export function dividirCentavos(totalC: number, pesos: number[]): number[] {
  if (pesos.length === 0) return []
  const soma = pesos.reduce((s, p) => s + p, 0)
  const usados = soma > 0 ? pesos : pesos.map(() => 1)
  const base = soma > 0 ? soma : pesos.length
  const partes = usados.map((p) => Math.floor((totalC * p) / base))
  const sobra = totalC - partes.reduce((s, p) => s + p, 0)
  partes[partes.indexOf(Math.max(...partes))] += sobra
  return partes
}

/** Duas estadias se cruzam: há ao menos uma noite em comum. */
export function estadiasSeCruzam(
  a: { checkin: string; checkout: string },
  b: { checkin: string; checkout: string }
): boolean {
  return a.checkin < b.checkout && b.checkin < a.checkout
}

type Sugestao = { nome: string; cidade: string; quartoPedido: string; dividirCom: string | null }

/** O nome aparece no texto livre "Prefere dividir com" (nome inteiro, ou o primeiro e mais um). */
export function citado(texto: string | null, nome: string): boolean {
  if (!texto) return false
  const palavras = (s: string) => semAcento(s).split(/[^a-z0-9]+/).filter((p) => p.length > 2)
  const no = new Set(palavras(texto))
  const [primeiro, ...resto] = palavras(nome)
  if (!primeiro || !no.has(primeiro)) return false
  return resto.length === 0 || no.size === 1 || resto.some((p) => no.has(p))
}

/** Peso da sugestão: mesma cidade, depois preferência citada, depois quem pediu coletivo. */
export function pesoDaSugestao(eu: Sugestao, outro: Sugestao): number {
  const mesmaCidade = semAcento(eu.cidade).trim() === semAcento(outro.cidade).trim()
  const preferido = citado(eu.dividirCom, outro.nome) || citado(outro.dividirCom, eu.nome)
  return (mesmaCidade ? 4 : 0) + (preferido ? 2 : 0) + (outro.quartoPedido === "coletivo" ? 1 : 0)
}
