/**
 * Custo por km de cada carro (29/11/2026) — as contas, sem banco (seguras para
 * o client e testáveis). A consulta fica em lib/db/veiculos-custos.ts.
 */

/** Um uso acima disso entre duas leituras é erro de digitação (como KM_MAX_POR_USO). */
export const SALTO_MAXIMO_KM = 10_000

export type LeituraKm = {
  /** Instante ou data (ISO); só a ordem importa. */
  quando: string
  km: number
}

/**
 * Km rodado no período a partir das leituras do hodômetro (saídas, devoluções,
 * abastecimentos, checklists, manutenções), em ordem de data. Leitura errada
 * (dígito a menos ou a mais, número trocado) aparece fora da sequência: fica
 * a MAIOR SEQUÊNCIA CRESCENTE de leituras — um pico para cima ou para baixo
 * não cabe nela — e soma-se o avanço entre elas, ignorando ainda um salto
 * acima de 10.000 km entre duas seguidas (o pico no fim do período).
 */
export function kmRodado(leituras: LeituraKm[]): number {
  const kms = leituras
    .filter((l) => Number.isFinite(l.km) && l.km > 0)
    .sort((a, b) => a.quando.localeCompare(b.quando) || a.km - b.km)
    .map((l) => l.km)
  if (kms.length < 2) return 0
  // Maior subsequência não decrescente (paciência, O(n log n)).
  const pontas: number[] = [] // índice do último elemento de cada tamanho
  const anterior = new Array<number>(kms.length).fill(-1)
  for (let i = 0; i < kms.length; i++) {
    let lo = 0
    let hi = pontas.length
    while (lo < hi) {
      const meio = (lo + hi) >> 1
      if (kms[pontas[meio]] <= kms[i]) lo = meio + 1
      else hi = meio
    }
    if (lo > 0) anterior[i] = pontas[lo - 1]
    pontas[lo] = i
  }
  const sequencia: number[] = []
  for (let i = pontas[pontas.length - 1]; i >= 0; i = anterior[i]) sequencia.unshift(kms[i])
  let total = 0
  let ultima = sequencia[0]
  for (const km of sequencia.slice(1)) {
    const delta = km - ultima
    if (delta > SALTO_MAXIMO_KM) continue
    total += delta
    ultima = km
  }
  return total
}

function dias(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1
}

/**
 * Parte de uma cobrança (período de/até) que cai dentro da janela, pelos dias.
 * Ex.: cobrança de 01/11 a 30/11 de R$ 3.000 com a janela começando em 16/11
 * entra com R$ 1.500.
 */
export function parteNaJanela(
  cobranca: { de: string; ate: string; valor: number },
  janela: { de: string; ate: string }
): number {
  const de = cobranca.de > janela.de ? cobranca.de : janela.de
  const ate = cobranca.ate < janela.ate ? cobranca.ate : janela.ate
  if (de > ate) return 0
  const total = dias(cobranca.de, cobranca.ate)
  if (total <= 0) return 0
  return (cobranca.valor * dias(de, ate)) / total
}

export type CustoCarro = {
  veiculoId: string
  rotulo: string
  /** Próprio, locação ou locação dedicada — só para mostrar. */
  origem: "proprio" | "locacao"
  km: number
  combustivel: number
  manutencao: number
  locacao: number
  total: number
  /** Nulo sem km rodado no período (não dá para dividir). */
  porKm: number | null
  /** Litros e km/l do período, quando há abastecimento. */
  litros: number
}

export function fecharCusto(c: Omit<CustoCarro, "total" | "porKm">): CustoCarro {
  const total = Math.round((c.combustivel + c.manutencao + c.locacao) * 100) / 100
  return {
    ...c,
    combustivel: Math.round(c.combustivel * 100) / 100,
    manutencao: Math.round(c.manutencao * 100) / 100,
    locacao: Math.round(c.locacao * 100) / 100,
    total,
    porKm: c.km > 0 ? Math.round((total / c.km) * 100) / 100 : null,
  }
}
