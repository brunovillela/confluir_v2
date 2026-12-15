import "server-only"
import { botaoEmail } from "@/lib/email-layout"
import { avisarQuemPode, depoisDaResposta, querEmail } from "@/lib/db/avisos"
import { botoesPendencia } from "@/lib/telegram-pendencias-fluxo"
import { esquemaAusente, hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { tenantAtual } from "@/lib/tenant"

import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { enviarEmail } from "@/lib/email"
import { SITE_URL } from "@/lib/env"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { conferirDataDespesa, porcentagemTexto, valorReembolsavel } from "@/lib/reembolsos-calculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Reembolsos do ACT — benefícios aprovados em acordo coletivo (ex.: auxílio
 * creche, ótica, educação) que o funcionário SOLICITA com comprovante e são
 * PAGOS NO CONTRACHEQUE (não geram ordem de pagamento, diferente das
 * diárias). Fluxo: solicitação → avaliação (aprova com valor + referência do
 * contracheque, ou reprova) → marcado como pago quando entra na folha.
 *
 * Tabelas NOVAS em supabase/reembolsos-act.sql (não existiam no Bubble
 * migrado) — as leituras degradam com `disponivel: false` até o SQL rodar.
 */

export const SITUACOES_REEMBOLSO = [
  "aguardando",
  "aprovado",
  "reprovado",
  "cancelado",
  "pago",
] as const

export type SituacaoReembolso = (typeof SITUACOES_REEMBOLSO)[number]

export type TipoReembolso = {
  id: string
  nome: string
  descricao: string | null
  valor_limite: number | null
  /** Porcentagem da despesa que o ACT paga (0–1; 1 = 100%). */
  proporcao: number
  ativa: boolean
  /** A que o teto se aplica (30/11/2026): cada pedido, ou a soma do mês/ano. */
  teto_periodo: TetoPeriodo
}

export type TetoPeriodo = "pedido" | "mes" | "ano"

export async function listarTiposReembolso(): Promise<{
  disponivel: boolean
  tipos: TipoReembolso[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act_tipos")
    .select("*")
    .order("nome", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, tipos: [] }
    throw new Error(`Falha ao listar tipos de reembolso: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    tipos: (data ?? []).map((t) => ({
      id: String(t.id),
      nome: String(t.nome ?? "(sem nome)"),
      descricao: (t.descricao as string | null) ?? null,
      valor_limite: (t.valor_limite as number | null) ?? null,
      proporcao: t.proporcao_reembolsavel == null ? 1 : Number(t.proporcao_reembolsavel),
      ativa: t.ativa !== false,
      teto_periodo: t.teto_periodo === "mes" || t.teto_periodo === "ano" ? t.teto_periodo : "pedido",
    })),
  }
}

export type ReembolsoAct = {
  id: string
  funcionario_id: string | null
  funcionarioNome: string | null
  tipo_id: string | null
  tipoNome: string | null
  valor_solicitado: number | null
  valor_aprovado: number | null
  descricao: string | null
  comprovante_url: string | null
  situacao: SituacaoReembolso
  avaliador_id: string | null
  avaliadorNome: string | null
  avaliacao_data: string | null
  avaliacao_observacao: string | null
  pagamento_mes: string | null
  pagamento_ano: string | null
  pago_em: string | null
  /** Data da despesa (quando o funcionário pagou); obrigatória desde 14/11/2026. */
  despesa_paga_em: string | null
  /** Quanto o ACT reembolsa desta despesa: porcentagem do tipo, limitada ao teto. */
  valorReembolsavel: number | null
  created_at: string | null
}

const SELECT_REEMBOLSO =
  "id, funcionario_id, tipo_id, valor_solicitado, valor_aprovado, descricao, comprovante_url, situacao, avaliador_id, avaliacao_data, avaliacao_observacao, pagamento_mes, pagamento_ano, pago_em, despesa_paga_em, created_at"

async function normalizar(
  brutos: Record<string, unknown>[]
): Promise<ReembolsoAct[]> {
  const pessoas = [
    ...new Set(
      brutos
        .flatMap((r) => [r.funcionario_id, r.avaliador_id])
        .filter((v): v is string => Boolean(v))
        .map(String)
    ),
  ]
  const [nomes, { tipos }] = await Promise.all([
    nomesDosUsuarios(pessoas),
    listarTiposReembolso(),
  ])
  const nomeTipo = new Map(tipos.map((t) => [t.id, t.nome]))
  const tipoPorId = new Map(tipos.map((t) => [t.id, t]))

  return brutos.map((r) => ({
    id: String(r.id),
    funcionario_id: (r.funcionario_id as string | null) ?? null,
    funcionarioNome: r.funcionario_id
      ? (nomes.get(String(r.funcionario_id)) ?? null)
      : null,
    tipo_id: (r.tipo_id as string | null) ?? null,
    tipoNome: r.tipo_id ? (nomeTipo.get(String(r.tipo_id)) ?? null) : null,
    valor_solicitado: (r.valor_solicitado as number | null) ?? null,
    valor_aprovado: (r.valor_aprovado as number | null) ?? null,
    descricao: (r.descricao as string | null) ?? null,
    comprovante_url: (r.comprovante_url as string | null) ?? null,
    situacao: (r.situacao as SituacaoReembolso) ?? "aguardando",
    avaliador_id: (r.avaliador_id as string | null) ?? null,
    avaliadorNome: r.avaliador_id
      ? (nomes.get(String(r.avaliador_id)) ?? null)
      : null,
    avaliacao_data: (r.avaliacao_data as string | null) ?? null,
    avaliacao_observacao: (r.avaliacao_observacao as string | null) ?? null,
    pagamento_mes: (r.pagamento_mes as string | null) ?? null,
    pagamento_ano: (r.pagamento_ano as string | null) ?? null,
    pago_em: (r.pago_em as string | null) ?? null,
    despesa_paga_em: (r.despesa_paga_em as string | null)?.slice(0, 10) ?? null,
    valorReembolsavel: valorReembolsavel(
      (r.valor_solicitado as number | null) ?? null,
      r.tipo_id ? tipoPorId.get(String(r.tipo_id)) : null
    ),
    created_at: (r.created_at as string | null) ?? null,
  }))
}

export async function listarReembolsos(): Promise<{
  disponivel: boolean
  reembolsos: ReembolsoAct[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .select(SELECT_REEMBOLSO)
    .order("created_at", { ascending: false })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, reembolsos: [] }
    throw new Error(`Falha ao listar reembolsos: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    reembolsos: await normalizar((data ?? []) as Record<string, unknown>[]),
  }
}

export async function meusReembolsos(usuarioId: string): Promise<{
  disponivel: boolean
  reembolsos: ReembolsoAct[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .select(SELECT_REEMBOLSO)
    .eq("funcionario_id", usuarioId)
    .order("created_at", { ascending: false })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, reembolsos: [] }
    throw new Error(`Falha ao listar seus reembolsos: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    reembolsos: await normalizar((data ?? []) as Record<string, unknown>[]),
  }
}

export async function buscarReembolso(
  id: string
): Promise<ReembolsoAct | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .select(SELECT_REEMBOLSO)
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar reembolso: ${mensagemErro(error)}`)
  }
  if (!data) return null
  const [linha] = await normalizar([data as Record<string, unknown>])
  return linha ?? null
}

// ── Solicitação (funcionário) ──────────────────────────────────────────────

export type NovoReembolso = {
  funcionario_id: string
  tipo_id: string
  valor_solicitado: number
  descricao: string
  comprovante_url: string | null
  /** Data da despesa (aaaa-mm-dd): obrigatória e dentro do prazo da entidade. */
  despesa_paga_em: string
}

/**
 * Prazo do pedido de reembolso (14/11/2026): até quantos dias depois da data
 * da despesa o pedido é aceito. Null = sem limite (pessoal_folha_config).
 */
export async function prazoReembolsoDias(): Promise<number | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_folha_config")
    .select("reembolso_prazo_dias")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao ler o prazo dos reembolsos: ${mensagemErro(error)}`)
  }
  const n = data?.reembolso_prazo_dias
  return n == null ? null : Number(n)
}

export async function salvarPrazoReembolso(dias: number | null): Promise<{ erro?: string }> {
  if (dias !== null && (!Number.isInteger(dias) || dias < 1 || dias > 3650)) {
    return { erro: "Informe o prazo em dias (1 a 3650), ou deixe em branco para não limitar." }
  }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("pessoal_folha_config")
    .upsert({ emp_proprietaria_id: await tenantAtual(), reembolso_prazo_dias: dias }, { onConflict: "emp_proprietaria_id" })
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  return {}
}

export async function criarReembolso(
  novo: NovoReembolso
): Promise<{ erro?: string }> {
  const { disponivel, tipos } = await listarTiposReembolso()
  if (!disponivel) {
    return {
      // Falta aplicar supabase/reembolsos-act.sql.
      erro: "Os reembolsos ainda não estão ativados nesta instalação. Avise o suporte do Confluir.",
    }
  }
  const tipo = tipos.find((t) => t.id === novo.tipo_id)
  if (!tipo || !tipo.ativa) return { erro: "Escolha um tipo de reembolso válido." }
  // 08/10: o teto vale sobre o que se REEMBOLSA (porcentagem da despesa,
  // limitada a ele) — a despesa em si pode passar do teto.
  const erroData = conferirDataDespesa(novo.despesa_paga_em, hojeSP(), await prazoReembolsoDias())
  if (erroData) return { erro: erroData }

  const admin = await createAdminClient()
  const { data: criado, error } = await admin
    .from("pessoal_reembolsos_act")
    .insert({
      funcionario_id: novo.funcionario_id,
      tipo_id: novo.tipo_id,
      valor_solicitado: novo.valor_solicitado,
      descricao: novo.descricao,
      comprovante_url: novo.comprovante_url,
      despesa_paga_em: novo.despesa_paga_em,
      situacao: "aguardando",
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) {
      return {
        // Falta aplicar supabase/reembolsos-act.sql.
        erro: "Os reembolsos ainda não estão ativados nesta instalação. Avise o suporte do Confluir.",
      }
    }
    return { erro: `Não foi possível solicitar: ${mensagemErro(error)}` }
  }

  // Onda 2 (U2): a gestão de pessoal fica sabendo do pedido na hora.
  const nomes = await nomesDosUsuarios([novo.funcionario_id])
  const reembolsoId = criado ? String(criado.id) : null
  depoisDaResposta(() =>
    avisarQuemPode("pessoal_gestao", ["pessoal_reembolsos"], {
      texto: `${nomes.get(novo.funcionario_id) ?? "Um funcionário"} pediu reembolso de ${formatarMoeda(novo.valor_solicitado)} (${tipo.nome}, despesa de ${formatarData(novo.despesa_paga_em)}): ${novo.descricao}`.slice(0, 300),
      link: reembolsoId ? `/painel/pessoal/reembolsos/${reembolsoId}` : "/painel/pessoal/reembolsos",
      evento: "pendencia_pessoal",
      fila: "reembolsos_pessoal",
      assunto: "Reembolso do ACT a avaliar",
      exceto: novo.funcionario_id,
      // Aprovar (valor reembolsável, contracheque sugerido) ou reprovar pelo Telegram.
      telegramBotoes: reembolsoId ? botoesPendencia("re", reembolsoId) : undefined,
    })
  )
  return {}
}

/** Cancela a PRÓPRIA solicitação, apenas enquanto aguardando avaliação. */
export async function cancelarReembolso(
  id: string,
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .update({ situacao: "cancelado", updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .eq("situacao", "aguardando")
    .select("id")
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "Solicitação não encontrada ou já avaliada." }
  }
  return {}
}

// ── Avaliação e pagamento (gestão) ─────────────────────────────────────────

async function notificarReembolso(
  funcionarioId: string,
  assunto: string,
  mensagem: string
): Promise<void> {
  try {
    await criarNotificacao({ usuarioId: funcionarioId, texto: mensagem })
  } catch (e) {
    console.error("Falha ao notificar reembolso:", e)
  }
  await enviarPushTelegram(funcionarioId, mensagem, "reembolso")
  const admin = await createAdminClient()
  const { data: usuario } = await admin
    .from("usuarios")
    .select("email, nome_completo, nome_guerra")
    .eq("id", funcionarioId)
    .maybeSingle()
  if (!usuario?.email) return
  // Preferência de e-mail (Meu perfil → Avisos) vale também aqui.
  if (!(await querEmail(funcionarioId, "reembolso"))) return
  const nome = usuario.nome_completo ?? usuario.nome_guerra ?? null
  await enviarEmail({
    processo: "financeiro.reembolso",
    email: usuario.email,
    nome,
    assunto: `${assunto} — {ENTIDADE}`,
    html: `<p>Olá${nome ? `, ${String(nome).split(" ")[0]}` : ""}!</p><p>${mensagem}</p>${botaoEmail(`${SITE_URL}/painel/perfil/reembolsos`, "Ver meus reembolsos")}<p>Confluir — {ENTIDADE}</p>`,
  })
}

export type AvaliacaoReembolso = {
  aprovar: boolean
  valor_aprovado: number | null
  observacao: string | null
  pagamento_mes: string | null
  pagamento_ano: string | null
}

/** Aprova/reprova uma solicitação AGUARDANDO e avisa o funcionário. */
/**
 * O que o funcionário já teve aprovado no tipo, no mesmo mês ou ano da
 * despesa (30/11/2026) — o teto por período vale para a soma. Sem teto ou
 * teto por pedido: null.
 */
export async function usoDoTetoNoPeriodo(
  reembolso: { id: string; funcionario_id: string | null; tipo_id: string | null; despesa_paga_em?: string | null; created_at?: string | null },
  tipo: TipoReembolso | undefined
): Promise<{ periodo: "mes" | "ano"; rotulo: string; usado: number; restante: number } | null> {
  if (!tipo || tipo.valor_limite == null || tipo.teto_periodo === "pedido" || !reembolso.funcionario_id || !reembolso.tipo_id) return null
  const ref = String(reembolso.despesa_paga_em ?? reembolso.created_at ?? new Date().toISOString()).slice(0, 10)
  const ini = tipo.teto_periodo === "mes" ? `${ref.slice(0, 7)}-01` : `${ref.slice(0, 4)}-01-01`
  const fimD = tipo.teto_periodo === "mes" ? new Date(Date.UTC(Number(ref.slice(0, 4)), Number(ref.slice(5, 7)), 0)) : new Date(Date.UTC(Number(ref.slice(0, 4)), 11, 31))
  const fim = fimD.toISOString().slice(0, 10)
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_reembolsos_act")
    .select("id, valor_aprovado, despesa_paga_em, created_at")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("funcionario_id", reembolso.funcionario_id)
    .eq("tipo_id", reembolso.tipo_id)
    .in("situacao", ["aprovado", "pago"])
    .neq("id", reembolso.id)
    .range(0, 999)
  const usado = (data ?? [])
    .filter((r) => {
      const d = String(r.despesa_paga_em ?? r.created_at ?? "").slice(0, 10)
      return d >= ini && d <= fim
    })
    .reduce((s, r) => s + Number(r.valor_aprovado ?? 0), 0)
  const rotulo = tipo.teto_periodo === "mes" ? `${ref.slice(5, 7)}/${ref.slice(0, 4)}` : ref.slice(0, 4)
  return { periodo: tipo.teto_periodo, rotulo, usado: Math.round(usado * 100) / 100, restante: Math.max(0, Math.round((tipo.valor_limite - usado) * 100) / 100) }
}

export async function avaliarReembolso(
  id: string,
  avaliadorId: string,
  avaliacao: AvaliacaoReembolso
): Promise<{ erro?: string }> {
  const reembolso = await buscarReembolso(id)
  if (!reembolso) return { erro: "Solicitação não encontrada." }
  if (reembolso.situacao !== "aguardando") {
    return { erro: "Esta solicitação já foi avaliada ou cancelada." }
  }
  // 30/11/2026: como no Telegram, ninguém avalia o próprio pedido.
  if (reembolso.funcionario_id && reembolso.funcionario_id === avaliadorId) return { erro: "Ninguém decide o próprio pedido: quem avalia é outra pessoa da gestão do Pessoal (ou o coordenador)." }

  if (avaliacao.aprovar) {
    if (!avaliacao.valor_aprovado || avaliacao.valor_aprovado <= 0) {
      return { erro: "Informe o valor aprovado." }
    }
    // Sem o mês do contracheque, o reembolso não entra no movimento da folha
    // (e não passa a pago quando ele é enviado à contabilidade).
    if (!avaliacao.pagamento_mes || !avaliacao.pagamento_ano || !/^\d{4}$/.test(avaliacao.pagamento_ano)) {
      return { erro: "Informe o mês e o ano do contracheque em que o reembolso será pago." }
    }
    const { tipos } = await listarTiposReembolso()
    const tipo = tipos.find((t) => t.id === reembolso.tipo_id)
    // O avaliador aprova o valor reembolsável (porcentagem do tipo sobre a
    // despesa, limitada ao teto) ou menos — glosa —, nunca mais.
    let maximo = valorReembolsavel(reembolso.valor_solicitado, tipo)
    // Teto por mês/ano (30/11/2026): o que sobra dele no período.
    const uso = await usoDoTetoNoPeriodo(reembolso, tipo)
    if (uso && maximo !== null && avaliacao.valor_aprovado > uso.restante + 0.001 && uso.restante < maximo) {
      return {
        erro: `O teto de ${tipo?.nome ?? "este tipo"} é por ${uso.periodo === "mes" ? "mês" : "ano"}: já foram aprovados ${formatarMoeda(uso.usado)} em ${uso.rotulo}, restam ${formatarMoeda(uso.restante)}.`,
      }
    }
    if (uso && maximo !== null) maximo = Math.min(maximo, uso.restante)
    if (maximo !== null && avaliacao.valor_aprovado > maximo + 0.001) {
      return {
        erro: `O valor aprovado passa do reembolsável para ${tipo?.nome ?? "este tipo"} (${formatarMoeda(maximo)}${tipo ? ` — ${porcentagemTexto(tipo.proporcao)} da despesa${tipo.valor_limite != null ? `, teto ${formatarMoeda(tipo.valor_limite)}` : ""}` : ""}).`,
      }
    }
  } else if (!avaliacao.observacao) {
    return { erro: "Informe o motivo da reprovação." }
  }

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .update({
      situacao: avaliacao.aprovar ? "aprovado" : "reprovado",
      valor_aprovado: avaliacao.aprovar ? avaliacao.valor_aprovado : null,
      avaliador_id: avaliadorId,
      avaliacao_data: new Date().toISOString(),
      avaliacao_observacao: avaliacao.observacao,
      pagamento_mes: avaliacao.aprovar ? avaliacao.pagamento_mes : null,
      pagamento_ano: avaliacao.aprovar ? avaliacao.pagamento_ano : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("situacao", "aguardando")
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "Esta solicitação já foi avaliada ou cancelada." }
  }

  if (reembolso.funcionario_id) {
    const resumo = reembolso.tipoNome ?? "reembolso do ACT"
    const referencia =
      avaliacao.pagamento_mes && avaliacao.pagamento_ano
        ? ` no contracheque de ${avaliacao.pagamento_mes}/${avaliacao.pagamento_ano}`
        : " em contracheque"
    await notificarReembolso(
      reembolso.funcionario_id,
      avaliacao.aprovar ? "Reembolso aprovado" : "Reembolso reprovado",
      avaliacao.aprovar
        ? `Seu reembolso (${resumo}) foi APROVADO no valor de ${formatarMoeda(avaliacao.valor_aprovado)} — será pago${referencia}.`
        : `Seu reembolso (${resumo}) foi reprovado.${avaliacao.observacao ? ` Motivo: ${avaliacao.observacao}` : ""}`
    )
  }
  return {}
}

type ReembolsoPago = {
  funcionario_id: string | null
  valor_aprovado: number | null
  pagamento_mes: string | null
  pagamento_ano: string | null
  tipo_id: string | null
}

/** Passa de APROVADO a pago, com a data de hoje; devolve só os que mudaram. */
async function passarAPago(ids: string[]): Promise<{ erro?: string; pagos: ReembolsoPago[] }> {
  if (ids.length === 0) return { pagos: [] }
  const admin = await createAdminClient()
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())
  const { data, error } = await admin
    .from("pessoal_reembolsos_act")
    .update({
      situacao: "pago",
      pago_em: hoje,
      updated_at: new Date().toISOString(),
    })
    .in("id", ids)
    .eq("situacao", "aprovado")
    .select("funcionario_id, valor_aprovado, pagamento_mes, pagamento_ano, tipo_id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}`, pagos: [] }
  return { pagos: (data ?? []) as ReembolsoPago[] }
}

/** Avisa cada funcionário de que o reembolso entrou no contracheque. */
export async function avisarReembolsosPagos(pagos: ReembolsoPago[]): Promise<void> {
  if (pagos.length === 0) return
  const { tipos } = await listarTiposReembolso()
  for (const r of pagos) {
    if (!r.funcionario_id) continue
    const tipo = tipos.find((t) => t.id === r.tipo_id)
    const referencia =
      r.pagamento_mes && r.pagamento_ano
        ? ` de ${r.pagamento_mes}/${r.pagamento_ano}`
        : ""
    await notificarReembolso(
      r.funcionario_id,
      "Reembolso pago",
      `Seu reembolso (${tipo?.nome ?? "ACT"}) de ${formatarMoeda(r.valor_aprovado)} foi pago no contracheque${referencia}.`
    )
  }
}

/** Marca reembolso APROVADO como pago (entrou no contracheque) e avisa. */
export async function marcarReembolsoPago(
  id: string
): Promise<{ erro?: string }> {
  const { erro, pagos } = await passarAPago([id])
  if (erro) return { erro }
  if (pagos.length === 0) {
    return { erro: "Só reembolsos aprovados podem ser marcados como pagos." }
  }
  await avisarReembolsosPagos(pagos)
  return {}
}

/**
 * Reembolsos que foram à contabilidade no movimento da folha: os aprovados
 * passam a pagos (entram no contracheque da competência). O aviso aos
 * funcionários fica com quem chama (avisarReembolsosPagos).
 */
export async function marcarReembolsosPagosPeloMovimento(
  ids: string[]
): Promise<{ erro?: string; pagos: ReembolsoPago[] }> {
  return passarAPago(ids)
}

export async function tipoReembolsoEmUso(tipoId: string): Promise<number> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("pessoal_reembolsos_act")
    .select("id", { count: "exact", head: true })
    .eq("tipo_id", tipoId)
  if (error) return 0
  return count ?? 0
}
