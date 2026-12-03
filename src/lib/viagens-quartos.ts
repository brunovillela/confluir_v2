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

/**
 * Quarto de cada hospedagem, com todos os ocupantes ("Quarto duplo: Ana, Bia"),
 * por id do item. Vale para a lista inteira: o colega pode estar numa viagem
 * que o filtro deixou de fora. Quem teve a viagem cancelada ou recusada antes
 * da reserva não ocupa o quarto; depois dela, mantém a parte.
 */
export function quartosComOcupantes(
  viagens: {
    situacao: string
    beneficiarioNome: string
    itens: { id: string; quartoId: string | null; reservado: boolean }[]
  }[]
): Map<string, string> {
  const quartos = new Map<string, { itemId: string; nome: string }[]>()
  for (const v of viagens) {
    const encerrada = v.situacao === "cancelada" || v.situacao === "recusada"
    for (const i of v.itens) {
      if (!i.quartoId || (encerrada && !i.reservado)) continue
      quartos.set(i.quartoId, [...(quartos.get(i.quartoId) ?? []), { itemId: i.id, nome: v.beneficiarioNome }])
    }
  }
  const porItem = new Map<string, string>()
  for (const ocupantes of quartos.values()) {
    const nome = nomeDoQuarto(ocupantes.length)
    const nomes = ocupantes.map((o) => o.nome).sort((a, b) => a.localeCompare(b, "pt-BR"))
    for (const o of ocupantes) porItem.set(o.itemId, `${nome[0].toUpperCase()}${nome.slice(1)}: ${nomes.join(", ")}`)
  }
  return porItem
}

export type QuartoFaturado = { quartoId: string; total: number; divisao: DivisaoQuarto }

/**
 * O quarto entra inteiro numa fatura só, e as partes somam o total dele.
 * Devolve a primeira mensagem de erro; nulo se está tudo certo. `faturaveis`
 * são todas as hospedagens que aguardam fatura; `linhas`, as marcadas.
 */
export function conferirQuartosDaFatura(
  faturaveis: { itemId: string; quartoId: string | null; beneficiarioNome: string }[],
  linhas: { itemId: string; valor: number }[],
  quartos: QuartoFaturado[]
): string | null {
  const valor = new Map(linhas.map((l) => [l.itemId, l.valor]))
  const ids = new Set(faturaveis.filter((i) => i.quartoId && valor.has(i.itemId)).map((i) => i.quartoId!))
  for (const id of ids) {
    const ocupantes = faturaveis.filter((i) => i.quartoId === id)
    const falta = ocupantes.filter((i) => !valor.has(i.itemId)).map((i) => i.beneficiarioNome)
    if (falta.length) {
      return `O quarto entra inteiro na fatura, e falta ${falta.join(", ")}. O quarto mudou: recarregue a página.`
    }
    const quarto = quartos.find((q) => q.quartoId === id)
    if (!quarto) return "Este item passou a dividir um quarto — recarregue a página."
    if (!Number.isFinite(quarto.total) || quarto.total <= 0) return "Informe o valor total do quarto."
    const soma = ocupantes.reduce((s, i) => s + Math.round((valor.get(i.itemId) ?? 0) * 100), 0)
    if (soma !== Math.round(quarto.total * 100)) {
      const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",")
      return `As partes do quarto de ${ocupantes.map((i) => i.beneficiarioNome).join(", ")} somam R$ ${reais(soma)}, e o total é R$ ${reais(Math.round(quarto.total * 100))}.`
    }
  }
  if (quartos.some((q) => !ids.has(q.quartoId))) return "Um dos quartos mudou — recarregue a página."
  return null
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
