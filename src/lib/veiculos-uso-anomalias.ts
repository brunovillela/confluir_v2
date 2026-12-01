/**
 * Anomalias do histórico de uso de um veículo (pedido da gestão, 01/12/2026):
 * apontamentos que não fecham entre si e precisam ser conferidos ou corrigidos.
 * Funções puras, testadas à parte.
 */

export type TipoAnomaliaUso =
  | "km_volta_menor"
  | "volta_antes_saida"
  | "saida_menor_volta_anterior"
  | "saida_maior_volta_anterior"

export type AnomaliaUso = { tipo: TipoAnomaliaUso; texto: string }

export type MovimentacaoParaAnomalia = {
  id: string
  data_retirada: string | null
  data_devolucao: string | null
  retirada_em: string | null
  devolucao_em: string | null
  hodometro_retirada: number | null
  hodometro_devolucao: number | null
}

const km = (n: number) => `${n.toLocaleString("pt-BR")} km`
const dataBR = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/")

/**
 * Anomalias de cada movimentação. `movimentacoes` vem na ordem do histórico:
 * da mais nova para a mais antiga — a "volta anterior" de uma saída é a
 * devolução da movimentação seguinte na lista.
 *
 * - km de volta menor que o de saída;
 * - volta (data/hora) antes da saída;
 * - km de saída diferente do km da volta anterior: menor (dígito trocado ou
 *   volta lançada a mais) ou maior (o carro rodou sem registro de uso).
 */
export function anomaliasDoUso(
  movimentacoes: MovimentacaoParaAnomalia[]
): Map<string, AnomaliaUso[]> {
  const mapa = new Map<string, AnomaliaUso[]>()
  const anotar = (id: string, a: AnomaliaUso) => {
    if (!mapa.has(id)) mapa.set(id, [])
    mapa.get(id)!.push(a)
  }

  movimentacoes.forEach((m, i) => {
    const sai = m.hodometro_retirada
    const volta = m.hodometro_devolucao
    if (sai !== null && volta !== null && volta < sai) {
      anotar(m.id, {
        tipo: "km_volta_menor",
        texto: `Km da volta (${km(volta)}) menor que o da saída (${km(sai)}).`,
      })
    }

    if (m.data_retirada && m.data_devolucao) {
      const diaSai = m.data_retirada.slice(0, 10)
      const diaVolta = m.data_devolucao.slice(0, 10)
      const antes =
        diaVolta < diaSai ||
        (diaVolta === diaSai &&
          m.retirada_em !== null &&
          m.devolucao_em !== null &&
          Date.parse(m.devolucao_em) < Date.parse(m.retirada_em))
      if (antes) {
        anotar(m.id, {
          tipo: "volta_antes_saida",
          texto: `Volta em ${dataBR(diaVolta)}, antes da saída (${dataBR(diaSai)}).`,
        })
      }
    }

    // A movimentação anterior (mais antiga) que tenha km de volta.
    const anterior = movimentacoes.slice(i + 1).find((x) => x.hodometro_devolucao !== null)
    const voltaAnterior = anterior?.hodometro_devolucao ?? null
    if (sai !== null && voltaAnterior !== null && sai !== voltaAnterior) {
      const dif = Math.abs(sai - voltaAnterior)
      const quando = anterior?.data_devolucao ? ` em ${dataBR(anterior.data_devolucao)}` : ""
      anotar(m.id, sai < voltaAnterior
        ? {
            tipo: "saida_menor_volta_anterior",
            texto: `Saída com ${km(sai)}, ${km(dif)} a menos que a volta anterior (${km(voltaAnterior)}${quando}).`,
          }
        : {
            tipo: "saida_maior_volta_anterior",
            texto: `Saída com ${km(sai)}, ${km(dif)} a mais que a volta anterior (${km(voltaAnterior)}${quando}) — km rodado sem registro.`,
          })
    }
  })
  return mapa
}
