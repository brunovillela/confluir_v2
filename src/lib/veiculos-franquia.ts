/**
 * Uso da franquia de km do carro de locação (29/11/2026) — sem banco.
 *
 * A franquia é mensal (km por mês incluídos no aluguel; o que passar a
 * locadora cobra à parte). O km de cada mês vem das leituras do hodômetro
 * (kmRodado), contando a partir da última leitura antes do mês começar. O mês
 * corrente ganha a PROJEÇÃO — o ritmo até hoje levado ao fim do mês — para
 * avisar antes de estourar.
 */
import { kmRodado, type LeituraKm } from "@/lib/veiculos-custo"

export type UsoMes = { mes: string; km: number }

export type UsoFranquia = {
  franquia: number
  /** Km do mês corrente até hoje. */
  kmMes: number
  /** Km do mês corrente no ritmo de até hoje; nulo nos 3 primeiros dias (pouco para projetar). */
  projecao: number | null
  /** Meses fechados anteriores (do mais recente ao mais antigo), até 3. */
  anteriores: UsoMes[]
  situacao: "passou" | "vai_passar" | null
}

function diasNoMes(mes: string): number {
  const [a, m] = mes.split("-").map(Number)
  return new Date(Date.UTC(a, m, 0)).getUTCDate()
}

function mesAnterior(mes: string): string {
  const [a, m] = mes.split("-").map(Number)
  return new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7)
}

/** Km rodado no mês (AAAA-MM), a partir da última leitura antes dele. */
export function kmDoMes(leituras: LeituraKm[], mes: string): number {
  const antes = leituras.filter((l) => l.quando.slice(0, 7) < mes)
  const base = antes.sort((a, b) => b.quando.localeCompare(a.quando))[0]
  const doMes = leituras.filter((l) => l.quando.slice(0, 7) === mes)
  return kmRodado(base ? [base, ...doMes] : doMes)
}

export function usoDaFranquia(leituras: LeituraKm[], franquia: number, hoje: string): UsoFranquia {
  const mes = hoje.slice(0, 7)
  const dia = Number(hoje.slice(8, 10))
  const kmMes = kmDoMes(leituras, mes)
  const projecao = dia > 3 ? Math.round((kmMes / dia) * diasNoMes(mes)) : null
  const anteriores: UsoMes[] = []
  let m = mes
  for (let i = 0; i < 3; i++) {
    m = mesAnterior(m)
    anteriores.push({ mes: m, km: kmDoMes(leituras, m) })
  }
  const situacao =
    kmMes > franquia ? "passou" : projecao !== null && projecao > franquia ? "vai_passar" : null
  return { franquia, kmMes, projecao, anteriores, situacao }
}
