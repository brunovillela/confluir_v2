/**
 * Consumo de cada abastecimento (29/11/2026) — sem banco, seguro para o client.
 *
 * km/l do abastecimento = km rodado desde o abastecimento anterior do mesmo
 * carro ÷ litros deste (método do tanque cheio). O PADRÃO do carro é a mediana
 * dos km/l dele; o abastecimento muito abaixo dela (mais litros que o normal
 * para o km rodado) é "consumo alto" — erro de digitação, tanque de outro
 * carro, uso do cartão fora do carro ou problema mecânico; muito acima é
 * "rendeu demais" — quase sempre km ou litros digitados errado, ou o
 * abastecimento anterior que não encheu o tanque.
 */

export type AbastecimentoParaConsumo = {
  id: string
  /** Instante (ISO); só a ordem importa. */
  quando: string
  km: number | null
  litros: number | null
}

export type SituacaoConsumo = "alto" | "rendeu_demais"

export type ConsumoDoAbastecimento = {
  kmL: number
  /** Mediana do carro (km/l); nula com poucos abastecimentos para comparar. */
  padrao: number | null
  situacao: SituacaoConsumo | null
  /** Km rodado desde o abastecimento anterior. */
  kmDesde: number
}

/** Abaixo disso do padrão: consumo alto. */
export const LIMITE_CONSUMO_ALTO = 0.6
/** Acima disso do padrão: rendeu demais. */
export const LIMITE_RENDEU_DEMAIS = 1.7
/** Abastecimentos com km/l para formar o padrão do carro. */
export const MINIMO_PARA_PADRAO = 5
/** Um tanque não roda mais que isso: acima, falta lançamento no meio. */
const KM_MAXIMO_ENTRE_ABASTECIMENTOS = 2_000
/**
 * Abaixo disso desde o último cálculo, o abastecimento é completa (ou dois no
 * mesmo dia): os litros somam no próximo, em vez de virar um km/l absurdo.
 */
export const KM_MINIMO_PARA_CALCULAR = 150
/**
 * Km acima de padrão × isto desde o anterior não cabe num tanque: falta
 * abastecimento lançado no meio — não é "rendeu demais".
 */
const LITROS_DE_UM_TANQUE = 65
/** Padrão fora disso é hodômetro mal informado: o carro fica sem alerta. */
const PADRAO_PLAUSIVEL = { min: 3, max: 30 }

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b)
  const m = o.length >> 1
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/** km/l e situação de cada abastecimento de UM carro (id → consumo). */
export function consumoPorAbastecimento(
  lista: AbastecimentoParaConsumo[]
): Map<string, ConsumoDoAbastecimento> {
  const ordenados = lista
    .filter((a) => a.km !== null && a.km > 0)
    .sort((a, b) => a.quando.localeCompare(b.quando))
  const brutos: { id: string; kmL: number; kmDesde: number }[] = []
  // `ancora`: km do último ponto de cálculo; `litros`: o que entrou desde ele.
  let ancora: number | null = null
  let maior: number | null = null
  let litros = 0
  for (const [i, a] of ordenados.entries()) {
    const km = a.km as number
    // Leitura menor que a maior já vista (dígito a menos) não conta.
    if (maior !== null && km < maior) continue
    // Pico (dígito a mais): a leitura seguinte volta para baixo dela.
    const seguinte = ordenados[i + 1]?.km ?? null
    if (maior !== null && seguinte !== null && seguinte < km && seguinte >= maior) continue
    maior = km
    if (ancora === null) {
      ancora = km
      continue
    }
    litros += a.litros ?? 0
    const kmDesde = km - ancora
    if (kmDesde > KM_MAXIMO_ENTRE_ABASTECIMENTOS) {
      // Falta lançamento no meio: recomeça daqui.
      ancora = km
      litros = 0
      continue
    }
    if (kmDesde < KM_MINIMO_PARA_CALCULAR || litros <= 0) continue
    brutos.push({ id: a.id, kmL: kmDesde / litros, kmDesde })
    ancora = km
    litros = 0
  }
  const medianaBruta = brutos.length >= MINIMO_PARA_PADRAO ? mediana(brutos.map((b) => b.kmL)) : null
  const padrao =
    medianaBruta !== null && medianaBruta >= PADRAO_PLAUSIVEL.min && medianaBruta <= PADRAO_PLAUSIVEL.max
      ? medianaBruta
      : null
  const r = new Map<string, ConsumoDoAbastecimento>()
  for (const b of brutos) {
    const situacao: SituacaoConsumo | null =
      padrao === null
        ? null
        : b.kmL < padrao * LIMITE_CONSUMO_ALTO
          ? "alto"
          : b.kmL > padrao * LIMITE_RENDEU_DEMAIS && b.kmDesde <= padrao * LITROS_DE_UM_TANQUE
            ? "rendeu_demais"
            : null
    r.set(b.id, {
      kmL: Math.round(b.kmL * 10) / 10,
      padrao: padrao === null ? null : Math.round(padrao * 10) / 10,
      situacao,
      kmDesde: b.kmDesde,
    })
  }
  return r
}
