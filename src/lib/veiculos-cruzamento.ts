/**
 * Cruzamento do uso dos veículos com os abastecimentos (pedido da gestão,
 * 01/12/2026). O relatório do posto nem sempre traz o carro certo, então o
 * vínculo é feito pelo CONDUTOR e pelo HORÁRIO: um abastecimento do condutor
 * dentro do período em que ele estava com um carro (da saída à volta) é
 * daquele uso, seja qual for o veículo lançado no abastecimento. Funções
 * puras, testadas à parte.
 */

export type MovimentacaoPeriodo = {
  id: string
  veiculo_id: string | null
  condutor_id: string | null
  data_retirada: string | null
  retirada_em: string | null
  data_devolucao: string | null
  devolucao_em: string | null
}

export type AbastecimentoHorario = {
  id: string
  usuario_id: string | null
  data_hora: string | null
}

const inicioDoDia = (dia: string) => Date.parse(`${dia.slice(0, 10)}T00:00:00-03:00`)
const fimDoDia = (dia: string) => Date.parse(`${dia.slice(0, 10)}T23:59:59.999-03:00`)

/**
 * Período em que o carro esteve com o condutor, em milissegundos. Sem hora
 * registrada, vale o dia inteiro (00h da saída, 23h59 da volta). Em aberto:
 * até agora, se é a última movimentação do carro; senão (saída antiga que
 * nunca foi fechada, comum no legado) só o dia da saída — senão ela "pegaria"
 * todos os abastecimentos dali em diante.
 */
export function periodoDoUso(
  m: MovimentacaoPeriodo,
  opcoes: { ultimaDoVeiculo: boolean; agora: number }
): { ini: number; fim: number } | null {
  const ini = m.retirada_em
    ? Date.parse(m.retirada_em)
    : m.data_retirada
      ? inicioDoDia(m.data_retirada)
      : NaN
  if (!Number.isFinite(ini)) return null
  let fim: number
  if (m.devolucao_em) fim = Date.parse(m.devolucao_em)
  else if (m.data_devolucao) fim = fimDoDia(m.data_devolucao)
  else fim = opcoes.ultimaDoVeiculo ? opcoes.agora : fimDoDia(m.data_retirada ?? new Date(ini).toISOString())
  // Volta antes da saída (anomalia): não há período confiável para cruzar.
  if (!Number.isFinite(fim) || fim < ini) return null
  return { ini, fim }
}

/**
 * Abastecimentos de cada movimentação e movimentações de cada abastecimento:
 * mesmo condutor e o horário do abastecimento dentro do período do uso.
 * `ultimas` = ids das movimentações que são a última do seu veículo.
 */
export function cruzarUsoEAbastecimentos<M extends MovimentacaoPeriodo, A extends AbastecimentoHorario>(
  movimentacoes: M[],
  abastecimentos: A[],
  opcoes: { ultimas: Set<string>; agora: number }
): { porMovimentacao: Map<string, A[]>; porAbastecimento: Map<string, M[]> } {
  const porMovimentacao = new Map<string, A[]>()
  const porAbastecimento = new Map<string, M[]>()

  const doCondutor = new Map<string, { a: A; t: number }[]>()
  for (const a of abastecimentos) {
    const t = a.data_hora ? Date.parse(a.data_hora) : NaN
    if (!a.usuario_id || !Number.isFinite(t)) continue
    if (!doCondutor.has(a.usuario_id)) doCondutor.set(a.usuario_id, [])
    doCondutor.get(a.usuario_id)!.push({ a, t })
  }

  for (const m of movimentacoes) {
    if (!m.condutor_id) continue
    const candidatos = doCondutor.get(m.condutor_id)
    if (!candidatos) continue
    const p = periodoDoUso(m, { ultimaDoVeiculo: opcoes.ultimas.has(m.id), agora: opcoes.agora })
    if (!p) continue
    for (const { a, t } of candidatos) {
      if (t < p.ini || t > p.fim) continue
      if (!porMovimentacao.has(m.id)) porMovimentacao.set(m.id, [])
      porMovimentacao.get(m.id)!.push(a)
      if (!porAbastecimento.has(a.id)) porAbastecimento.set(a.id, [])
      porAbastecimento.get(a.id)!.push(m)
    }
  }
  for (const lista of porMovimentacao.values()) {
    lista.sort((x, y) => String(x.data_hora).localeCompare(String(y.data_hora)))
  }
  return { porMovimentacao, porAbastecimento }
}

/**
 * O km do abastecimento cabe no trajeto (entre o km da saída e o da volta)?
 * `null` quando falta algum dos três.
 */
export function kmNoTrajeto(
  km: number | null,
  saida: number | null,
  volta: number | null
): boolean | null {
  if (km === null || saida === null) return null
  if (volta === null) return km >= saida
  return km >= saida && km <= volta
}

/** Instante atual — o fim de um uso ainda em aberto (fora do corpo do componente). */
export const instanteAtual = (): number => Date.now()
