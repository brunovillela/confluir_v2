/**
 * Painel político do Jurídico: as contas, sem banco nem tela. Tudo aqui é
 * soma e contagem; nenhum nome de trabalhador entra.
 */

import { diferencaVerba } from "@/lib/juridico-homologacao"

export type Rescisao = {
  id: string
  /** Data da demissão ou, sem ela, a da homologação. */
  data: string
  semDemissao: boolean
  empregadorId: string | null
  motivo: string | null
  filiado: boolean
  resultado: string | null
  /** Pagamento ou documentos depois do prazo; nulo = nenhuma das datas informada. */
  foraDoPrazo: boolean | null
}
export type VerbaPainel = { homologacaoId: string; valor_termo: number | null; valor_devido: number | null }
export type IrregularidadePainel = { homologacaoId: string; tipo: string; situacao: string; valorRecuperado: number | null }
export type ProcessoPainel = {
  empregadorId: string | null
  coletivo: boolean
  finalizado: boolean
  alcancados: number
  valorObtido: number | null
  dataResultado: string | null
}
export type EncaminhamentoPainel = { empregadorId: string | null; area: string | null; data: string }
export type SaidaPainel = { empregadorId: string | null; data: string }

export type DadosPainel = {
  rescisoes: Rescisao[]
  verbas: VerbaPainel[]
  irregularidades: IrregularidadePainel[]
  processos: ProcessoPainel[]
  encaminhamentos: EncaminhamentoPainel[]
  saidas: SaidaPainel[]
}

export const SEM_JUSTA_CAUSA = "Despedida sem justa causa"
export const A_PEDIDO = "A pedido do empregado"

// ── Meses ("AAAA-MM") ────────────────────────────────────────────────────────

const MES = /^\d{4}-(0[1-9]|1[0-2])$/
export const MESES_PADRAO = 12
export const MESES_MAXIMO = 36

export function somarMeses(mes: string, n: number): string {
  const [a, m] = mes.split("-").map(Number)
  const t = a * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`
}

export function mesesEntre(de: string, ate: string): string[] {
  const r: string[] = []
  for (let m = de; m <= ate; m = somarMeses(m, 1)) r.push(m)
  return r
}

export type Periodo = { de: string; ate: string }

/** Período pedido na tela: até o mês atual, no máximo 36 meses; sem pedido, os últimos 12. */
export function lerPeriodo(p: { de?: string; ate?: string }, hoje: string): Periodo {
  const atual = hoje.slice(0, 7)
  let ate = MES.test(p.ate ?? "") ? (p.ate as string) : atual
  if (ate > atual) ate = atual
  let de = MES.test(p.de ?? "") ? (p.de as string) : somarMeses(ate, 1 - MESES_PADRAO)
  if (de > ate) de = somarMeses(ate, 1 - MESES_PADRAO)
  const limite = somarMeses(ate, 1 - MESES_MAXIMO)
  return { de: de < limite ? limite : de, ate }
}

// ── Alerta de aumento ────────────────────────────────────────────────────────

export const ALERTA_MINIMO = 5
export const ALERTA_FATOR = 1.5
/** Meses da base (de 12) em que a entidade precisa ter registrado algo. */
export const ALERTA_MESES_COM_REGISTRO = 6

/** Último mês já encerrado dentro do período: mês pela metade não entra na conta. */
export function mesFinalDoAlerta(ate: string, hoje: string): string {
  const atual = hoje.slice(0, 7)
  return ate >= atual ? somarMeses(atual, -1) : ate
}

export type Alerta = { empregadorId: string; recentes: number; media: number; de: string; ate: string }

/**
 * Empregadores com aumento: os 3 últimos meses encerrados contra a média de 3
 * meses dos 12 anteriores. Exige ao menos 5 rescisões e 1,5 vez a média. Se a
 * entidade mal registrou homologações na base, a comparação não vale.
 */
export function alertasDeAumento(rescisoes: Rescisao[], ate: string, hoje: string): Alerta[] {
  const fim = mesFinalDoAlerta(ate, hoje)
  const de = somarMeses(fim, -2)
  const base = { de: somarMeses(de, -12), ate: somarMeses(de, -1) }
  const mesesComRegistro = new Set<string>()
  const conta = new Map<string, { recentes: number; base: number }>()
  for (const r of rescisoes) {
    const m = r.data.slice(0, 7)
    const recente = m >= de && m <= fim
    const daBase = m >= base.de && m <= base.ate
    if (daBase) mesesComRegistro.add(m)
    if (!r.empregadorId || (!recente && !daBase)) continue
    const c = conta.get(r.empregadorId) ?? { recentes: 0, base: 0 }
    if (recente) c.recentes++
    else c.base++
    conta.set(r.empregadorId, c)
  }
  if (mesesComRegistro.size < ALERTA_MESES_COM_REGISTRO) return []
  return [...conta]
    .map(([empregadorId, c]) => ({ empregadorId, recentes: c.recentes, media: c.base / 4, de, ate: fim }))
    .filter((a) => a.recentes >= ALERTA_MINIMO && a.recentes >= a.media * ALERTA_FATOR)
    .sort((a, b) => b.recentes - b.media - (a.recentes - a.media))
}

// ── Resumo ───────────────────────────────────────────────────────────────────

export type Resumo = {
  rescisoes: number
  semDemissao: number
  semJustaCausa: number
  aPedido: number
  filiados: number
  comRessalvas: number
  recusadas: number
  /** Homologações com alguma data de pagamento ou entrega informada. */
  comPrazo: number
  foraDoPrazo: number
  /** Homologações com ao menos uma irregularidade. */
  comIrregularidade: number
  irregularidades: number
  irregularidadesAbertas: number
  faltouPagar: number
  recuperado: number
  saidas: number
  encaminhamentos: number
  processos: number
  processosAbertos: number
  coletivos: number
  /** Trabalhadores alcançados pelos processos coletivos. */
  alcancados: number
  /** Valor obtido com data do resultado dentro do período. */
  valorObtido: number
  /** Processos com valor obtido e sem data do resultado: ficam fora da soma. */
  valorSemData: number
}

const vazio = (): Resumo => ({
  rescisoes: 0, semDemissao: 0, semJustaCausa: 0, aPedido: 0, filiados: 0, comRessalvas: 0, recusadas: 0,
  comPrazo: 0, foraDoPrazo: 0, comIrregularidade: 0, irregularidades: 0, irregularidadesAbertas: 0,
  faltouPagar: 0, recuperado: 0, saidas: 0, encaminhamentos: 0, processos: 0, processosAbertos: 0,
  coletivos: 0, alcancados: 0, valorObtido: 0, valorSemData: 0,
})

export type Contagem = { chave: string; total: number }
export type Mes = { mes: string; semJustaCausa: number; aPedido: number; outros: number; saidas: number }
export type LinhaEmpregador = { empregadorId: string | null; resumo: Resumo }
export type Painel = {
  periodo: Periodo
  total: Resumo
  meses: Mes[]
  porIrregularidade: Contagem[]
  porArea: Contagem[]
  porEmpregador: LinhaEmpregador[]
}

const centavos = (v: number) => Math.round(v * 100) / 100
const agrupar = (chaves: string[]): Contagem[] => {
  const m = new Map<string, number>()
  for (const c of chaves) m.set(c, (m.get(c) ?? 0) + 1)
  return [...m].map(([chave, total]) => ({ chave, total })).sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave, "pt-BR"))
}

/**
 * Monta o painel do período. Irregularidades e verbas seguem a data da
 * rescisão a que pertencem; processos entram todos (são a situação de hoje),
 * e só o valor obtido segue o período.
 */
export function montarPainel(dados: DadosPainel, periodo: Periodo, empregadorId: string | null = null): Painel {
  const noPeriodo = (d: string) => d.slice(0, 7) >= periodo.de && d.slice(0, 7) <= periodo.ate
  const doEmpregador = (e: string | null) => empregadorId === null || e === empregadorId
  const total = vazio()
  const linhas = new Map<string | null, Resumo>()
  const linha = (e: string | null) => {
    const r = linhas.get(e) ?? vazio()
    linhas.set(e, r)
    return r
  }
  const somar = (e: string | null, f: (r: Resumo) => void) => {
    f(total)
    f(linha(e))
  }
  const meses = new Map<string, Mes>(
    mesesEntre(periodo.de, periodo.ate).map((mes) => [mes, { mes, semJustaCausa: 0, aPedido: 0, outros: 0, saidas: 0 }])
  )

  const empregadorDa = new Map<string, string | null>()
  for (const r of dados.rescisoes) {
    if (!noPeriodo(r.data) || !doEmpregador(r.empregadorId)) continue
    empregadorDa.set(r.id, r.empregadorId)
    const m = meses.get(r.data.slice(0, 7))!
    if (r.motivo === SEM_JUSTA_CAUSA) m.semJustaCausa++
    else if (r.motivo === A_PEDIDO) m.aPedido++
    else m.outros++
    somar(r.empregadorId, (x) => {
      x.rescisoes++
      if (r.semDemissao) x.semDemissao++
      if (r.motivo === SEM_JUSTA_CAUSA) x.semJustaCausa++
      if (r.motivo === A_PEDIDO) x.aPedido++
      if (r.filiado) x.filiados++
      if (r.resultado === "com_ressalvas") x.comRessalvas++
      if (r.resultado === "recusada") x.recusadas++
      if (r.foraDoPrazo !== null) x.comPrazo++
      if (r.foraDoPrazo) x.foraDoPrazo++
    })
  }

  for (const v of dados.verbas) {
    if (!empregadorDa.has(v.homologacaoId)) continue
    const falta = diferencaVerba(v) ?? 0
    somar(empregadorDa.get(v.homologacaoId)!, (x) => (x.faltouPagar = centavos(x.faltouPagar + falta)))
  }

  const tipos: string[] = []
  const comIrregularidade = new Set<string>()
  for (const i of dados.irregularidades) {
    if (!empregadorDa.has(i.homologacaoId)) continue
    tipos.push(i.tipo)
    const primeira = !comIrregularidade.has(i.homologacaoId)
    comIrregularidade.add(i.homologacaoId)
    somar(empregadorDa.get(i.homologacaoId)!, (x) => {
      x.irregularidades++
      if (primeira) x.comIrregularidade++
      if (i.situacao === "aberta") x.irregularidadesAbertas++
      x.recuperado = centavos(x.recuperado + (i.valorRecuperado ?? 0))
    })
  }

  for (const s of dados.saidas) {
    if (!noPeriodo(s.data) || !doEmpregador(s.empregadorId)) continue
    meses.get(s.data.slice(0, 7))!.saidas++
    somar(s.empregadorId, (x) => x.saidas++)
  }

  const areas: string[] = []
  for (const e of dados.encaminhamentos) {
    if (!noPeriodo(e.data) || !doEmpregador(e.empregadorId)) continue
    areas.push(e.area ?? "")
    somar(e.empregadorId, (x) => x.encaminhamentos++)
  }

  for (const p of dados.processos) {
    if (!doEmpregador(p.empregadorId)) continue
    somar(p.empregadorId, (x) => {
      x.processos++
      if (!p.finalizado) x.processosAbertos++
      if (p.coletivo) {
        x.coletivos++
        x.alcancados += p.alcancados
      }
      if (p.valorObtido && !p.dataResultado) x.valorSemData++
      if (p.valorObtido && p.dataResultado && noPeriodo(p.dataResultado)) x.valorObtido = centavos(x.valorObtido + p.valorObtido)
    })
  }

  return {
    periodo,
    total,
    meses: [...meses.values()],
    porIrregularidade: agrupar(tipos),
    porArea: agrupar(areas),
    porEmpregador: [...linhas]
      .map(([id, resumo]) => ({ empregadorId: id, resumo }))
      .sort((a, b) => b.resumo.rescisoes - a.resumo.rescisoes || b.resumo.saidas - a.resumo.saidas || b.resumo.processos - a.resumo.processos),
  }
}

/** Não há nada a mostrar neste recorte. */
export const painelVazio = (r: Resumo): boolean => r.rescisoes + r.saidas + r.encaminhamentos + r.processos === 0
