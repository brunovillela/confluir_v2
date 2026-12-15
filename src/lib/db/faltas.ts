import "server-only"

import { avisarQuemPodeOuCoordena, depoisDaResposta } from "@/lib/db/avisos"
import { botoesPendencia } from "@/lib/telegram-pendencias-fluxo"
import { esquemaAusente, hojeSP, lerEmLotes, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { criarNotificacao } from "@/lib/db/notificacoes"
import {
  comprovacaoNoPedido,
  CONFIG_FALTAS_PADRAO,
  excedeLimite,
  podeCancelar,
  podeGestaoCancelar,
  MESES,
  situacaoDaFalta,
  usoNaData,
  type ConfigFaltas,
  type SituacaoFalta,
  type UsoFaltas,
} from "@/lib/faltas-constantes"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Faltas justificadas — `pessoal_faltas_justificadas` (480 do Bubble) e
 * `pessoal_faltas_justificadas_periodo` (a vigência do ACT, uma por ano).
 * Regras puras em lib/faltas-constantes.ts; SQL em
 * supabase/faltas-justificadas.sql (entidade das migradas, recusa,
 * configuração dos limites e o vínculo com a ausência).
 *
 * Autorizada, a falta vira uma AUSÊNCIA do tipo "Falta justificada" (aparece
 * em "ausentes hoje" e na ficha); recusada ou excluída, a ausência sai.
 */

// SQL: supabase/faltas-justificadas.sql.
export const AVISO_SQL_FALTAS = "As faltas justificadas ainda não estão ativadas nesta instalação. Avise o suporte do Confluir."

// ── Configuração ─────────────────────────────────────────────────────────────

export async function lerConfigFaltas(): Promise<{ disponivel: boolean; config: ConfigFaltas }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_faltas_config")
    // "*": as colunas de comprovação (faltas-comprovacao.sql) podem faltar.
    .select("*")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) return { disponivel: !esquemaAusente(error), config: CONFIG_FALTAS_PADRAO }
  if (!data) return { disponivel: true, config: CONFIG_FALTAS_PADRAO }
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  const tipos = Array.isArray(data.tipos) ? (data.tipos as string[]).filter((t) => t.trim()) : []
  return {
    disponivel: true,
    config: {
      limiteAno: num(data.limite_ano),
      limiteMes: num(data.limite_mes),
      limiteSemana: num(data.limite_semana),
      tipos: tipos.length ? tipos : CONFIG_FALTAS_PADRAO.tipos,
      exigeComprovacao: data.exige_comprovacao === true,
      travaSemComprovacao: data.trava_sem_comprovacao === true,
    },
  }
}

export async function salvarConfigFaltas(
  config: ConfigFaltas,
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linha = {
    limite_ano: config.limiteAno,
    limite_mes: config.limiteMes,
    limite_semana: config.limiteSemana,
    tipos: config.tipos,
    exige_comprovacao: config.exigeComprovacao,
    trava_sem_comprovacao: config.travaSemComprovacao,
    updated_at: new Date().toISOString(),
    atualizado_por_id: usuarioId,
  }
  const { data: atual, error: erroLer } = await admin
    .from("pessoal_faltas_config")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (erroLer) return { erro: esquemaAusente(erroLer) ? AVISO_SQL_FALTAS : mensagemErro(erroLer) }
  const { error } = atual
    ? await admin.from("pessoal_faltas_config").update(linha).eq("id", atual.id)
    : await admin.from("pessoal_faltas_config").insert({ ...linha, emp_proprietaria_id: emp })
  if (error) {
    return {
      erro: esquemaAusente(error)
        // SQL: supabase/faltas-comprovacao.sql.
        ? "As regras de comprovação ainda não estão ativadas nesta instalação. Avise o suporte do Confluir."
        : `Não foi possível salvar a configuração: ${mensagemErro(error)}`,
    }
  }
  return {}
}

// ── Períodos ─────────────────────────────────────────────────────────────────

type Periodo = { id: string; inicio: string; termino: string; rotulo: string }

/**
 * Período (vigência do ACT) que contém a data. Sem nenhum cadastrado para
 * ela, cria o do ano civil — como o Bubble fazia, um período por ano.
 */
async function periodoDaData(dataISO: string): Promise<Periodo | { erro: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("pessoal_faltas_justificadas_periodo")
    .select("id, inicio_vigencia, termino_vigencia, act_inicio_fim")
    .eq("emp_proprietaria_id", emp)
    .lte("inicio_vigencia", dataISO)
    .gte("termino_vigencia", dataISO)
    .order("inicio_vigencia", { ascending: false })
    .limit(1)
  const p = data?.[0]
  if (p) {
    return {
      id: String(p.id),
      inicio: String(p.inicio_vigencia).slice(0, 10),
      termino: String(p.termino_vigencia).slice(0, 10),
      rotulo: texto(p.act_inicio_fim) ?? String(p.inicio_vigencia).slice(0, 4),
    }
  }
  const ano = dataISO.slice(0, 4)
  const novo = { act_inicio_fim: ano, inicio_vigencia: `${ano}-01-01`, termino_vigencia: `${ano}-12-31`, finalizado: false }
  const { data: criado, error } = await admin
    .from("pessoal_faltas_justificadas_periodo")
    .insert({ ...novo, emp_proprietaria_id: emp })
    .select("id")
    .single()
  if (error || !criado) return { erro: `Não foi possível abrir o período de ${ano}: ${mensagemErro(error)}` }
  return { id: String(criado.id), inicio: novo.inicio_vigencia, termino: novo.termino_vigencia, rotulo: ano }
}

/** Datas das faltas que CONTAM (não recusadas) do funcionário no período. */
async function datasQueContam(
  funcionarioId: string,
  periodo: { inicio: string; termino: string },
  excetoId?: string
): Promise<string[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_faltas_justificadas")
    .select("id, data_falta, recusado")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("funcionario_id", funcionarioId)
    .is("cancelado_em", null)
    .gte("data_falta", periodo.inicio)
    .lte("data_falta", periodo.termino)
  return (data ?? [])
    .filter((f) => f.recusado !== true && f.id !== excetoId && f.data_falta)
    .map((f) => String(f.data_falta).slice(0, 10))
}

// ── Leitura ──────────────────────────────────────────────────────────────────

export type FaltaJustificada = {
  id: string
  funcionarioId: string | null
  funcionarioNome: string | null
  data: string | null
  tipo: string | null
  observacao: string | null
  comprovacao: string | null
  situacao: SituacaoFalta
  motivoRecusa: string | null
  dataAutorizacao: string | null
  autorizadorNome: string | null
  periodo: string | null
  numero: number | null
  createdAt: string | null
  /** Veio do Bubble (não entra na trava de comprovação). */
  doSistemaAnterior: boolean
  /** Cancelada (15/11/2026): fica no histórico, fora do limite, do ponto e da folha. */
  canceladaEm: string | null
  canceladaPorId: string | null
  canceladaPorNome: string | null
}

const SELECT_FALTA_BASE =
  "id, funcionario_id, data_falta, justificativa_tipo, comprovacao, autorizado, data_autorizacao, autorizador_id, periodo_id, falta_numero, created_at, bubble_id"
const SELECT_FALTA_NOVO = `${SELECT_FALTA_BASE}, recusado, motivo_recusa, observacao, cancelado_em, cancelado_por`

/** Lê com as colunas novas; sem o SQL, cai no select antigo. */
async function lerFaltas(filtro: {
  funcionarioId?: string
  ano?: string
}): Promise<{ disponivel: boolean; linhas: Record<string, unknown>[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const consulta = (sel: string) => (de: number, ate: number) => {
    let q = admin.from("pessoal_faltas_justificadas").select(sel).eq("emp_proprietaria_id", emp)
    if (filtro.funcionarioId) q = q.eq("funcionario_id", filtro.funcionarioId)
    if (filtro.ano) q = q.gte("data_falta", `${filtro.ano}-01-01`).lte("data_falta", `${filtro.ano}-12-31`)
    return q.order("data_falta", { ascending: false, nullsFirst: false }).order("id").range(de, ate)
  }
  try {
    return { disponivel: true, linhas: await lerEmLotes(consulta(SELECT_FALTA_NOVO)) }
  } catch (e) {
    if (!esquemaAusente(e as { code?: string })) throw e
    return { disponivel: false, linhas: await lerEmLotes(consulta(SELECT_FALTA_BASE)) }
  }
}

async function montar(linhas: Record<string, unknown>[]): Promise<FaltaJustificada[]> {
  const admin = await createAdminClient()
  const [nomes, periodos] = await Promise.all([
    nomesDosUsuarios(
      linhas
        .flatMap((l) => [texto(l.funcionario_id), texto(l.autorizador_id), texto(l.cancelado_por)])
        .filter((v): v is string => !!v)
    ),
    admin
      .from("pessoal_faltas_justificadas_periodo")
      .select("id, act_inicio_fim, inicio_vigencia")
      .eq("emp_proprietaria_id", await tenantAtual()),
  ])
  const rotuloPeriodo = new Map(
    (periodos.data ?? []).map((p) => [String(p.id), texto(p.act_inicio_fim) ?? String(p.inicio_vigencia ?? "").slice(0, 4)])
  )
  return linhas.map((l) => {
    const funcionarioId = texto(l.funcionario_id)
    const autorizadorId = texto(l.autorizador_id)
    return {
      id: String(l.id),
      funcionarioId,
      funcionarioNome: funcionarioId ? (nomes.get(funcionarioId) ?? null) : null,
      data: texto(l.data_falta)?.slice(0, 10) ?? null,
      tipo: texto(l.justificativa_tipo),
      observacao: texto(l.observacao),
      comprovacao: texto(l.comprovacao),
      situacao: situacaoDaFalta({ autorizado: l.autorizado as boolean | null, recusado: l.recusado as boolean | null }),
      motivoRecusa: texto(l.motivo_recusa),
      dataAutorizacao: texto(l.data_autorizacao),
      autorizadorNome: autorizadorId ? (nomes.get(autorizadorId) ?? null) : null,
      periodo: l.periodo_id ? (rotuloPeriodo.get(String(l.periodo_id)) ?? null) : null,
      numero: l.falta_numero === null || l.falta_numero === undefined ? null : Number(l.falta_numero),
      createdAt: texto(l.created_at),
      doSistemaAnterior: Boolean(l.bubble_id),
      canceladaEm: texto(l.cancelado_em),
      canceladaPorId: texto(l.cancelado_por),
      canceladaPorNome: texto(l.cancelado_por) ? (nomes.get(String(l.cancelado_por)) ?? null) : null,
    }
  })
}

/** `faltas` são as vigentes (contam no limite); `canceladas`, o histórico. */
export async function listarFaltas(filtro: { ano?: string; funcionarioId?: string } = {}): Promise<{
  disponivel: boolean
  faltas: FaltaJustificada[]
  canceladas: FaltaJustificada[]
}> {
  const { disponivel, linhas } = await lerFaltas(filtro)
  const todas = await montar(linhas)
  return {
    disponivel,
    faltas: todas.filter((x) => !x.canceladaEm),
    canceladas: todas
      .filter((x) => x.canceladaEm)
      .sort((a, b) => String(b.canceladaEm).localeCompare(String(a.canceladaEm))),
  }
}

/** Faltas do próprio funcionário + o uso dos limites hoje. */
export async function minhasFaltas(usuarioId: string): Promise<{
  disponivel: boolean
  faltas: FaltaJustificada[]
  canceladas: FaltaJustificada[]
  uso: UsoFaltas | null
  periodo: string | null
}> {
  const { disponivel, faltas, canceladas } = await listarFaltas({ funcionarioId: usuarioId })
  const hoje = hojeSP()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_faltas_justificadas_periodo")
    .select("inicio_vigencia, termino_vigencia, act_inicio_fim")
    .eq("emp_proprietaria_id", await tenantAtual())
    .lte("inicio_vigencia", hoje)
    .gte("termino_vigencia", hoje)
    .limit(1)
  const p = data?.[0]
  const inicio = p ? String(p.inicio_vigencia).slice(0, 10) : `${hoje.slice(0, 4)}-01-01`
  const termino = p ? String(p.termino_vigencia).slice(0, 10) : `${hoje.slice(0, 4)}-12-31`
  const datas = faltas
    .filter((f) => f.situacao !== "recusada" && f.data && f.data >= inicio && f.data <= termino)
    .map((f) => f.data!)
  return {
    disponivel,
    faltas,
    canceladas,
    uso: usoNaData(datas, hoje),
    periodo: p ? (texto(p.act_inicio_fim) ?? inicio.slice(0, 4)) : hoje.slice(0, 4),
  }
}

// ── Gravação ─────────────────────────────────────────────────────────────────

export type DadosFalta = {
  funcionarioId: string
  data: string
  tipo: string
  observacao: string | null
  /** Caminho no bucket 'pessoal' (já enviado) ou null. */
  comprovacao: string | null
}

/**
 * Registra uma falta. Pelo funcionário (autosserviço) nasce aguardando;
 * pela gestão pode já nascer autorizada e, com `ignorarLimite`, passar do
 * limite configurado (decisão registrada na observação).
 */
export async function registrarFalta(
  dados: DadosFalta,
  opcoes: { solicitanteId: string; autorizarJa?: boolean; ignorarLimite?: boolean }
): Promise<{ erro?: string; id?: string }> {
  const { disponivel, config } = await lerConfigFaltas()
  if (!disponivel) return { erro: AVISO_SQL_FALTAS }
  if (!config.tipos.includes(dados.tipo)) return { erro: "Escolha o tipo de justificativa." }
  if (opcoes.autorizarJa && opcoes.solicitanteId === dados.funcionarioId) return { erro: "Ninguém decide o próprio pedido: quem avalia é outra pessoa da gestão do Pessoal (ou o coordenador)." }

  // Regras de comprovação valem para o pedido do PRÓPRIO funcionário; o
  // departamento lança depois do fato e anexa quando tiver.
  if (opcoes.solicitanteId === dados.funcionarioId) {
    const hoje = hojeSP()
    if (comprovacaoNoPedido(config, dados.data, hoje) && !dados.comprovacao) {
      return { erro: "A comprovação é obrigatória: anexe o documento da falta (PDF ou foto)." }
    }
    if (config.travaSemComprovacao) {
      const pendente = await ultimaAutorizadaSemComprovacao(dados.funcionarioId, hoje)
      if (pendente) {
        return {
          erro: `Anexe a comprovação da falta de ${formatarData(pendente)} antes de pedir outra (Meu perfil → Faltas justificadas).`,
        }
      }
    }
  }

  const periodo = await periodoDaData(dados.data)
  if ("erro" in periodo) return periodo
  const datas = await datasQueContam(dados.funcionarioId, periodo)
  if (datas.includes(dados.data)) return { erro: `Já há falta justificada em ${formatarData(dados.data)}.` }
  const excesso = excedeLimite(usoNaData(datas, dados.data), config)
  if (excesso && !opcoes.ignorarLimite) return { erro: excesso }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const autorizar = opcoes.autorizarJa === true
  const numero = datas.length + 1
  const { data: criada, error } = await admin
    .from("pessoal_faltas_justificadas")
    .insert({
      funcionario_id: dados.funcionarioId,
      data_falta: dados.data,
      justificativa_tipo: dados.tipo,
      observacao:
        excesso && opcoes.ignorarLimite
          ? [dados.observacao, `Registrada acima do limite pela gestão: ${excesso}`].filter(Boolean).join(" — ")
          : dados.observacao,
      comprovacao: dados.comprovacao,
      autorizado: autorizar,
      recusado: false,
      data_autorizacao: autorizar ? hojeSP() : null,
      autorizador_id: autorizar ? opcoes.solicitanteId : null,
      solicitado_por_id: opcoes.solicitanteId,
      falta_numero: numero,
      solicitacao_numero: numero,
      ano: dados.data.slice(0, 4),
      mes: MESES[Number(dados.data.slice(5, 7)) - 1],
      periodo_id: periodo.id,
      emp_proprietaria_id: emp,
    })
    .select("id")
    .single()
  if (error || !criada) {
    return { erro: esquemaAusente(error) ? AVISO_SQL_FALTAS : `Não foi possível registrar: ${mensagemErro(error)}` }
  }
  const id = String(criada.id)
  if (autorizar) {
    await espelharAusencia(id, dados.funcionarioId, dados.data, dados.tipo)
  } else if (opcoes.solicitanteId === dados.funcionarioId) {
    const nomes = await nomesDosUsuarios([dados.funcionarioId])
    await notificarGestao(
      `${nomes.get(dados.funcionarioId) ?? "Um funcionário"} pediu falta justificada em ${formatarData(dados.data)} (${dados.tipo}).`,
      dados.funcionarioId,
      true,
      id
    )
  }
  return { id }
}

/** Autoriza ou recusa (com motivo) uma falta aguardando. */
export async function decidirFalta(
  id: string,
  autorizadorId: string,
  autorizar: boolean,
  motivo: string | null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: f } = await admin
    .from("pessoal_faltas_justificadas")
    .select("id, funcionario_id, data_falta, justificativa_tipo, autorizado, recusado")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .is("cancelado_em", null)
    .maybeSingle()
  if (!f) return { erro: "Falta não encontrada (ou já cancelada)." }
  if (situacaoDaFalta(f) !== "aguardando") return { erro: "Esta falta já foi decidida." }
  // 30/11/2026: ninguém decide a própria falta.
  if (String(f.funcionario_id) === autorizadorId) return { erro: "Ninguém decide o próprio pedido: quem avalia é outra pessoa da gestão do Pessoal (ou o coordenador)." }
  if (!autorizar && (!motivo || motivo.trim().length < 5)) return { erro: "Diga o motivo da recusa." }

  const { error } = await admin
    .from("pessoal_faltas_justificadas")
    .update({
      autorizado: autorizar,
      recusado: !autorizar,
      motivo_recusa: autorizar ? null : motivo,
      data_autorizacao: hojeSP(),
      autorizador_id: autorizadorId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }

  const data = String(f.data_falta).slice(0, 10)
  if (autorizar) await espelharAusencia(id, String(f.funcionario_id), data, texto(f.justificativa_tipo))
  if (f.funcionario_id) {
    try {
      await criarNotificacao({
        usuarioId: String(f.funcionario_id),
        texto: autorizar
          ? `Sua falta justificada de ${formatarData(data)} foi autorizada.`
          : `Sua falta justificada de ${formatarData(data)} foi recusada: ${motivo}`,
        link: "/painel/perfil/faltas",
      })
    } catch (e) {
      console.error("Falha ao notificar a decisão da falta:", e)
    }
  }
  return {}
}

/** Funcionário cancela o PRÓPRIO pedido ainda aguardando. */
/**
 * A falta AUTORIZADA mais recente (já ocorrida) sem comprovação — a que trava
 * um novo pedido. Só as lançadas no Confluir: as do Bubble quase nunca têm
 * arquivo (41 de 480) e travariam todo mundo de saída.
 */
export async function ultimaAutorizadaSemComprovacao(
  funcionarioId: string,
  hojeISO: string
): Promise<string | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_faltas_justificadas")
    .select("data_falta, comprovacao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("funcionario_id", funcionarioId)
    .eq("autorizado", true)
    .is("cancelado_em", null)
    .is("bubble_id", null)
    .lte("data_falta", hojeISO)
    .order("data_falta", { ascending: false })
    .limit(1)
  const ultima = data?.[0]
  return ultima && !texto(ultima.comprovacao) ? String(ultima.data_falta).slice(0, 10) : null
}

/**
 * Funcionário cancela a PRÓPRIA falta enquanto aguarda autorização, antes ou
 * depois do dia (14/11/2026). Autorizada, só a gestão de pessoal cancela
 * (`excluirFalta` com `gestaoPessoal`).
 */
export async function cancelarMinhaFalta(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: f } = await admin
    .from("pessoal_faltas_justificadas")
    .select("id, data_falta, autorizado, recusado, justificativa_tipo")
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .is("cancelado_em", null)
    .maybeSingle()
  if (!f) return { erro: "Pedido não encontrado." }
  const situacao = situacaoDaFalta(f)
  if (!podeCancelar({ situacao })) {
    return {
      erro:
        situacao === "autorizada"
          ? "Esta falta já foi autorizada: só o departamento de pessoal pode cancelar."
          : "Falta recusada não pode ser cancelada.",
    }
  }
  // Não apaga: fica no histórico (15/11/2026).
  const { error, count } = await admin
    .from("pessoal_faltas_justificadas")
    .update(
      { cancelado_em: new Date().toISOString(), cancelado_por: usuarioId, updated_at: new Date().toISOString() },
      { count: "exact" }
    )
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .is("cancelado_em", null)
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Pedido não encontrado." }
  await admin.from("pessoal_ausencias").delete().eq("falta_id", id)
  return {}
}

/** Comprovação depois do pedido (falta futura, ou para destravar novos pedidos). */
export async function anexarComprovacaoMinhaFalta(
  id: string,
  usuarioId: string,
  caminho: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_faltas_justificadas")
    .update({ comprovacao: caminho, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .neq("recusado", true)
    .is("cancelado_em", null)
    .is("comprovacao", null)
    .select("id")
  if (error) return { erro: `Não foi possível anexar: ${mensagemErro(error)}` }
  if (!(data ?? []).length) return { erro: "Esta falta já tem comprovação (ou foi recusada)." }
  return {}
}

/**
 * Gestão exclui/cancela um registro (a ausência gerada sai junto). Falta já
 * AUTORIZADA só com `pessoal_gestao` (14/11/2026), em qualquer data; o
 * funcionário é avisado no sino.
 */
export async function excluirFalta(
  id: string,
  quem: { usuarioId: string; gestaoPessoal: boolean }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: f } = await admin
    .from("pessoal_faltas_justificadas")
    .select("id, funcionario_id, data_falta, autorizado, recusado, cancelado_em")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!f) return { erro: "Falta não encontrada." }
  if (f.cancelado_em) return { erro: "Esta falta já foi cancelada." }
  const situacao = situacaoDaFalta(f)
  if (!podeGestaoCancelar({ situacao }, quem.gestaoPessoal)) {
    return { erro: "Falta já autorizada: só quem tem a permissão de Gestão de Pessoal pode cancelar." }
  }
  // Autorizada: CANCELA (carimbo; fica no histórico e o movimento da folha
  // avisa a contabilidade se ela já recebeu). Aguardando ou recusada:
  // exclusão de lançamento, como antes.
  const emp = await tenantAtual()
  const { error, count } =
    situacao === "autorizada"
      ? await admin
          .from("pessoal_faltas_justificadas")
          .update(
            { cancelado_em: new Date().toISOString(), cancelado_por: quem.usuarioId, updated_at: new Date().toISOString() },
            { count: "exact" }
          )
          .eq("id", id)
          .eq("emp_proprietaria_id", emp)
          .is("cancelado_em", null)
      : await admin
          .from("pessoal_faltas_justificadas")
          .delete({ count: "exact" })
          .eq("id", id)
          .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível ${situacao === "autorizada" ? "cancelar" : "excluir"}: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Falta não encontrada." }
  await admin.from("pessoal_ausencias").delete().eq("falta_id", id)
  const funcionarioId = texto(f.funcionario_id)
  if (situacao === "autorizada" && funcionarioId && funcionarioId !== quem.usuarioId) {
    const dia = texto(f.data_falta)?.slice(0, 10) ?? null
    try {
      await criarNotificacao({
        usuarioId: funcionarioId,
        texto: `O departamento de pessoal cancelou sua falta justificada de ${formatarData(dia)}; a ausência do dia foi retirada.`,
      })
    } catch (e) {
      console.error("Falha ao avisar o cancelamento da falta:", e)
    }
  }
  return {}
}

/** Falta autorizada aparece como ausência "Falta justificada" do dia. */
async function espelharAusencia(faltaId: string, funcionarioId: string, data: string, tipo: string | null) {
  const admin = await createAdminClient()
  const { data: existente } = await admin.from("pessoal_ausencias").select("id").eq("falta_id", faltaId).limit(1)
  if ((existente ?? []).length) return
  const { error } = await admin.from("pessoal_ausencias").insert({
    funcionario_id: funcionarioId,
    inicio: data,
    termino: data,
    motivo: "Falta justificada",
    observacao: tipo,
    falta_id: faltaId,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) console.error("Falha ao espelhar a falta na ausência:", error.message)
}

/**
 * Avisa (sino) quem cuida das faltas no tenant. `permissoes` é deny-all para
 * o JWT do tenant: lê pelo service role e recorta pelos usuários do tenant.
 */
/**
 * Quem autoriza faltas (permissão efetiva) e o coordenador do funcionário.
 * Pedido novo é pendência (caixa de entrada + e-mail/Telegram/celular);
 * cancelamento de falta já autorizada é notificação (sino).
 */
async function notificarGestao(textoAviso: string, funcionarioId: string, pendente: boolean, faltaId?: string): Promise<void> {
  depoisDaResposta(() =>
    avisarQuemPodeOuCoordena("pessoal_gestao", ["pessoal_faltas_justificadas"], funcionarioId, {
      texto: textoAviso,
      link: faltaId ? `/painel/pessoal/faltas/${faltaId}` : "/painel/pessoal/faltas",
      evento: pendente ? "pendencia_pessoal" : "pessoal_cancelamento",
      fila: "faltas",
      assunto: pendente ? "Falta justificada a autorizar" : "Falta justificada cancelada",
      exceto: funcionarioId,
      // Autorizar ou recusar pelo Telegram (lib/telegram-pendencias.ts).
      telegramBotoes: pendente && faltaId ? botoesPendencia("fa", faltaId) : undefined,
    })
  )
}

const TIPOS_COMPROVACAO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

/** Comprovação opcional (PDF ou foto, até 5 MB) no bucket privado 'pessoal'. */
export async function subirComprovacaoFalta(
  arquivo: FormDataEntryValue | null,
  funcionarioId: string
): Promise<{ caminho: string | null } | { erro: string }> {
  if (!(arquivo instanceof File) || arquivo.size === 0) return { caminho: null }
  const ext = TIPOS_COMPROVACAO[arquivo.type]
  if (!ext) return { erro: "A comprovação deve ser PDF ou imagem (JPG, PNG ou WebP)." }
  if (arquivo.size > 5 * 1024 * 1024) return { erro: "A comprovação deve ter no máximo 5 MB." }
  const caminho = `faltas/${funcionarioId}-${Date.now()}.${ext}`
  const admin = await createAdminClient()
  const { error } = await admin.storage.from("pessoal").upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { erro: `Falha ao subir a comprovação: ${mensagemErro(error)}` }
  return { caminho }
}
