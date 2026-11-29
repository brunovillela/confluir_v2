/**
 * AUTORIZAÇÃO PRÉVIA DE HORA EXTRA (ondas da operação do ponto, Onda A —
 * 29/11/2026). Módulo puro (servidor e tela).
 *
 * O coordenador do departamento ou a gestão do Pessoal autoriza ANTES a hora
 * extra de uma pessoa num dia ou período, até um limite diário. A hora extra
 * coberta dispensa a justificativa do funcionário (Onda B) — salvo condições
 * inaceitáveis, que pedem justificativa mesmo autorizadas:
 *   - intervalo intrajornada abaixo do mínimo em jornada acima de 6 h (CLT art. 71);
 *   - descanso entre jornadas abaixo do mínimo (art. 66: 11 h);
 *   - hora extra acima do limite diário da entidade (art. 59: 2 h);
 *   - jornada acima do máximo do dia;
 *   - trabalho em domingo, folga ou feriado sem a autorização prever;
 *   - hora extra além do que foi autorizado.
 * Os limites são da entidade (pessoal_folha_config.ponto_*).
 */

export type PapelAutorizacao = "pessoal" | "coordenador"

export type AutorizacaoHE = {
  id: string
  loteId: string
  funcionarioId: string
  /** AAAA-MM-DD, inclusive. */
  inicio: string
  fim: string
  /** Minutos de hora extra por dia (null = o limite diário da entidade). */
  limiteDiarioMin: number | null
  dsrFeriado: boolean
  motivo: string
  autorizadoPor: string | null
  papel: PapelAutorizacao
  criadaEm: string
  canceladaEm: string | null
  motivoCancelamento: string | null
}

export type LimitesJornada = {
  heDiarioMin: number
  intervaloMin: number
  interjornadaMin: number
  jornadaMaxMin: number
  prazoJustificativaDias: number
}

export const LIMITES_PADRAO: LimitesJornada = {
  heDiarioMin: 120,
  intervaloMin: 60,
  interjornadaMin: 660,
  jornadaMaxMin: 600,
  prazoJustificativaDias: 3,
}

export type SituacaoAutorizacao = "futura" | "vigente" | "encerrada" | "cancelada"

export function situacaoAutorizacao(a: Pick<AutorizacaoHE, "inicio" | "fim" | "canceladaEm">, hoje: string): SituacaoAutorizacao {
  if (a.canceladaEm) return "cancelada"
  if (hoje < a.inicio) return "futura"
  if (hoje > a.fim) return "encerrada"
  return "vigente"
}

export const ROTULO_SITUACAO_AUTORIZACAO: Record<SituacaoAutorizacao, string> = {
  futura: "a partir de",
  vigente: "vigente",
  encerrada: "encerrada",
  cancelada: "cancelada",
}

/** Minutos → "2 h", "1 h 30", "45 min". */
export function textoMinutosHE(min: number): string {
  const h = Math.floor(min / 60)
  const m = min % 60
  if (!h) return `${m} min`
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`
}

const dataBR = (d: string) => d.split("-").reverse().join("/")
export const periodoAutorizacao = (a: Pick<AutorizacaoHE, "inicio" | "fim">) =>
  a.inicio === a.fim ? dataBR(a.inicio) : `${dataBR(a.inicio)} a ${dataBR(a.fim)}`

/**
 * A autorização que cobre o dia da pessoa (não cancelada). Havendo mais de
 * uma, vale a de maior limite (e a que vale em DSR/feriado, se alguma valer).
 */
export function autorizacaoNoDia(autorizacoes: AutorizacaoHE[], funcionarioId: string, data: string, limites: LimitesJornada): AutorizacaoHE | null {
  const cobrem = autorizacoes.filter((a) => a.funcionarioId === funcionarioId && !a.canceladaEm && a.inicio <= data && data <= a.fim)
  if (!cobrem.length) return null
  if (cobrem.length === 1) return cobrem[0]
  const limite = (a: AutorizacaoHE) => a.limiteDiarioMin ?? limites.heDiarioMin
  const melhor = [...cobrem].sort((a, b) => limite(b) - limite(a))[0]
  return { ...melhor, dsrFeriado: cobrem.some((a) => a.dsrFeriado), limiteDiarioMin: limite(melhor) }
}

export type DiaParaAvaliar = {
  data: string
  /** Minutos trabalhados no dia (pares de batidas). */
  trabalhadoMin: number
  /** Jornada prevista no dia (0 = folga, domingo, feriado). */
  previstoMin: number
  /** Intervalo entre o 1º e o 2º período (null = um período só). */
  intervaloMin: number | null
  /** Descanso desde o fim da jornada anterior (null = sem jornada no dia anterior). */
  descansoAntesMin: number | null
  domingoOuFeriado: boolean
}

export type ChaveInaceitavel = "intervalo" | "interjornada" | "he_acima_limite" | "jornada_maxima" | "dsr_feriado" | "alem_autorizado"

export type Inaceitavel = { chave: ChaveInaceitavel; texto: string }

export type AvaliacaoHE = {
  /** Hora extra do dia (trabalhado − previsto), em minutos. */
  heMin: number
  autorizacao: AutorizacaoHE | null
  /** Hora extra coberta por autorização prévia. */
  coberta: boolean
  inaceitaveis: Inaceitavel[]
  /** Pede justificativa do funcionário (Onda B). */
  exigeJustificativa: boolean
}

/** A hora extra do dia diante da autorização e dos limites da entidade. */
export function avaliarHoraExtra(dia: DiaParaAvaliar, autorizacao: AutorizacaoHE | null, limites: LimitesJornada): AvaliacaoHE {
  const heMin = Math.max(0, dia.trabalhadoMin - dia.previstoMin)
  const inaceitaveis: Inaceitavel[] = []
  if (dia.trabalhadoMin > 0) {
    if (dia.trabalhadoMin > 360 && (dia.intervaloMin ?? 0) < limites.intervaloMin) {
      inaceitaveis.push({
        chave: "intervalo",
        texto: `intervalo de ${textoMinutosHE(dia.intervaloMin ?? 0)} em jornada acima de 6 h (mínimo ${textoMinutosHE(limites.intervaloMin)})`,
      })
    }
    if (dia.descansoAntesMin !== null && dia.descansoAntesMin < limites.interjornadaMin) {
      inaceitaveis.push({
        chave: "interjornada",
        texto: `descanso de ${textoMinutosHE(dia.descansoAntesMin)} desde a jornada anterior (mínimo ${textoMinutosHE(limites.interjornadaMin)})`,
      })
    }
    if (dia.trabalhadoMin > limites.jornadaMaxMin) {
      inaceitaveis.push({ chave: "jornada_maxima", texto: `jornada de ${textoMinutosHE(dia.trabalhadoMin)} (máximo ${textoMinutosHE(limites.jornadaMaxMin)})` })
    }
  }
  if (heMin > limites.heDiarioMin) {
    inaceitaveis.push({ chave: "he_acima_limite", texto: `${textoMinutosHE(heMin)} de hora extra (limite diário ${textoMinutosHE(limites.heDiarioMin)})` })
  }
  if (autorizacao && heMin > 0) {
    if (dia.domingoOuFeriado && !autorizacao.dsrFeriado) {
      inaceitaveis.push({ chave: "dsr_feriado", texto: "trabalho em domingo ou feriado, que a autorização não prevê" })
    }
    const autorizado = autorizacao.limiteDiarioMin ?? limites.heDiarioMin
    if (heMin > autorizado && heMin <= limites.heDiarioMin) {
      inaceitaveis.push({ chave: "alem_autorizado", texto: `${textoMinutosHE(heMin)} de hora extra, além das ${textoMinutosHE(autorizado)} autorizadas` })
    }
  }
  const coberta = Boolean(autorizacao) && heMin > 0
  return {
    heMin,
    autorizacao: heMin > 0 ? autorizacao : null,
    coberta,
    inaceitaveis,
    exigeJustificativa: inaceitaveis.length > 0 || (heMin > 0 && !coberta),
  }
}

export type DadosAutorizacao = {
  funcionarios: string[]
  inicio: string
  fim: string
  limiteDiarioMin: number | null
  dsrFeriado: boolean
  motivo: string
}

/** Confere o pedido de autorização. Devolve a mensagem do primeiro problema. */
export function validarAutorizacao(d: DadosAutorizacao, limites: LimitesJornada, hoje: string): { erro: string; campo: string } | null {
  if (!d.funcionarios.length) return { erro: "Escolha ao menos uma pessoa.", campo: "funcionario" }
  const data = /^\d{4}-\d{2}-\d{2}$/
  if (!data.test(d.inicio)) return { erro: "Informe o primeiro dia.", campo: "inicio" }
  if (!data.test(d.fim)) return { erro: "Informe o último dia.", campo: "fim" }
  if (d.fim < d.inicio) return { erro: "O último dia é antes do primeiro.", campo: "fim" }
  const dias = (Date.parse(d.fim) - Date.parse(d.inicio)) / 86_400_000
  if (dias > 366) return { erro: "O período vai até um ano; para mais, faça outra autorização.", campo: "fim" }
  const antes = (Date.parse(hoje) - Date.parse(d.inicio)) / 86_400_000
  if (antes > 60) return { erro: "Autorização prévia começa no máximo 60 dias atrás; hora extra mais antiga se justifica na ocorrência.", campo: "inicio" }
  if (d.limiteDiarioMin !== null) {
    if (!Number.isFinite(d.limiteDiarioMin) || d.limiteDiarioMin < 1) return { erro: "Limite diário inválido.", campo: "limite" }
    if (d.limiteDiarioMin > limites.heDiarioMin) {
      return { erro: `O limite diário da entidade é ${textoMinutosHE(limites.heDiarioMin)} de hora extra; não dá para autorizar mais.`, campo: "limite" }
    }
  }
  if (!d.motivo.trim()) return { erro: "Diga por que a hora extra é necessária.", campo: "motivo" }
  return null
}

/** "HH:MM" ou minutos → minutos (null se vazio, NaN se inválido). */
export function lerLimiteMinutos(v: string): number | null {
  const t = v.trim()
  if (!t) return null
  const hm = t.match(/^(\d{1,2})[:h](\d{2})$/)
  if (hm) return Number(hm[1]) * 60 + Number(hm[2])
  if (/^\d+([.,]\d+)?$/.test(t)) return Math.round(Number(t.replace(",", ".")) * 60)
  return Number.NaN
}
