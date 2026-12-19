/**
 * PEDIDO DE COMPENSAÇÃO DO BANCO DE HORAS (19/12/2026). Puro.
 *
 * O funcionário avisa que vai deixar de vir (o dia inteiro ou um intervalo)
 * para abater o saldo positivo do banco; o coordenador do departamento ou a
 * gestão do Pessoal autoriza. Pode ser lançado antes ou depois — o lançado
 * depois do início da compensação leva o alerta "informado depois".
 *
 * O banco de horas é controlado fora (os saldos chegam quando o Pessoal
 * importa os espelhos): o saldo aqui é só referência — avisa, nunca bloqueia.
 * A compensação DESCONTA do banco: nunca vira abono.
 */

export type SituacaoCompensacao = "aguardando" | "autorizada" | "recusada" | "cancelada"

export const ROTULO_SITUACAO_COMPENSACAO: Record<SituacaoCompensacao, string> = {
  aguardando: "Aguardando autorização",
  autorizada: "Autorizada",
  recusada: "Recusada",
  cancelada: "Cancelada",
}

/**
 * O rótulo da situação: a cancelada que tinha sido autorizada (tem decisão) foi
 * DESFEITA pela gestão do Pessoal (19/12/2026); a sem decisão, o funcionário cancelou.
 */
export function rotuloSituacaoCompensacao(c: { situacao: SituacaoCompensacao; decididoEm: string | null }): string {
  return c.situacao === "cancelada" && c.decididoEm ? "Desfeita pelo Pessoal" : ROTULO_SITUACAO_COMPENSACAO[c.situacao]
}

/** O último saldo do banco conhecido (horas, como nos espelhos importados). */
export type SaldoReferencia = { remessa: string | null; saldo70: number; saldo100: number }

export type PedidoCompensacao = {
  data: string
  diaInteiro: boolean
  horaInicio: string | null
  horaFim: string | null
}

const RE_DATA = /^\d{4}-\d{2}-\d{2}$/
const RE_HORA = /^([01]\d|2[0-3]):[0-5]\d$/

const minutos = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5))

/** Confere o pedido; devolve o erro e o campo, ou nada. */
export function validarPedidoCompensacao(p: PedidoCompensacao, hoje: string): { erro: string; campo: string } | null {
  if (!RE_DATA.test(p.data) || Number.isNaN(Date.parse(`${p.data}T12:00:00Z`))) return { erro: "Informe o dia da compensação.", campo: "data" }
  // Um ano para trás ou para a frente: além disso é quase sempre data digitada errada.
  const dist = Math.abs(Date.parse(`${p.data}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000
  if (dist > 366) return { erro: "O dia da compensação está a mais de um ano de hoje. Confira a data.", campo: "data" }
  if (p.diaInteiro) return null
  if (!p.horaInicio || !RE_HORA.test(p.horaInicio)) return { erro: "Informe a partir de que horas você compensa.", campo: "hora_inicio" }
  if (!p.horaFim || !RE_HORA.test(p.horaFim)) return { erro: "Informe até que horas você compensa.", campo: "hora_fim" }
  if (minutos(p.horaFim) <= minutos(p.horaInicio)) return { erro: "O fim precisa ser depois do início.", campo: "hora_fim" }
  return null
}

/**
 * O pedido chegou depois do início da compensação? Dia passado, sempre; o
 * próprio dia, quando é de parte do dia e o horário já começou, ou quando é
 * do dia inteiro (o expediente já começou ou nem houve — o aviso não foi prévio).
 * `agora` = "AAAA-MM-DD HH:MM" em São Paulo.
 */
export function informadaDepois(p: PedidoCompensacao, agora: string): boolean {
  const [hoje, hora] = agora.split(" ")
  if (p.data < hoje) return true
  if (p.data > hoje) return false
  if (p.diaInteiro || !p.horaInicio) return true
  return minutos(hora ?? "00:00") >= minutos(p.horaInicio)
}

/** "dia inteiro" ou "das 15:00 às 18:00". */
export function textoPeriodoCompensacao(p: Pick<PedidoCompensacao, "diaInteiro" | "horaInicio" | "horaFim">): string {
  if (p.diaInteiro || !p.horaInicio || !p.horaFim) return "dia inteiro"
  return `das ${p.horaInicio.slice(0, 5)} às ${p.horaFim.slice(0, 5)}`
}

/** Duração do intervalo, em minutos (0 para o dia inteiro: depende da jornada). */
export function minutosDoIntervalo(p: Pick<PedidoCompensacao, "diaInteiro" | "horaInicio" | "horaFim">): number {
  if (p.diaInteiro || !p.horaInicio || !p.horaFim) return 0
  return Math.max(0, minutos(p.horaFim.slice(0, 5)) - minutos(p.horaInicio.slice(0, 5)))
}

/**
 * A advertência do saldo: sem saldo positivo na última atualização, o banco
 * pode ficar negativo. Null = há saldo positivo (ou nada a dizer).
 */
export function avisoSaldoCompensacao(saldo: SaldoReferencia | null, deQuem: "seu" | "da pessoa" = "seu"): string | null {
  const banco = deQuem === "seu" ? "do seu banco de horas" : "do banco de horas desta pessoa"
  if (!saldo) return `O sistema ainda não tem o saldo ${banco}. Se não houver saldo positivo, o banco fica negativo.`
  const total = saldo.saldo70 + saldo.saldo100
  if (total > 0) return null
  const quando = saldo.remessa ? ` (${saldo.remessa})` : ""
  return `Na última atualização do banco de horas${quando}, não havia saldo positivo. Se continuar assim no dia, o banco fica negativo.`
}

/** Folga entre o intervalo autorizado e a jornada a menos do dia (o relógio não bate no minuto). */
export const FOLGA_COMPENSACAO_MIN = 15

/**
 * Ocorrências do ponto que uma compensação AUTORIZADA cobre no dia. O dia
 * inteiro cobre a falta e a jornada a menos. Parte do dia cobre só a jornada a
 * menos até o intervalo autorizado (com a folga): faltar o dia todo, ou faltar
 * bem mais que o combinado, continua pedindo justificativa. O resto (marcação
 * ímpar, hora extra, intervalo) sempre pede.
 */
export function semOcorrenciasCompensadas<T extends { chave: string; min?: number }>(
  itens: T[],
  compensacao: Pick<PedidoCompensacao, "diaInteiro" | "horaInicio" | "horaFim"> | null
): T[] {
  if (!compensacao) return itens
  if (compensacao.diaInteiro) return itens.filter((i) => i.chave !== "jornada_menor" && i.chave !== "falta")
  const limite = minutosDoIntervalo(compensacao) + FOLGA_COMPENSACAO_MIN
  return itens.filter((i) => !(i.chave === "jornada_menor" && typeof i.min === "number" && i.min <= limite))
}
