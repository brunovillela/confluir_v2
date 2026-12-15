import "server-only"

import { botaoEmail } from "@/lib/email-layout"
import { gozoRecusado } from "@/lib/ferias-painel"
import { avisarQuemPodeOuCoordena, depoisDaResposta, querEmail } from "@/lib/db/avisos"
import { botoesPendencia } from "@/lib/telegram-pendencias-fluxo"
import { cancelarAvisoFerias, sincronizarAvisoDoGozo } from "@/lib/db/ferias-aviso"
import { hojeSP, lerEmLotes, nomesDosUsuarios } from "@/lib/db/comum"
import { abonoSoDesteGozo, podeCancelarSemGestao } from "@/lib/ferias-painel"
import { tenantAtual } from "@/lib/tenant"

import { referenciaDaData } from "@/lib/db/carreira"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { enviarEmail } from "@/lib/email"
import { SITE_URL } from "@/lib/env"
import { formatarData } from "@/lib/formato"
import { datasDoPeriodoFerias, somarAnosISO, somarDiasISO, ultimoDiaDoPeriodo } from "@/lib/periodo-dias"
import { createAdminClient } from "@/lib/supabase/admin"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { feriadosNacionais } from "@/lib/feriados"
import { mensagemErro } from "@/lib/erro-amigavel"

export { feriadosNacionais }

/**
 * Férias — períodos aquisitivos/concessivos (`pessoal_ferias`, 63 migrados)
 * e gozos (`pessoal_ferias_gozo`, 48). Desde 01/10/2026 o dia de início
 * CONTA como dia de férias: `termino` é o ÚLTIMO dia de descanso e
 * `dias` = termino − inicio + 1 (retorno = termino + 1). Ver
 * lib/periodo-dias.ts e supabase/periodos-dia-inicial-conta.sql, que
 * normalizou o legado que gravava a data de retorno. `dias_disponiveis` é o
 * DIREITO do período (30 por padrão; menos quando há faltas injustificadas).
 *
 * Gozos migrados vieram com `ferias_periodo_id` NULO — o vínculo legado é
 * derivado por funcionário + início dentro do concessivo; gozos novos gravam
 * a FK.
 *
 * Regras CLT (art. 134) aplicadas na criação/edição de gozo:
 * - dentro do período concessivo;
 * - até 3 partes, uma ≥14 dias e as demais ≥5 (divisão exige concordância
 *   registrada do funcionário);
 * - início não pode cair nos 2 dias que antecedem feriado ou o DSR
 *   (sexta/sábado, DSR = domingo; feriados nacionais fixos + móveis);
 * - abono pecuniário vende 1/3: o descanso disponível cai para
 *   dias_disponiveis − floor(dias_disponiveis / 3).
 */

// ── Datas ──────────────────────────────────────────────────────────────────

function paraUTC(iso: string): Date {
  return new Date(`${iso}T00:00:00Z`)
}

function paraISO(d: Date): string {
  return d.toISOString().slice(0, 10)
}

export function somarDias(iso: string, dias: number): string {
  const d = paraUTC(iso)
  d.setUTCDate(d.getUTCDate() + dias)
  return paraISO(d)
}

/**
 * CLT art. 134 §3º: férias não podem começar nos 2 dias que antecedem
 * feriado ou DSR. DSR = domingo → sexta e sábado vetados; feriado → os 2
 * dias anteriores vetados. Retorna a descrição do impedimento ou null.
 */
export function impedimentoInicioGozo(inicioISO: string, feriadosLocais: Map<string, string> = new Map()): string | null {
  const d = paraUTC(inicioISO)
  const diaSemana = d.getUTCDay() // 0=domingo … 6=sábado
  if (diaSemana === 5 || diaSemana === 6) {
    return "as férias não podem iniciar na sexta ou no sábado (2 dias antes do descanso semanal de domingo)"
  }
  const ano = d.getUTCFullYear()
  const feriados = new Set([
    ...feriadosNacionais(ano),
    ...feriadosNacionais(ano + 1),
  ])
  for (const desloc of [1, 2]) {
    const alvo = somarDias(inicioISO, desloc)
    if (feriados.has(alvo)) {
      return `as férias não podem iniciar nos 2 dias que antecedem um feriado (${formatarData(alvo)})`
    }
    const local = feriadosLocais.get(alvo)
    if (local && local !== "Feriado nacional") {
      return `as férias não podem iniciar nos 2 dias que antecedem um feriado (${formatarData(alvo)}, ${local})`
    }
  }
  return null
}

// ── Tipos e leitura ────────────────────────────────────────────────────────

export type GozoFerias = {
  id: string
  funcionario_id: string | null
  ferias_periodo_id: string | null
  inicio: string | null
  /** ÚLTIMO dia de férias (inclusivo); o retorno é o dia seguinte. */
  termino: string | null
  dias: number | null
  autorizado: boolean | null
  data_autorizacao: string | null
  autorizador_id: string | null
  autorizadorNome: string | null
  autorizador_observacoes: string | null
  /** O funcionário pediu vender 1/3 (abono); aplicado ao período na autorização. */
  abono_solicitado: boolean | null
  /** Dias fora do período concessivo, pagos em dobro (30/11/2026). */
  dias_em_dobro?: number | null
  aviso_ferias_url: string | null
  created_at: string | null
  /** Cancelado (14/11/2026): fica no histórico, fora do saldo e das partes. */
  cancelado_em: string | null
  cancelado_por: string | null
  canceladoPorNome: string | null
}

export type PeriodoFerias = {
  id: string
  trabalhador_id: string | null
  funcionarioNome: string | null
  aquisitivo_inicio: string | null
  aquisitivo_termino: string | null
  concessivo_inicio: string | null
  concessivo_termino: string | null
  /** Direito do período (30 padrão; menos com faltas injustificadas). */
  dias_disponiveis: number | null
  abono_pecuniario: boolean | null
  finalizado: boolean | null
  created_at: string | null
  /** Gozos vigentes — os que contam no saldo e nas 3 partes. */
  gozos: GozoFerias[]
  /** Gozos cancelados, só para o histórico (mais recente primeiro). */
  cancelados: GozoFerias[]
}

/** Dias vendidos no abono (1/3 do direito) e saldo de descanso. */
export function resumoPeriodo(p: PeriodoFerias): {
  direito: number
  abono: number
  descanso: number
  /** Dias de gozos AUTORIZADOS (17/10: antes somava também os pedidos sem decisão e os não autorizados). */
  gozados: number
  /** Dias pedidos e ainda sem decisão — reservam o saldo para não serem pedidos de novo. */
  aguardando: number
  saldo: number
} {
  const direito = p.dias_disponiveis ?? 0
  const abono = p.abono_pecuniario === true ? Math.floor(direito / 3) : 0
  const descanso = direito - abono
  const soma = (lista: typeof p.gozos) => lista.reduce((s, g) => s + (g.dias ?? 0), 0)
  const gozados = soma(p.gozos.filter((g) => g.autorizado === true))
  const aguardando = soma(p.gozos.filter((g) => g.autorizado !== true && !gozoRecusado(g)))
  return { direito, abono, descanso, gozados, aguardando, saldo: descanso - gozados - aguardando }
}

type GozoBruto = Omit<GozoFerias, "autorizadorNome" | "canceladoPorNome">

const SELECT_GOZO =
  "id, funcionario_id, ferias_periodo_id, inicio, termino, dias, autorizado, data_autorizacao, autorizador_id, autorizador_observacoes, abono_solicitado, aviso_ferias_url, created_at, cancelado_em, cancelado_por, dias_em_dobro"

/** Liga gozo ao período: FK quando existe; senão funcionário + início no concessivo (legado). */
function gozoDoPeriodo(
  g: GozoBruto,
  p: { id: string; trabalhador_id: string | null; concessivo_inicio: string | null; concessivo_termino: string | null }
): boolean {
  if (g.ferias_periodo_id) return g.ferias_periodo_id === p.id
  if (!g.funcionario_id || g.funcionario_id !== p.trabalhador_id) return false
  if (!g.inicio || !p.concessivo_inicio || !p.concessivo_termino) return false
  return g.inicio >= p.concessivo_inicio && g.inicio <= p.concessivo_termino
}

/** Vigentes contam no saldo; cancelados ficam à parte, como histórico. */
function separarGozos(lista: GozoFerias[]): { gozos: GozoFerias[]; cancelados: GozoFerias[] } {
  return {
    gozos: lista.filter((g) => !g.cancelado_em),
    cancelados: lista
      .filter((g) => g.cancelado_em)
      .sort((a, b) => String(b.cancelado_em).localeCompare(String(a.cancelado_em))),
  }
}

export async function listarPeriodosFerias(): Promise<PeriodoFerias[]> {
  const admin = await createAdminClient()
  // PostgREST corta em 1.000 linhas — períodos e gozos leem em lotes (os
  // gozos vêm por início crescente: sem lotes, os recentes sumiam).
  const [periodos, brutosGozos] = await Promise.all([
    lerEmLotes<Omit<PeriodoFerias, "funcionarioNome" | "gozos" | "cancelados">>((de, ate) =>
      admin
        .from("pessoal_ferias")
        .select(
          "id, trabalhador_id, aquisitivo_inicio, aquisitivo_termino, concessivo_inicio, concessivo_termino, dias_disponiveis, abono_pecuniario, finalizado, created_at"
        )
        .order("aquisitivo_inicio", { ascending: false, nullsFirst: false })
        .order("id")
        .range(de, ate)
    ).catch((e: Error) => {
      throw new Error(`Falha ao listar férias: ${mensagemErro(e)}`)
    }),
    lerEmLotes<GozoBruto>((de, ate) =>
      admin
        .from("pessoal_ferias_gozo")
        .select(SELECT_GOZO)
        .order("inicio", { ascending: true, nullsFirst: false })
        .order("id")
        .range(de, ate)
    ).catch((e: Error) => {
      throw new Error(`Falha ao listar gozos: ${mensagemErro(e)}`)
    }),
  ])

  const nomes = await nomesDosUsuarios([
    ...new Set(
      [
        ...periodos.map((p) => p.trabalhador_id),
        ...brutosGozos.flatMap((g) => [g.autorizador_id, g.cancelado_por]),
      ].filter((v): v is string => Boolean(v))
    ),
  ])

  return periodos.map((p) => ({
    ...p,
    funcionarioNome: p.trabalhador_id
      ? (nomes.get(p.trabalhador_id) ?? null)
      : null,
    ...separarGozos(
      brutosGozos
        .filter((g) => gozoDoPeriodo(g, p))
        .map((g) => ({
          ...g,
          autorizadorNome: g.autorizador_id
            ? (nomes.get(g.autorizador_id) ?? null)
            : null,
          canceladoPorNome: g.cancelado_por ? (nomes.get(g.cancelado_por) ?? null) : null,
        }))
    ),
  }))
}

export async function buscarPeriodoFerias(
  id: string
): Promise<PeriodoFerias | null> {
  const periodos = await listarPeriodosFerias()
  return periodos.find((p) => p.id === id) ?? null
}

/** Períodos do próprio funcionário (autosserviço, somente leitura). */
export async function minhasFerias(usuarioId: string): Promise<PeriodoFerias[]> {
  const periodos = await listarPeriodosFerias()
  return periodos.filter((p) => p.trabalhador_id === usuarioId)
}

// ── Períodos (gravação) ────────────────────────────────────────────────────

export type DadosPeriodoFerias = {
  trabalhador_id: string
  aquisitivo_inicio: string
  aquisitivo_termino: string | null
  concessivo_inicio: string | null
  concessivo_termino: string | null
  dias_disponiveis: number
  abono_pecuniario: boolean
  finalizado: boolean
}

/** Deriva as datas em branco: aquisitivo de 1 ano; concessivo = ano seguinte. */
function completarPeriodo(dados: DadosPeriodoFerias) {
  // Em branco: a mesma regra da sugestão do formulário (datasDoPeriodoFerias),
  // encadeada a partir do que foi preenchido.
  const aquisitivo_termino =
    dados.aquisitivo_termino ?? datasDoPeriodoFerias(dados.aquisitivo_inicio).aquisitivoTermino
  const concessivo_inicio = dados.concessivo_inicio ?? somarDias(aquisitivo_termino, 1)
  const concessivo_termino =
    dados.concessivo_termino ?? somarDiasISO(somarAnosISO(concessivo_inicio, 1), -1)
  return {
    trabalhador_id: dados.trabalhador_id,
    aquisitivo_inicio: dados.aquisitivo_inicio,
    aquisitivo_termino,
    concessivo_inicio,
    concessivo_termino,
    dias_disponiveis: dados.dias_disponiveis,
    abono_pecuniario: dados.abono_pecuniario,
    finalizado: dados.finalizado,
  }
}

export async function criarPeriodoFerias(
  dados: DadosPeriodoFerias
): Promise<{ erro?: string; id?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_ferias")
    .insert({
      ...completarPeriodo(dados),
      emp_proprietaria_id: await tenantAtual(),
      empregador_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error || !data) {
    return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  }
  return { id: data.id }
}

export async function atualizarPeriodoFerias(
  id: string,
  dados: DadosPeriodoFerias
): Promise<{ erro?: string }> {
  // 30/11/2026: mudar os dias de direito ou o abono não pode deixar os gozos
  // já lançados maiores que o descanso (saldo negativo).
  const atual = await buscarPeriodoFerias(id)
  if (atual) {
    const novo = { ...atual, ...completarPeriodo(dados) } as PeriodoFerias
    const { descanso } = resumoPeriodo({ ...novo, gozos: [] })
    const lancados = atual.gozos.filter((g) => !gozoRecusado(g)).reduce((s, g) => s + (g.dias ?? 0), 0)
    if (lancados > descanso) {
      return { erro: `Os gozos lançados somam ${lancados} dias e o descanso ficaria em ${descanso}${novo.abono_pecuniario ? " (com o abono)" : ""}: ajuste os gozos antes.` }
    }
  }
  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_ferias")
    .update(
      { ...completarPeriodo(dados), updated_at: new Date().toISOString() },
      { count: "exact" }
    )
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Período não encontrado." }
  return {}
}

export async function excluirPeriodoFerias(
  id: string
): Promise<{ erro?: string }> {
  const periodo = await buscarPeriodoFerias(id)
  if (!periodo) return { erro: "Período não encontrado." }
  if (periodo.gozos.length > 0) {
    return {
      erro: `O período tem ${periodo.gozos.length} gozo${periodo.gozos.length === 1 ? "" : "s"} — exclua os gozos antes.`,
    }
  }
  const admin = await createAdminClient()
  // O histórico de cancelados vai junto com o período.
  if (periodo.cancelados.length > 0) {
    const { error: erroCanc } = await admin
      .from("pessoal_ferias_gozo")
      .delete()
      .in("id", periodo.cancelados.map((g) => g.id))
    if (erroCanc) return { erro: `Não foi possível excluir os gozos cancelados: ${mensagemErro(erroCanc)}` }
  }
  const { error } = await admin.from("pessoal_ferias").delete().eq("id", id)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return {}
}

// ── Gozos (gravação com regras CLT) ────────────────────────────────────────

export type DadosGozo = {
  inicio: string
  dias: number
  /** Divisão em 2+ partes exige concordância registrada do funcionário. */
  divisaoAcordada: boolean
  autorizador_observacoes: string | null
  /** Caminho do aviso no bucket 'pessoal'; null mantém o atual. */
  aviso: string | null
  /**
   * 30/11/2026: a gestão lança férias depois do fim do período concessivo
   * (vencidas) — os dias fora do prazo ficam marcados em dobro.
   */
  foraDoPrazo?: boolean
}

/** Dias do gozo depois do fim do período concessivo (pagos em dobro, CLT art. 137). */
export function diasForaDoConcessivo(inicio: string, dias: number, concessivoTermino: string | null): number {
  if (!concessivoTermino || dias < 1) return 0
  const fim = ultimoDiaDoPeriodo(inicio, dias)
  if (fim <= concessivoTermino) return 0
  const desde = inicio > concessivoTermino ? inicio : somarDias(concessivoTermino, 1)
  return Math.round((Date.parse(`${fim}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 86_400_000) + 1
}

/** Feriados locais (estaduais e municipais da sede) nos 2 dias depois do início. */
async function feriadosLocaisAposInicio(funcionarioId: string | null, inicio: string): Promise<Map<string, string>> {
  if (!funcionarioId || !/^\d{4}-\d{2}-\d{2}$/.test(inicio)) return new Map()
  const m = await feriadosPorPessoa([funcionarioId], somarDias(inicio, 1), somarDias(inicio, 2)).catch(() => null)
  return m?.get(funcionarioId) ?? new Map()
}

/** Valida o CONJUNTO de gozos do período com o novo/editado incluído. */
function validarGozos(
  periodo: PeriodoFerias,
  outros: GozoFerias[],
  novo: { inicio: string; dias: number; divisaoAcordada: boolean; foraDoPrazo?: boolean },
  feriadosLocais: Map<string, string> = new Map()
): string | null {
  const { descanso } = resumoPeriodo({ ...periodo, gozos: [] })
  const ultimoDia = ultimoDiaDoPeriodo(novo.inicio, novo.dias)
  // O gozo não autorizado não ocupa dias, nem uma das 3 partes (17/10).
  outros = outros.filter((g) => !gozoRecusado(g))

  if (novo.dias < 5) {
    return "Nenhum período de gozo pode ter menos de 5 dias corridos (CLT art. 134)."
  }

  if (periodo.concessivo_inicio && novo.inicio < periodo.concessivo_inicio) {
    return `O gozo não pode começar antes do período concessivo (${formatarData(periodo.concessivo_inicio)} a ${formatarData(periodo.concessivo_termino)}).`
  }
  if (periodo.concessivo_termino && ultimoDia > periodo.concessivo_termino && !novo.foraDoPrazo) {
    return `O gozo passa do fim do período concessivo (${formatarData(periodo.concessivo_termino)}). Para lançar as férias vencidas, a gestão do Pessoal marca "Fora do período concessivo": os dias depois do prazo são pagos em dobro (CLT art. 137).`
  }

  const impedimento = impedimentoInicioGozo(novo.inicio, feriadosLocais)
  if (impedimento) return `Início inválido: ${impedimento}.`

  // Sobreposição com os demais gozos do período.
  for (const g of outros) {
    if (!g.inicio || !g.termino) continue
    if (novo.inicio <= g.termino && g.inicio <= ultimoDia) {
      return `O gozo sobrepõe o período ${formatarData(g.inicio)} – ${formatarData(g.termino)}.`
    }
  }

  const partes = [...outros.map((g) => g.dias ?? 0), novo.dias]
  if (partes.length > 3) {
    return "As férias podem ser divididas em no máximo 3 períodos (CLT art. 134)."
  }
  if (partes.length > 1 && !novo.divisaoAcordada) {
    return "A divisão das férias exige a concordância do funcionário — confirme o acordo (ideal por escrito)."
  }

  const total = partes.reduce((s, d) => s + d, 0)
  if (total > descanso) {
    return `A soma dos gozos (${total} dias) passa do descanso disponível (${descanso} dias${periodo.abono_pecuniario ? ", já descontado o abono" : ""}).`
  }

  const temParteMinima = partes.some((d) => d >= 14)
  if (!temParteMinima && (partes.length === 3 || total === descanso)) {
    return "Um dos períodos deve ter no mínimo 14 dias corridos (CLT art. 134)."
  }

  return null
}

async function registroGozo(
  periodo: PeriodoFerias,
  dados: DadosGozo
): Promise<Record<string, unknown>> {
  const termino = ultimoDiaDoPeriodo(dados.inicio, dados.dias)
  const { mes, ano } = referenciaDaData(dados.inicio)
  return {
    funcionario_id: periodo.trabalhador_id,
    ferias_periodo_id: periodo.id,
    inicio: dados.inicio,
    termino,
    dias: dados.dias,
    dias_em_dobro: diasForaDoConcessivo(dados.inicio, dados.dias, periodo.concessivo_termino) || null,
    mes,
    ano,
    autorizador_observacoes: dados.autorizador_observacoes,
    ...(dados.aviso !== null ? { aviso_ferias_url: dados.aviso } : {}),
  }
}

// ── Gozo → ausência (19/10) ────────────────────────────────────────────────
//
// Gozo AUTORIZADO aparece nas ausências (coluna do dia, ponto, relatórios)
// como "Férias", ligado por pessoal_ausencias.ferias_id. Cada ajuste no gozo
// acompanha a ausência; desautorizar, excluir ou cancelar o gozo a tira. A
// ausência é um espelho: erro nela só vai para o log, não desfaz o gozo.

const MOTIVO_FERIAS = "Férias"

/**
 * Deixa as ausências do gozo de acordo com ele. `datasAntigas` (o gozo antes
 * do ajuste) acha a ausência "Férias" migrada do Bubble que ainda não tinha o
 * vínculo — assim ela é atualizada em vez de ganhar uma duplicata.
 */
async function sincronizarAusenciaDoGozo(
  gozoId: string,
  datasAntigas?: { inicio: string | null; termino: string | null }
): Promise<void> {
  try {
    const admin = await createAdminClient()
    const emp = await tenantAtual()
    const { data: g } = await admin
      .from("pessoal_ferias_gozo")
      .select("id, funcionario_id, inicio, termino, autorizado, cancelado_em")
      .eq("id", gozoId)
      .maybeSingle()
    const { data: ligadas } = await admin
      .from("pessoal_ausencias")
      .select("id")
      .eq("ferias_id", gozoId)
      .eq("emp_proprietaria_id", emp)
    const ids = (ligadas ?? []).map((a) => String(a.id))

    if (!g || g.autorizado !== true || g.cancelado_em || !g.inicio || !g.termino || !g.funcionario_id) {
      if (ids.length) await admin.from("pessoal_ausencias").delete().in("id", ids)
      return
    }
    const campos = {
      funcionario_id: g.funcionario_id,
      inicio: g.inicio,
      termino: g.termino,
      motivo: MOTIVO_FERIAS,
      updated_at: new Date().toISOString(),
    }
    if (ids.length) {
      await admin.from("pessoal_ausencias").update(campos).eq("id", ids[0])
      if (ids.length > 1) await admin.from("pessoal_ausencias").delete().in("id", ids.slice(1))
      return
    }
    // Ausência "Férias" sem vínculo (migrada) no mesmo intervalo: adota.
    const ref = datasAntigas?.inicio && datasAntigas?.termino ? datasAntigas : { inicio: g.inicio, termino: g.termino }
    const { data: legado } = await admin
      .from("pessoal_ausencias")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("funcionario_id", g.funcionario_id)
      .is("ferias_id", null)
      .ilike("motivo", "f%rias%")
      .lte("inicio", ref.termino)
      .gte("termino", ref.inicio)
      .order("inicio")
      .limit(1)
    if (legado?.length) {
      await admin.from("pessoal_ausencias").update({ ...campos, ferias_id: gozoId }).eq("id", legado[0].id)
      return
    }
    const { error } = await admin
      .from("pessoal_ausencias")
      .insert({ ...campos, ferias_id: gozoId, emp_proprietaria_id: emp })
    if (error) console.error("Falha ao espelhar o gozo na ausência:", error.message)
  } catch (e) {
    console.error("Falha ao sincronizar a ausência do gozo:", e)
  }
}

/** Antes de apagar o gozo: a FK da ausência não tem ON DELETE. */
async function removerAusenciasDoGozo(gozoId: string): Promise<void> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("pessoal_ausencias")
    .delete()
    .eq("ferias_id", gozoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) console.error("Falha ao remover a ausência do gozo:", error.message)
}

export async function criarGozo(
  periodoId: string,
  dados: DadosGozo
): Promise<{ erro?: string }> {
  const periodo = await buscarPeriodoFerias(periodoId)
  if (!periodo) return { erro: "Período de férias não encontrado." }
  if (periodo.finalizado === true) {
    return { erro: "Período finalizado não aceita novos gozos." }
  }

  const invalido = validarGozos(periodo, periodo.gozos, dados, await feriadosLocaisAposInicio(periodo.trabalhador_id, dados.inicio))
  if (invalido) return { erro: invalido }

  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_ferias_gozo").insert({
    ...(await registroGozo(periodo, dados)),
    autorizado: false,
    emp_proprietaria_id: await tenantAtual(),
    empregador_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  return {}
}

// ── Autosserviço do funcionário ────────────────────────────────────────────

/**
 * Funcionário solicita um gozo das PRÓPRIAS férias (autosserviço). Grava com
 * `autorizado=false` — entra na fila do departamento de pessoal autorizar. A
 * própria solicitação é a concordância do funcionário com a divisão (CLT).
 */
export async function solicitarGozo(
  usuarioId: string,
  dados: {
    periodoId: string
    inicio: string
    /** Quantidade de dias pedida; o último dia é calculado (início conta). */
    dias: number
    /** Vender 1/3 das férias em dinheiro (abono pecuniário, CLT art. 143). */
    abono?: boolean
  }
): Promise<{ erro?: string }> {
  const periodo = await buscarPeriodoFerias(dados.periodoId)
  if (!periodo) return { erro: "Período de férias não encontrado." }
  if (periodo.trabalhador_id !== usuarioId) {
    return { erro: "Este período de férias não é seu." }
  }
  if (periodo.finalizado === true) {
    return { erro: "Este período já foi finalizado e não aceita novos gozos." }
  }
  if (!dados.inicio) return { erro: "Informe o início das férias." }
  if (!Number.isInteger(dados.dias) || dados.dias <= 0) {
    return { erro: "Informe a quantidade de dias." }
  }
  const gozo: DadosGozo = {
    inicio: dados.inicio,
    dias: dados.dias,
    divisaoAcordada: true,
    autorizador_observacoes: null,
    aviso: null,
  }
  // Com abono, o descanso disponível cai 1/3 — valida já descontando, mas o
  // abono só é APLICADO ao período quando o gestor autoriza o gozo.
  const abono = dados.abono === true
  const periodoEfetivo = abono
    ? { ...periodo, abono_pecuniario: true }
    : periodo
  const invalido = validarGozos(periodoEfetivo, periodoEfetivo.gozos, gozo, await feriadosLocaisAposInicio(periodo.trabalhador_id, gozo.inicio))
  if (invalido) return { erro: invalido }

  const admin = await createAdminClient()
  const { data: criado, error } = await admin
    .from("pessoal_ferias_gozo")
    .insert({
      ...(await registroGozo(periodo, gozo)),
      autorizado: false,
      abono_solicitado: abono,
      emp_proprietaria_id: await tenantAtual(),
      empregador_id: await tenantAtual(),
    })
    .select("id")
    .maybeSingle()
  if (error) return { erro: `Não foi possível solicitar: ${mensagemErro(error)}` }
  const gozoId = criado ? String(criado.id) : null

  // Onda 2 (U2): a gestão de pessoal e o coordenador do funcionário ficam
  // sabendo do pedido na hora.
  const funcionarioId = periodo.trabalhador_id
  const nomes = funcionarioId ? await nomesDosUsuarios([funcionarioId]) : new Map<string, string>()
  depoisDaResposta(() =>
    avisarQuemPodeOuCoordena("pessoal_gestao", [], funcionarioId, {
      texto: `${(funcionarioId && nomes.get(funcionarioId)) ?? "Um funcionário"} pediu ${dados.dias} dia(s) de férias a partir de ${formatarData(dados.inicio)}${abono ? ", com abono pecuniário" : ""}.`,
      link: `/painel/pessoal/ferias/${periodo.id}`,
      evento: "pendencia_pessoal",
      fila: "ferias",
      assunto: "Férias a autorizar",
      exceto: funcionarioId,
      // Autorizar pelo Telegram (lib/telegram-pendencias.ts), com a conferência da tela.
      telegramBotoes: gozoId ? botoesPendencia("fe", gozoId) : undefined,
    })
  )
  return {}
}

/**
 * Notifica (sino) quem tem `pessoal_gestao` no tenant. `permissoes` é deny-all
 * para o JWT do tenant (o proxy a lê por service role), então lemos igual e
 * restringimos os destinatários ao tenant via `usuarios.emp_proprietaria_id`.
 */
async function notificarPessoalGestao(
  texto: string,
  excetoUsuarioId: string | null
): Promise<void> {
  const empId = await tenantAtual()
  const service = await createAdminClient()
  const { data: perms } = await service
    .from("permissoes")
    .select("usuario_id")
    .eq("pessoal_gestao", true)
  const ids = [
    ...new Set(
      (perms ?? [])
        .map((p) => p.usuario_id)
        .filter((v): v is string => Boolean(v))
    ),
  ]
  if (ids.length === 0) return
  const { data: us } = await service
    .from("usuarios")
    .select("id")
    .in("id", ids)
    .eq("emp_proprietaria_id", empId)
  for (const u of us ?? []) {
    if (excetoUsuarioId && u.id === excetoUsuarioId) continue
    try {
      await criarNotificacao({ usuarioId: String(u.id), texto })
    } catch (e) {
      console.error("Falha ao notificar pessoal:", e)
    }
  }
}

/**
 * Cancela um gozo de férias (14/11). Quem pode:
 *  - o próprio funcionário, até o dia em que as férias começam (inclusive);
 *  - a gestão de pessoal (`pessoal_gestao`), a qualquer momento — depois do
 *    início, só ela.
 * O gozo não é apagado: ganha `cancelado_em`/`cancelado_por` e fica no
 * histórico do período. Os dias voltam ao saldo (cancelado não conta), e
 * um período finalizado é reaberto para aceitar outra solicitação. A ausência
 * "Férias" e o aviso pendente de assinatura caem junto. Quem não cancelou fica
 * sabendo: a gestão (se o gozo já estava autorizado) ou o funcionário.
 */
export async function cancelarGozo(
  gozoId: string,
  quem: { usuarioId: string; gestao: boolean },
  /** Gestão: desfazer também o abono (venda de 1/3) que veio com este gozo. */
  opcoes: { desfazerAbono?: boolean } = {}
): Promise<{ erro?: string; dias?: number; abonoDesfeito?: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("pessoal_ferias_gozo")
    .select("id, funcionario_id, ferias_periodo_id, autorizado, inicio, termino, dias, cancelado_em, abono_solicitado")
    .eq("id", gozoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) return { erro: `Falha ao cancelar: ${mensagemErro(error)}` }
  if (!data) return { erro: "Gozo não encontrado." }
  if (data.cancelado_em) return { erro: "Este gozo já foi cancelado." }

  const doProprio = data.funcionario_id === quem.usuarioId
  if (!quem.gestao) {
    if (!doProprio) return { erro: "Solicitação não encontrada." }
    if (!podeCancelarSemGestao(data.inicio, hojeSP())) {
      return {
        erro: `Estas férias começaram em ${formatarData(data.inicio)}. Depois do início, só o departamento de pessoal pode cancelar.`,
      }
    }
  }

  const eraAutorizado = data.autorizado === true
  const { error: erroCanc, count } = await admin
    .from("pessoal_ferias_gozo")
    .update(
      { cancelado_em: new Date().toISOString(), cancelado_por: quem.usuarioId, updated_at: new Date().toISOString() },
      { count: "exact" }
    )
    .eq("id", gozoId)
    .eq("emp_proprietaria_id", emp)
    .is("cancelado_em", null)
  if (erroCanc) return { erro: `Não foi possível cancelar: ${mensagemErro(erroCanc)}` }
  if (count === 0) return { erro: "Este gozo já foi cancelado." }
  await removerAusenciasDoGozo(gozoId)
  await cancelarAvisoFerias(
    gozoId,
    quem.usuarioId,
    doProprio ? "Gozo cancelado pelo funcionário" : "Gozo cancelado pelo departamento de pessoal"
  )
  // Os dias voltam ao período: finalizado, ele reabre para a nova solicitação.
  if (data.ferias_periodo_id) {
    const { error: erroReabrir } = await admin
      .from("pessoal_ferias")
      .update({ finalizado: false, updated_at: new Date().toISOString() })
      .eq("id", data.ferias_periodo_id)
      .eq("emp_proprietaria_id", emp)
      .eq("finalizado", true)
    if (erroReabrir) console.error("Falha ao reabrir o período do gozo cancelado:", erroReabrir.message)
  }

  // Abono que veio só com este gozo: a gestão escolhe se cai junto. Confere de
  // novo no servidor (o gozo já está cancelado, então só sobram os vigentes).
  let abonoDesfeito = false
  if (opcoes.desfazerAbono && quem.gestao && eraAutorizado && data.abono_solicitado === true && data.ferias_periodo_id) {
    const { data: outros } = await admin
      .from("pessoal_ferias_gozo")
      .select("id")
      .eq("ferias_periodo_id", data.ferias_periodo_id)
      .eq("autorizado", true)
      .eq("abono_solicitado", true)
      .is("cancelado_em", null)
      .limit(1)
    if (!(outros ?? []).length) {
      const { error: erroAbono } = await admin
        .from("pessoal_ferias")
        .update({ abono_pecuniario: false, updated_at: new Date().toISOString() })
        .eq("id", data.ferias_periodo_id)
        .eq("emp_proprietaria_id", emp)
      if (erroAbono) console.error("Falha ao desfazer o abono do gozo cancelado:", erroAbono.message)
      else abonoDesfeito = true
    }
  }
  const abonoFicou = eraAutorizado && data.abono_solicitado === true && !abonoDesfeito

  const dias = data.dias ?? 0
  const trecho = `${data.dias ?? "?"} dias, de ${formatarData(data.inicio)} a ${formatarData(data.termino)}`
  if (doProprio && eraAutorizado) {
    const nomes = await nomesDosUsuarios([quem.usuarioId])
    const nome = nomes.get(quem.usuarioId) ?? "Um funcionário"
    const mensagem = `${nome} cancelou férias que já estavam autorizadas (${trecho}). Os dias voltaram ao período. Verifique a necessidade de troca.${abonoFicou ? " O abono pecuniário (venda de 1/3) confirmado com elas continua no período — se não vale mais, desmarque em Editar período." : ""}`
    try {
      await notificarPessoalGestao(mensagem, quem.usuarioId)
    } catch (e) {
      console.error("Falha ao notificar pessoal do cancelamento:", e)
    }
  } else if (!doProprio && data.funcionario_id) {
    const mensagem = `O departamento de pessoal cancelou ${eraAutorizado ? "suas férias" : "seu pedido de férias"} (${trecho}). Os ${data.dias ?? ""} dias voltaram ao período e podem ser pedidos de novo em Meu perfil › Férias.${abonoDesfeito ? " A venda de 1/3 (abono pecuniário) também foi desfeita." : ""}`
    try {
      await criarNotificacao({ usuarioId: data.funcionario_id, texto: mensagem })
    } catch (e) {
      console.error("Falha ao notificar o funcionário do cancelamento:", e)
    }
    await enviarPushTelegram(data.funcionario_id, mensagem, "ferias")
  }
  return { dias, abonoDesfeito }
}

export async function atualizarGozo(
  periodoId: string,
  gozoId: string,
  dados: DadosGozo
): Promise<{ erro?: string }> {
  const periodo = await buscarPeriodoFerias(periodoId)
  if (!periodo) return { erro: "Período de férias não encontrado." }

  const atual = periodo.gozos.find((g) => g.id === gozoId)
  if (!atual) {
    return periodo.cancelados.some((g) => g.id === gozoId)
      ? { erro: "Este gozo foi cancelado e não pode mais ser alterado." }
      : { erro: "Gozo não encontrado neste período." }
  }

  const outros = periodo.gozos.filter((g) => g.id !== gozoId)
  const invalido = validarGozos(periodo, outros, dados, await feriadosLocaisAposInicio(periodo.trabalhador_id, dados.inicio))
  if (invalido) return { erro: invalido }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("pessoal_ferias_gozo")
    .update(
      {
        ...(await registroGozo(periodo, dados)),
        updated_at: new Date().toISOString(),
      },
      { count: "exact" }
    )
    .eq("id", gozoId)
    .is("cancelado_em", null)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Gozo não encontrado." }
  await sincronizarAusenciaDoGozo(gozoId, { inicio: atual.inicio, termino: atual.termino })
  // Datas novas mudam o aviso: o link antigo cai e sai um aviso novo.
  await sincronizarAvisoDoGozo(gozoId, null)
  return {}
}

/** Autoriza/desfaz e avisa o funcionário (autorização apenas). */
export async function definirAutorizacaoGozo(
  gozoId: string,
  autorizadorId: string,
  autorizado: boolean
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // 30/11/2026: ninguém autoriza (nem desfaz) as próprias férias.
  const { data: dono } = await admin.from("pessoal_ferias_gozo").select("funcionario_id, ferias_periodo_id, abono_solicitado").eq("id", gozoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!dono) return { erro: "Gozo não encontrado ou já cancelado." }
  if (String(dono.funcionario_id) === autorizadorId) return { erro: "Ninguém decide o próprio pedido: quem avalia é outra pessoa da gestão do Pessoal (ou o coordenador)." }
  // 30/11/2026: o abono só entrava na validação do próprio pedido — autorizar
  // um gozo com abono podia deixar o saldo negativo pelos outros gozos; e
  // desfazer a autorização não devolvia o abono.
  const periodoAntes = dono.ferias_periodo_id ? await buscarPeriodoFerias(String(dono.ferias_periodo_id)) : null
  if (autorizado && dono.abono_solicitado === true && periodoAntes && periodoAntes.abono_pecuniario !== true) {
    const { descanso } = resumoPeriodo({ ...periodoAntes, abono_pecuniario: true, gozos: [] })
    const lancados = periodoAntes.gozos.filter((g) => !gozoRecusado(g)).reduce((s, g) => s + (g.dias ?? 0), 0)
    if (lancados > descanso) {
      return { erro: `Com o abono (venda de 1/3), o descanso cai para ${descanso} dias e os gozos do período somam ${lancados}: ajuste os gozos antes de autorizar.` }
    }
  }
  const devolverAbono = !autorizado && periodoAntes ? abonoSoDesteGozo(periodoAntes, gozoId) : false
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())
  const { data, error } = await admin
    .from("pessoal_ferias_gozo")
    .update({
      autorizado,
      data_autorizacao: autorizado ? hoje : null,
      autorizador_id: autorizado ? autorizadorId : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", gozoId)
    .eq("emp_proprietaria_id", emp)
    .is("cancelado_em", null)
    .select(
      "funcionario_id, inicio, termino, dias, abono_solicitado, ferias_periodo_id"
    )
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Gozo não encontrado ou já cancelado." }
  await sincronizarAusenciaDoGozo(gozoId)

  const g = data![0]

  // Autorizar um gozo com abono pedido CONFIRMA a venda de 1/3 no período.
  let abonoConfirmado = false
  if (autorizado && g.abono_solicitado === true && g.ferias_periodo_id) {
    const { error: erroAbono } = await admin
      .from("pessoal_ferias")
      .update({ abono_pecuniario: true, updated_at: new Date().toISOString() })
      .eq("id", g.ferias_periodo_id)
      .eq("emp_proprietaria_id", await tenantAtual())
    if (erroAbono) {
      return { erro: `Gozo autorizado, mas falhou ao aplicar o abono: ${mensagemErro(erroAbono)}` }
    }
    abonoConfirmado = true
  }
  if (devolverAbono && g.ferias_periodo_id) {
    const { error: erroDev } = await admin
      .from("pessoal_ferias")
      .update({ abono_pecuniario: false, updated_at: new Date().toISOString() })
      .eq("id", g.ferias_periodo_id)
      .eq("emp_proprietaria_id", emp)
    if (erroDev) return { erro: `Autorização desfeita, mas falhou ao devolver o abono: ${mensagemErro(erroDev)}` }
  }

  // Autorizado: aviso de férias para o funcionário assinar — e é ESSE o e-mail
  // que anuncia a autorização. Desfeito: cancela o link.
  const { enviado: avisoEnviado } = await sincronizarAvisoDoGozo(
    gozoId,
    autorizadorId,
    autorizado ? { abonoConfirmado } : undefined
  )

  if (autorizado && g.funcionario_id) {
    const mensagem = `Suas férias de ${g.dias ?? "?"} dias, de ${formatarData(g.inicio)} a ${formatarData(g.termino)} (retorno em ${formatarData(g.termino ? somarDias(g.termino, 1) : null)}), foram autorizadas.${abonoConfirmado ? " O abono pecuniário (venda de 1/3) também foi confirmado." : ""}`
    try {
      await criarNotificacao({ usuarioId: g.funcionario_id, texto: mensagem })
    } catch (e) {
      console.error("Falha ao notificar férias:", e)
    }
    await enviarPushTelegram(g.funcionario_id, mensagem, "ferias")
    const { data: usuario } = await admin
      .from("usuarios")
      .select("email, nome_completo, nome_guerra")
      .eq("id", g.funcionario_id)
      .maybeSingle()
    // Um e-mail só: com o aviso para assinar enviado, ele já anuncia a
    // autorização. Este sai só quando o aviso não pôde ir (sem e-mail ou CPF
    // no cadastro), e respeita a preferência (Meu perfil → Avisos).
    if (!avisoEnviado && usuario?.email && (await querEmail(g.funcionario_id, "ferias"))) {
      const nome = usuario.nome_completo ?? usuario.nome_guerra ?? null
      await enviarEmail({
        processo: "pessoal.ferias_autorizacao",
        email: usuario.email,
        nome,
        assunto: "Férias autorizadas — {ENTIDADE}",
        html: `<p>Olá${nome ? `, ${String(nome).split(" ")[0]}` : ""}!</p><p>${mensagem}</p>${botaoEmail(`${SITE_URL}/painel/perfil/ferias`, "Ver minhas férias")}<p>Confluir — {ENTIDADE}</p>`,
      })
    }
  }
  return {}
}
