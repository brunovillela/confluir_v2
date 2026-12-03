import "server-only"

import { getSessaoPainel } from "@/lib/auth"
import { esquemaAusente, hojeSP } from "@/lib/db/comum"
import { emitirEvento } from "@/lib/db/webhooks"
import { DESTINOS_SITUACAO, SITUACAO_NA_FATURA, SITUACAO_PROCESSANDO, motivoOpcional } from "@/lib/ordens-situacoes"
import { vencimentoComAnoSuspeito } from "@/lib/ordens-vencimento"
import { TIPO_ORDEM_RPA } from "@/lib/rpa-calculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Ciclo de vida da ordem de pagamento (supabase/ordens-auditoria.sql):
 *
 *   Em autorização ──aprovar (alçada por VALOR, qualquer origem)──▶ A pagar ──pagar──▶ Paga
 *        │  ▲                                                        │
 *     devolver  reenviar                                        (sem pagamento)
 *        ▼  │                                                        ▼
 *   Aguardando informações                                   cancelar ▶ Cancelada
 *
 * Nascem JÁ AUTORIZADAS (autorização dispensada, com o motivo gravado) a folha
 * de pagamento e as parcelas ordinárias fixas de contrato — aprovadas na
 * assinatura. Compra paga em dinheiro sai do caixa no ato: ao ser autorizada,
 * a ordem é dada como paga pelo caixa (débito no centro de custo do caixa).
 * Paga com estorno do banco regride para Aguardando informações e volta pela
 * correção dos dados de pagamento (lib/db/ordens-estorno.ts).
 * Toda transição fica na trilha `ordens_pagamento_eventos`.
 */

export const SITUACAO_EM_AUTORIZACAO = "Em autorização"
export const SITUACAO_A_PAGAR = "A pagar"
export const SITUACAO_AGUARDANDO = "Aguardando informações"
/**
 * Parcela RECORRENTE de contrato: fica no contrato até o fornecedor mandar a
 * nota da competência; com o documento, segue para a autorização (ou nasce
 * "A pagar", quando é a parcela fixa já aprovada no contrato).
 */
export const SITUACAO_AGUARDANDO_DOCUMENTO = "Aguardando documento fiscal"
export const SITUACAO_CANCELADA = "Cancelada"
/** Ainda não autorizadas — podem ser excluídas pelo contrato. */
export const SITUACOES_NAO_AUTORIZADAS = [
  SITUACAO_AGUARDANDO_DOCUMENTO,
  SITUACAO_EM_AUTORIZACAO,
  SITUACAO_AGUARDANDO,
]
/**
 * Só estas podem receber o registro de pagamento. "Processando": autorizada e
 * já em pagamento pelo Financeiro, à espera do comprovante.
 */
export const SITUACOES_PAGAVEIS = [SITUACAO_A_PAGAR, SITUACAO_PROCESSANDO]
/** Encerradas: não se corrige nem se cancela. */
export const SITUACOES_ENCERRADAS = ["Paga", "Cancelada", "Estornado"]

export const MOTIVO_DISPENSA_FOLHA =
  "Autorização dispensada: folha de pagamento."

export function motivoDispensaContrato(codigo: string | null): string {
  return `Autorização dispensada: parcela ordinária de valor fixo prevista no contrato${
    codigo ? ` ${codigo}` : ""
  }, aprovado na assinatura.`
}

/**
 * Campos de autorização de uma ordem NOVA. Com `dispensa`, ela nasce "A pagar"
 * e o motivo fica registrado; sem, nasce "Em autorização" para a alçada.
 */
export function camposAutorizacaoInicial(dispensa: string | null) {
  if (!dispensa) return { situacao: SITUACAO_EM_AUTORIZACAO }
  return {
    situacao: SITUACAO_A_PAGAR,
    autorizacao_esta_autorizado: true,
    autorizacao_data: hojeSP(),
    autorizacao_observacao: dispensa,
    autorizacao_dispensada: true,
    autorizacao_dispensa_motivo: dispensa,
  }
}

/**
 * Usuário logado para a trilha — ou null fora de uma requisição do painel
 * (rotina agendada, script, portal do hotel): a trilha nunca derruba a origem.
 */
export async function usuarioDaTrilha(): Promise<string | null> {
  try {
    return (await getSessaoPainel())?.usuario.id ?? null
  } catch {
    return null
  }
}

// ── Trilha ──────────────────────────────────────────────────────────────────

export type TipoEvento =
  | "criada"
  | "verificada"
  | "autorizacao_dispensada"
  | "autorizada"
  | "devolvida"
  | "reenviada"
  | "paga"
  | "pagamento_removido"
  | "conciliada"
  | "em_remessa"
  | "remessa_rejeitada"
  | "remessa_cancelada"
  | "corrigida"
  | "cancelada"
  | "estornada"
  | "estorno_corrigido"
  | "documento_fiscal"
  | "situacao_alterada"
  | "cancelamento_desfeito"
  | "substituida"
  | "excluida"
  | "caixa_reconhecimento"
  | "caixa_transferida"
  | "reclassificada"
  | "comprovante_enviado"
  | "comprovante_anexado"
  | "projeto_transferido"
  | "duplicidade_descartada"
  | "duplicidade_restaurada"

export const ROTULO_EVENTO: Record<TipoEvento, string> = {
  criada: "Criada",
  verificada: "Verificada pelas regras de auditoria",
  autorizacao_dispensada: "Autorização dispensada",
  autorizada: "Autorizada",
  devolvida: "Devolvida para informações",
  reenviada: "Reenviada para autorização",
  paga: "Pagamento registrado",
  pagamento_removido: "Pagamento removido",
  conciliada: "Conciliada com o extrato",
  em_remessa: "Incluída em remessa bancária",
  remessa_rejeitada: "Rejeitada pelo banco (remessa)",
  remessa_cancelada: "Remessa cancelada",
  corrigida: "Corrigida",
  cancelada: "Cancelada",
  estornada: "Pagamento estornado",
  estorno_corrigido: "Dados de pagamento corrigidos após o estorno — reenviada para autorização",
  documento_fiscal: "Documento fiscal recebido",
  situacao_alterada: "Situação alterada pelo Financeiro",
  cancelamento_desfeito: "Cancelamento desfeito pelo Financeiro",
  substituida: "Substituída — não reabre mais",
  excluida: "Excluída",
  caixa_reconhecimento: "Despesa no caixa avaliada pelo responsável da conta",
  caixa_transferida: "Despesa transferida para outra conta de caixa",
  reclassificada: "Centro de custo reclassificado pelo Financeiro",
  comprovante_enviado: "Comprovante de pagamento enviado ao fornecedor",
  comprovante_anexado: "Comprovante de pagamento anexado (distribuição de comprovantes)",
  projeto_transferido: "Despesa transferida para outro projeto",
  duplicidade_descartada: "Conferida: não é a mesma cobrança de outra ordem",
  duplicidade_restaurada: "Conferência de duplicidade desfeita",
}

/**
 * Grava eventos na trilha. Falha na trilha NUNCA desfaz a operação (só loga):
 * sem o SQL rodado, o sistema segue funcionando sem histórico.
 */
/** Eventos de ordem que mudam o conteúdo dela — a auditoria reavalia. */
const EVENTOS_QUE_REAVALIAM: TipoEvento[] = ["corrigida", "documento_fiscal", "estorno_corrigido", "reclassificada"]
/** Eventos que pagam ou desfazem o pagamento — sincronizam as retenções do RPA. */
const EVENTOS_DE_PAGAMENTO: TipoEvento[] = [
  "paga",
  "pagamento_removido",
  "estornada",
  "cancelada",
  "excluida",
  "situacao_alterada",
  "cancelamento_desfeito",
]

export async function registrarEvento(
  ordemIds: string | string[],
  tipo: TipoEvento,
  usuarioId: string | null,
  descricao: string | null,
  dados?: Record<string, unknown>
): Promise<void> {
  const ids = Array.isArray(ordemIds) ? ordemIds : [ordemIds]
  if (ids.length === 0) return
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin.from("ordens_pagamento_eventos").insert(
    ids.map((ordem_id) => ({
      emp_proprietaria_id: emp,
      ordem_id,
      tipo,
      usuario_id: usuarioId,
      descricao,
      dados: dados ?? null,
    }))
  )
  if (error && !esquemaAusente(error)) {
    console.error("registrarEvento:", error.message)
  }
  // Ordem alterada: regras e IA de novo, e os alertas passam a valer para a
  // ordem como ficou. Quem já reanalisou antes de gravar marca `reavaliada`.
  if (EVENTOS_QUE_REAVALIAM.includes(tipo) && dados?.reavaliada !== true) {
    const { reavaliarOrdens } = await import("@/lib/db/ordens-verificacao")
    await reavaliarOrdens(ids, descricao?.trim() || ROTULO_EVENTO[tipo], usuarioId).catch((e) =>
      console.error("reavaliarOrdens:", e)
    )
  }
  // Ordem de RPA paga (ou pagamento desfeito): as retenções entram (ou saem)
  // da guia do tributo na competência do pagamento.
  if (EVENTOS_DE_PAGAMENTO.includes(tipo)) {
    const { sincronizarRetencoesDasOrdens } = await import("@/lib/db/rpa-retencoes")
    await sincronizarRetencoesDasOrdens(ids).catch((e) => console.error("retenções do RPA:", e))
  }
  // Webhooks de saída (onda 5, A9): os marcos que outros sistemas querem saber.
  const eventoWebhook = ({ paga: "ordem.paga", autorizada: "ordem.autorizada", devolvida: "ordem.devolvida" } as const)[tipo as "paga" | "autorizada" | "devolvida"]
  if (eventoWebhook) {
    for (const ordem_id of ids) void emitirEvento(eventoWebhook, { ordemId: ordem_id, descricao, ...(dados ?? {}) })
  }
}

export type EventoOrdem = {
  id: string
  tipo: string
  rotulo: string
  usuario: string | null
  usuarioId: string | null
  descricao: string | null
  dados: Record<string, unknown> | null
  quando: string
}

export async function listarEventos(ordemId: string): Promise<EventoOrdem[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("ordens_pagamento_eventos")
    .select("id, tipo, usuario_id, descricao, dados, created_at")
    .eq("ordem_id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: true })
  if (error) return []
  const linhas = (data ?? []) as Record<string, unknown>[]
  const ids = [...new Set(linhas.map((l) => l.usuario_id).filter(Boolean))] as string[]
  const nomes = new Map<string, string>()
  if (ids.length) {
    const { data: us } = await admin
      .from("usuarios")
      .select("id, nome_completo, nome_guerra")
      .in("id", ids)
    for (const u of us ?? []) {
      nomes.set(String(u.id), String(u.nome_completo ?? u.nome_guerra ?? "(sem nome)"))
    }
  }
  return linhas.map((l) => ({
    id: String(l.id),
    tipo: String(l.tipo),
    rotulo: ROTULO_EVENTO[l.tipo as TipoEvento] ?? String(l.tipo),
    usuarioId: (l.usuario_id as string | null) ?? null,
    usuario: l.usuario_id ? (nomes.get(String(l.usuario_id)) ?? null) : null,
    descricao: (l.descricao as string | null) ?? null,
    dados: (l.dados as Record<string, unknown> | null) ?? null,
    quando: String(l.created_at),
  }))
}

// ── Configuração do Financeiro ──────────────────────────────────────────────

export async function obterConfigFinanceiro(): Promise<{
  disponivel: boolean
  centroCustoCaixaId: string | null
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("financeiro_config")
    .select("centro_custo_caixa_id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) return { disponivel: false, centroCustoCaixaId: null }
  return {
    disponivel: true,
    centroCustoCaixaId: (data?.centro_custo_caixa_id as string | null) ?? null,
  }
}

export async function salvarConfigFinanceiro(
  centroCustoCaixaId: string | null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("financeiro_config").upsert(
    {
      emp_proprietaria_id: await tenantAtual(),
      centro_custo_caixa_id: centroCustoCaixaId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "emp_proprietaria_id" }
  )
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/ordens-auditoria.sql.
      return { erro: "A configuração da auditoria das ordens ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  return {}
}

// ── Avaliação (alçada por valor, qualquer origem) ──────────────────────────

/**
 * Aprova (→ A pagar) ou devolve (→ Aguardando informações) uma ordem Em
 * autorização. A alçada é pelo VALOR, independente da origem, e é reconferida
 * aqui. Compra paga em dinheiro: aprovada, é dada como paga pelo caixa.
 */
export async function avaliarOrdem(
  ordemId: string,
  avaliadorId: string,
  alcada: number,
  aprovar: boolean,
  observacao: string | null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: ordem } = await admin
    .from("ordens_pagamento")
    .select("id, situacao, valor_inicial_cobranca, caixa_conta_id, processo_compra_id")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!ordem) return { erro: "Ordem não encontrada." }
  if (ordem.situacao !== SITUACAO_EM_AUTORIZACAO) {
    return { erro: "A ordem não está em autorização." }
  }
  const valor = ordem.valor_inicial_cobranca as number | null
  if (aprovar && valor === null) {
    return {
      erro: "Esta ordem não tem valor definido — corrija o valor no Financeiro antes de aprovar.",
    }
  }
  if (aprovar && !(alcada > 0 && valor !== null && valor <= alcada)) {
    return { erro: "O valor desta ordem está acima da sua alçada de aprovação." }
  }
  if (!aprovar && !observacao?.trim()) {
    return { erro: "Informe o motivo da devolução." }
  }

  const { data, error } = await admin
    .from("ordens_pagamento")
    .update({
      situacao: aprovar ? SITUACAO_A_PAGAR : SITUACAO_AGUARDANDO,
      autorizacao_esta_autorizado: aprovar,
      autorizacao_autorizador_id: avaliadorId,
      // Coluna DATE no legado — gravar o dia de SP, não o ISO UTC.
      autorizacao_data: hojeSP(),
      autorizacao_observacao: observacao,
    })
    .eq("id", ordemId)
    .eq("situacao", SITUACAO_EM_AUTORIZACAO)
    .select("id")
  if (error) return { erro: `Não foi possível salvar a avaliação: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "A ordem já foi avaliada por outra pessoa." }
  }
  await registrarEvento(
    ordemId,
    aprovar ? "autorizada" : "devolvida",
    avaliadorId,
    observacao,
    { valor, alcada }
  )
  // Aprovada por quem é o responsável do caixa debitado: reconhece a despesa
  // junto (24/11/2026). Import dinâmico: caixa-reconhecimento importa este módulo.
  if (aprovar) {
    const { reconhecerPelaAprovacao } = await import("@/lib/db/caixa-reconhecimento")
    await reconhecerPelaAprovacao(ordemId, avaliadorId).catch((e) => console.error("reconhecerPelaAprovacao:", e))
  }
  // Devolvida: quem lançou a compra é avisado, com o motivo (16/11/2026).
  if (!aprovar) {
    const { avisarOrdemDevolvida } = await import("@/lib/db/compras-ordens-devolvidas")
    avisarOrdemDevolvida(ordemId, avaliadorId)
  }

  // Só a compra em dinheiro (débito já lançado no caixa) fecha como paga na
  // autorização. Parcela de contrato com caixa ainda não tirou o dinheiro:
  // segue "A pagar" e o caixa é debitado quando o pagamento for registrado.
  if (aprovar && ordem.caixa_conta_id && (await caixaJaDebitado(ordemId))) {
    await pagarPeloCaixa(ordemId, valor as number, String(ordem.caixa_conta_id), ordem.processo_compra_id as string | null)
  }
  // Compra no cartão de crédito: autorizada, fica "Na fatura".
  if (aprovar) await assentarSeDeFatura(ordemId)
  return {}
}

async function assentarSeDeFatura(ordemId: string): Promise<void> {
  const { assentarNaFatura } = await import("@/lib/db/cartao-faturas")
  await assentarNaFatura(ordemId).catch((e) => console.error("assentarNaFatura:", e))
}

/** Compra de fatura de cartão já FECHADA: mexer nela desacerta a fatura gerada. */
export async function bloqueioDaFatura(ordemId: string): Promise<string | null> {
  const { faturaDaOrdemFechada } = await import("@/lib/db/cartao-faturas")
  return (await faturaDaOrdemFechada(ordemId).catch(() => false))
    ? "Esta compra está numa fatura de cartão já fechada — a ordem da fatura já a inclui."
    : null
}

/** A ordem já tem débito confirmado em alguma conta de caixa? */
export async function caixaJaDebitado(ordemId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("caixa_movimentacoes")
    .select("id")
    .eq("ordem_pagamento_id", ordemId)
    .eq("situacao", "confirmada")
    .limit(1)
  return (data ?? []).length > 0
}

/**
 * Compra em dinheiro: o valor já saiu do caixa quando a compra foi lançada.
 * Autorizada, a ordem fecha como paga pelo caixa — nada sai do banco.
 */
async function pagarPeloCaixa(
  ordemId: string,
  valor: number,
  caixaId: string,
  processoId: string | null
): Promise<void> {
  const admin = await createAdminClient()
  const [{ centroCustoCaixaId }, processo, caixa] = await Promise.all([
    obterConfigFinanceiro(),
    processoId
      ? admin
          .from("compras_solicitacoes")
          .select("compra_data, comprado_por_id")
          .eq("id", processoId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin.from("caixa_contas").select("nome").eq("id", caixaId).maybeSingle(),
  ])
  const p = processo.data as { compra_data?: string | null; comprado_por_id?: string | null } | null
  const dataPagamento = p?.compra_data ?? hojeSP()
  // Compra de um mês já fechado para a contabilidade: o dinheiro já saiu do
  // caixa, mas a ordem não entra paga no mês fechado — fica "A pagar" e o
  // Financeiro registra o pagamento depois de reabrir o mês (o caixa não é
  // debitado de novo).
  const { travaDoMesFechado } = await import("@/lib/db/meses-fechados")
  const travaMes = await travaDoMesFechado([dataPagamento], "registrar o pagamento")
  if (travaMes) {
    await registrarEvento(ordemId, "situacao_alterada", null, `Não foi dada como paga pelo caixa "${caixa.data?.nome ?? "—"}": ${travaMes}`, {
      caixa_conta_id: caixaId,
      data_pagamento: dataPagamento,
    })
    return
  }
  const { error } = await admin
    .from("ordens_pagamento")
    .update({
      situacao: "Paga",
      valor_pago: valor,
      data_pagamento: dataPagamento,
      pagador_id: p?.comprado_por_id ?? null,
      centro_custo_receita_id: centroCustoCaixaId,
    })
    .eq("id", ordemId)
  if (error) {
    console.error("pagarPeloCaixa:", error.message)
    return
  }
  await registrarEvento(
    ordemId,
    "paga",
    null,
    `Paga em dinheiro pelo caixa "${caixa.data?.nome ?? "—"}" no ato da compra.`,
    { valor_pago: valor, data_pagamento: dataPagamento, caixa_conta_id: caixaId }
  )
}

/** Devolvida → volta para a fila de autorização, com o que foi complementado. */
export async function reenviarParaAutorizacao(
  ordemId: string,
  usuarioId: string,
  observacao: string
): Promise<{ erro?: string }> {
  if (!observacao.trim()) return { erro: "Diga o que foi complementado ou corrigido." }
  const admin = await createAdminClient()
  // Estornada: volta pela correção dos dados de pagamento, não por aqui.
  const { data: pendente } = await admin
    .from("ordens_pagamento_estornos")
    .select("id")
    .eq("ordem_id", ordemId)
    .is("resolvido_em", null)
    .maybeSingle()
  if (pendente) {
    return {
      erro: "O pagamento desta ordem foi estornado — confira os dados de pagamento pela tela do estorno, que reenvia para autorização.",
    }
  }
  const { data, error } = await admin
    .from("ordens_pagamento")
    .update({
      situacao: SITUACAO_EM_AUTORIZACAO,
      autorizacao_esta_autorizado: false,
      autorizacao_autorizador_id: null,
      autorizacao_data: null,
      autorizacao_observacao: null,
    })
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", SITUACAO_AGUARDANDO)
    .select("id")
  if (error) return { erro: `Não foi possível reenviar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "A ordem não está aguardando informações." }
  }
  await registrarEvento(ordemId, "reenviada", usuarioId, observacao)
  return {}
}

/**
 * Cancela uma ordem ainda não paga. Compra em dinheiro: o débito do caixa é
 * cancelado junto (o saldo volta). Ordem de custeio: o custeio reflete o
 * cancelamento (ver refletirOrdemNoCusteio) — exceto quando é o próprio
 * custeio que está cancelando as suas ordens.
 */
export async function cancelarOrdem(
  ordemId: string,
  usuarioId: string,
  motivo: string,
  opcoes: { semRefletirNoCusteio?: boolean } = {}
): Promise<{ erro?: string }> {
  if (!motivo.trim()) return { erro: "Informe o motivo do cancelamento." }
  const admin = await createAdminClient()
  const { data: ordem } = await admin
    .from("ordens_pagamento")
    .select("id, situacao, caixa_conta_id")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!ordem) return { erro: "Ordem não encontrada." }
  if (SITUACOES_ENCERRADAS.includes(String(ordem.situacao))) {
    return {
      erro:
        ordem.situacao === "Paga"
          ? "A ordem está paga — remova o registro de pagamento antes de cancelar."
          : "A ordem já está encerrada.",
    }
  }
  const travaFatura = await bloqueioDaFatura(ordemId)
  if (travaFatura) return { erro: `${travaFatura} Não é possível cancelá-la.` }
  const { error } = await admin
    .from("ordens_pagamento")
    .update({
      situacao: "Cancelada",
      cancelamento_motivo: motivo,
      cancelado_em: new Date().toISOString(),
      cancelado_por_id: usuarioId,
    })
    .eq("id", ordemId)
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/ordens-auditoria.sql.
      return { erro: "O cancelamento de ordens ainda não está ativado nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  }
  let caixaEstornado = false
  if (ordem.caixa_conta_id) {
    const { data: movs } = await admin
      .from("caixa_movimentacoes")
      .update({ situacao: "cancelada" })
      .eq("ordem_pagamento_id", ordemId)
      .eq("situacao", "confirmada")
      .select("id")
    caixaEstornado = (movs ?? []).length > 0
  }
  // Estorno pendente se encerra com a ordem (ninguém mais precisa corrigir).
  await admin
    .from("ordens_pagamento_estornos")
    .update({
      resolvido_em: new Date().toISOString(),
      resolvido_por_id: usuarioId,
      resolucao: `Ordem cancelada: ${motivo}`,
    })
    .eq("ordem_id", ordemId)
    .is("resolvido_em", null)
  await registrarEvento(ordemId, "cancelada", usuarioId, motivo, {
    situacao_anterior: ordem.situacao,
    ...(caixaEstornado ? { debito_do_caixa: "cancelado" } : {}),
  })
  // Crédito de compra cancelada abatido nesta ordem volta ao saldo.
  // Import dinâmico: compras-cancelamento.ts importa deste módulo.
  await (await import("@/lib/db/compras-cancelamento"))
    .desfazerUsosDaOrdem(ordemId, `Ordem cancelada: ${motivo}`)
    .catch((e) => console.error("desfazerUsosDaOrdem:", e instanceof Error ? e.message : e))
  if (!opcoes.semRefletirNoCusteio) {
    // Import dinâmico: custeio.ts importa deste módulo.
    const { refletirOrdemNoCusteio } = await import("@/lib/db/custeio")
    await refletirOrdemNoCusteio(ordemId, usuarioId, motivo)
  }
  return {}
}

export type CorrecaoOrdem = {
  descricao: string | null
  valor: number | null
  vencimento: string | null
  /** Ausente = não mexe; a troca do centro é pela reclassificação (ordens-reclassificacao.ts). */
  centroCustoDespesaId?: string | null
  formaPagamento: string | null
  /** Conta/chave do favorecido escolhida (Pix/TED). Ausente = a do cadastro. */
  dadosBancariosId?: string | null
}

/**
 * Valor que quem autorizou aprovou (24/11/2026): o do evento "autorizada" mais
 * recente (a avaliação grava o valor) ou, sem ele, o valor de antes da primeira
 * correção de valor feita depois desse marco. Sem nada disso, o valor atual.
 * Aprovado 100, corrigido para 80 e depois para 95: a referência segue 100.
 */
async function valorAprovadoDaOrdem(ordemId: string, valorAtual: number): Promise<number> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("ordens_pagamento_eventos")
    .select("tipo, dados, created_at")
    .eq("ordem_id", ordemId)
    .in("tipo", ["autorizada", "autorizacao_dispensada", "corrigida"])
    .order("created_at", { ascending: true })
    .range(0, 999)
  const eventos = (data ?? []) as { tipo: string; dados: Record<string, unknown> | null }[]
  let marco = -1
  eventos.forEach((e, i) => {
    if (e.tipo !== "corrigida") marco = i
  })
  const doMarco = marco >= 0 ? Number(eventos[marco].dados?.valor) : NaN
  if (Number.isFinite(doMarco) && doMarco > 0) return doMarco
  for (const e of eventos.slice(marco + 1)) {
    const antes = e.tipo === "corrigida" ? e.dados?.antes : null
    if (antes && typeof antes === "object" && "valor_inicial_cobranca" in antes) {
      const v = Number((antes as Record<string, unknown>).valor_inicial_cobranca)
      if (Number.isFinite(v) && v > 0) return v
    }
  }
  return valorAtual
}

/**
 * Corrige dados de uma ordem ainda não paga, com motivo. VALOR de ordem
 * autorizada (ou dispensada): para MENOS (ou até o que foi aprovado) a
 * autorização se mantém — quem aprovou R$ 100 aprovaria R$ 80; para MAIS do
 * que foi aprovado, a ordem volta para autorização (24/11/2026). A correção
 * de valor chega à compra de origem. Ordem de RPA não muda o valor por aqui:
 * é o líquido do recibo.
 */
export async function corrigirOrdem(
  ordemId: string,
  usuarioId: string,
  nova: CorrecaoOrdem,
  motivo: string
): Promise<{ erro?: string; voltouParaAutorizacao?: boolean; autorizacaoMantida?: boolean }> {
  if (!motivo.trim()) return { erro: "Informe o motivo da correção." }
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("ordens_pagamento")
    .select(
      "id, situacao, tipo, descricao, valor_inicial_cobranca, vencimento, centro_custo_despesa_id, forma_pagamento, autorizacao_esta_autorizado, caixa_conta_id, dados_bancarios_id, pix_codigo, fornecedor_id, beneficiario_fornecedor_id, beneficiario_usuario_id, beneficiario_nome_avulso, processo_compra_id, fornecimento_id, custeio_id"
    )
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!o) return { erro: "Ordem não encontrada." }
  if (SITUACOES_ENCERRADAS.includes(String(o.situacao))) {
    return { erro: "Ordem paga ou encerrada não pode ser corrigida." }
  }
  if (nova.valor !== null && !(nova.valor > 0)) return { erro: "Valor inválido." }
  // Ano digitado errado (2025 ou 2062 no lugar de 2026): não entra — mais de
  // 180 dias atrás ou mais de 5 anos à frente (17/11/2026; antes aceitava o
  // ano anterior inteiro). A ordem antiga com vencimento de anos atrás
  // continua podendo ser corrigida para perto de hoje.
  if (nova.vencimento && nova.vencimento !== o.vencimento) {
    const suspeito = vencimentoComAnoSuspeito(String(nova.vencimento), hojeSP())
    if (suspeito) return { erro: suspeito }
  }

  const antes: Record<string, unknown> = {}
  const depois: Record<string, unknown> = {}
  const mudancas: Record<string, unknown> = {}
  const campo = (coluna: string, atual: unknown, novo: unknown) => {
    if ((atual ?? null) === (novo ?? null)) return
    antes[coluna] = atual ?? null
    depois[coluna] = novo ?? null
    mudancas[coluna] = novo ?? null
  }
  campo("descricao", o.descricao, nova.descricao)
  campo("valor_inicial_cobranca", o.valor_inicial_cobranca === null ? null : Number(o.valor_inicial_cobranca), nova.valor)
  campo("vencimento", o.vencimento, nova.vencimento)
  if (nova.centroCustoDespesaId !== undefined) {
    campo("centro_custo_despesa_id", o.centro_custo_despesa_id, nova.centroCustoDespesaId)
  }
  campo("forma_pagamento", o.forma_pagamento, nova.formaPagamento)
  // Conta escolhida na correção: só vale se é do favorecido e serve à forma.
  let contaEscolhida: string | null = null
  if (nova.dadosBancariosId) {
    const { contasDoFavorecido, destinoDaForma } = await import("@/lib/db/ordens-destino")
    const destino = destinoDaForma(nova.formaPagamento ?? o.forma_pagamento)
    const conta = (await contasDoFavorecido(o)).find((c) => c.id === nova.dadosBancariosId)
    if (!destino || !conta || !(destino === "pix" ? conta.pix : conta.ted)) {
      return { erro: "A conta escolhida não é do favorecido ou não serve a esta forma de pagamento. Escolha outra." }
    }
    contaEscolhida = conta.id
    campo("dados_bancarios_id", o.dados_bancarios_id, contaEscolhida)
  }
  if (Object.keys(mudancas).length === 0) return { erro: "Nada foi alterado." }

  if ("forma_pagamento" in mudancas && !nova.formaPagamento) {
    return { erro: "Toda ordem precisa de forma de pagamento — escolha uma." }
  }
  // Conta do cadastro que passa a valer na ordem (a remessa paga nela).
  let dadoDaForma: string | null = null
  if ("forma_pagamento" in mudancas && !contaEscolhida) {
    // Trocar para Pix/TED exige a conta do favorecido registrada (ordens-destino.ts).
    const { dadoDoCadastroPara, faltaDestinoBancario } = await import("@/lib/db/ordens-destino")
    const semDestino = await faltaDestinoBancario([{ ...o, forma_pagamento: nova.formaPagamento }])
    if (semDestino) return { erro: semDestino }
    if (!o.pix_codigo) dadoDaForma = await dadoDoCadastroPara(o, nova.formaPagamento)
  }

  const mudouValor = "valor_inicial_cobranca" in mudancas
  if (mudouValor) {
    const travaFatura = await bloqueioDaFatura(ordemId)
    if (travaFatura) return { erro: `${travaFatura} O valor não pode mudar.` }
  }
  if (mudouValor && o.caixa_conta_id) {
    return {
      erro: "Compra paga em dinheiro: o valor saiu do caixa — corrija pelo cancelamento e novo lançamento.",
    }
  }
  if (mudouValor) {
    const { data: recibo } = await admin.from("compras_rpa").select("numero").eq("ordem_pagamento_id", ordemId).limit(1).maybeSingle()
    if (o.tipo === TIPO_ORDEM_RPA || recibo) {
      return {
        erro: `O valor desta ordem é o líquido do RPA${recibo?.numero ? ` nº ${recibo.numero}` : ""} — o valor não muda aqui, para o recibo e as retenções baterem com o pagamento. Se o recibo está errado e ainda não foi assinado: exclua o RPA e emita de novo (com a ordem já autorizada, cancele-a antes).`,
      }
    }
  }
  const autorizada = o.autorizacao_esta_autorizado === true || o.situacao === SITUACAO_A_PAGAR
  const valorAnterior = o.valor_inicial_cobranca === null ? null : Number(o.valor_inicial_cobranca)
  const aprovado =
    mudouValor && autorizada && valorAnterior !== null ? await valorAprovadoDaOrdem(ordemId, valorAnterior) : null
  // Sem valor aprovado conhecido (ordem sem valor), qualquer mudança reautoriza.
  const voltou = mudouValor && autorizada && (aprovado === null || (nova.valor as number) > aprovado)
  const mantida = mudouValor && autorizada && !voltou
  const { error } = await admin
    .from("ordens_pagamento")
    .update({
      ...mudancas,
      ...(dadoDaForma && dadoDaForma !== o.dados_bancarios_id ? { dados_bancarios_id: dadoDaForma } : {}),
      ...(voltou
        ? {
            situacao: SITUACAO_EM_AUTORIZACAO,
            autorizacao_esta_autorizado: false,
            autorizacao_autorizador_id: null,
            autorizacao_data: null,
            autorizacao_observacao: null,
            autorizacao_dispensada: false,
            autorizacao_dispensa_motivo: null,
          }
        : {}),
    })
    .eq("id", ordemId)
  if (error) return { erro: `Não foi possível corrigir: ${mensagemErro(error)}` }
  const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  const sobreAutorizacao = mantida
    ? ` Autorização mantida: ${brl(nova.valor as number)} não passa dos ${brl(aprovado as number)} aprovados.`
    : voltou && aprovado !== null
      ? ` Voltou para autorização: ${brl(nova.valor as number)} passa dos ${brl(aprovado)} aprovados.`
      : ""
  const motivoLimpo = motivo.trim()
  const comPonto = sobreAutorizacao && !/[.!?]$/.test(motivoLimpo) ? `${motivoLimpo}.` : motivoLimpo
  await registrarEvento(ordemId, "corrigida", usuarioId, `${comPonto}${sobreAutorizacao}`, {
    antes,
    depois,
    ...(voltou ? { voltou_para_autorizacao: true, valor_aprovado: aprovado } : {}),
    ...(mantida ? { autorizacao_mantida: true, valor_aprovado: aprovado } : {}),
  })
  // O valor certo chega à compra (indicadores de Aquisição). Import dinâmico:
  // compras-ajustes importa este módulo.
  if (mudouValor && o.processo_compra_id && valorAnterior !== null) {
    const { refletirValorDaOrdemNaCompra } = await import("@/lib/db/compras-ajustes")
    await refletirValorDaOrdemNaCompra({
      processoId: String(o.processo_compra_id),
      fornecimentoId: (o.fornecimento_id as string | null) ?? null,
      antes: valorAnterior,
      depois: nova.valor as number,
    }).catch((e) => console.error("refletirValorDaOrdemNaCompra:", e))
  }
  return { voltouParaAutorizacao: voltou, autorizacaoMantida: mantida }
}

/**
 * Ordem cancelada de fatura de hospedagem cujas reservas já entraram noutra
 * fatura não volta a valer: pagaria as mesmas reservas duas vezes. Refaturar
 * deixa a fatura antiga sem reservas (faturarServicos).
 */
async function bloqueioDaHospedagem(ordemId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data: faturas, error } = await admin
    .from("hospedagem_fatura")
    .select("*")
    .eq("ordem_pagamento_id", ordemId)
  if (error) return esquemaAusente(error) ? null : mensagemErro(error)
  if (!faturas?.length) return null
  // Fatura do mês da demanda garantida (sem reservas): só bloqueia se o mesmo
  // mês do hotel já tem outra fatura cuja ordem vale.
  const garantida = faturas.find((f) => f.garantida_mes)
  if (garantida) {
    const { data: irmas, error: erroIrmas } = await admin
      .from("hospedagem_fatura")
      .select("ordem_pagamento_id")
      .eq("hotel_id", String(garantida.hotel_id))
      .eq("garantida_mes", String(garantida.garantida_mes))
      .neq("id", String(garantida.id))
    if (erroIrmas) return mensagemErro(erroIrmas)
    const outras = (irmas ?? []).map((f) => String(f.ordem_pagamento_id ?? "")).filter(Boolean)
    if (!outras.length) return null
    const { data: ordens } = await admin.from("ordens_pagamento").select("situacao").in("id", outras)
    return (ordens ?? []).some((o) => o.situacao !== "Cancelada")
      ? "Este mês da demanda garantida já foi faturado de novo: reabrir esta ordem pagaria duas vezes. Use a ordem da fatura nova."
      : null
  }
  const { count, error: erroServicos } = await admin
    .from("hospedagem_servico")
    .select("id", { count: "exact", head: true })
    .in("fatura_id", faturas.map((f) => f.id))
  if (erroServicos) return mensagemErro(erroServicos)
  return (count ?? 0) > 0
    ? null
    : "As reservas desta fatura de hospedagem foram liberadas e faturadas de novo: reabrir esta ordem pagaria duas vezes. Use a ordem da fatura nova."
}

/**
 * Ordem cancelada que já foi substituída não volta a valer (pagaria duas
 * vezes): reembolso jurídico aprovado de novo, ou fatura de viagens desfeita,
 * com os itens livres para outra fatura. Só o evento liga a ordem antiga à
 * origem (a substituição troca ou apaga o vínculo), e ele só vale se o
 * vínculo mudou mesmo.
 */
async function bloqueioDaSubstituida(ordemId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data: eventos, error } = await admin
    .from("ordens_pagamento_eventos")
    .select("dados")
    .eq("ordem_id", ordemId)
    .eq("tipo", "substituida")
  if (error) return esquemaAusente(error) ? null : mensagemErro(error)
  const idsDe = (campo: string) =>
    (eventos ?? [])
      .map((e) => (e.dados as Record<string, unknown> | null)?.[campo])
      .filter((v): v is string => typeof v === "string")
  const reembolsoIds = idsDe("juridico_reembolso_id")
  if (reembolsoIds.length) {
    const { data: reembolsos, error: erroReembolsos } = await admin
      .from("juridico_reembolsos")
      .select("id, ordem_pagamento_id")
      .in("id", reembolsoIds)
    if (erroReembolsos) return mensagemErro(erroReembolsos)
    if ((reembolsos ?? []).some((r) => r.ordem_pagamento_id !== ordemId)) {
      return "Este reembolso jurídico foi aprovado de novo e já tem outra ordem: reabrir esta pagaria duas vezes. Use a ordem nova."
    }
  }
  if (idsDe("viagens_fatura_id").length) {
    // Desfeita, a fatura perde a ordem e some; desistiu no meio, o vínculo volta.
    const { data: fatura, error: erroFatura } = await admin
      .from("viagens_faturas")
      .select("id")
      .eq("ordem_pagamento_id", ordemId)
      .limit(1)
    if (erroFatura) return mensagemErro(erroFatura)
    if (!fatura?.length) {
      return "A fatura de viagens desta ordem foi desfeita e os itens foram liberados: reabrir esta ordem pagaria duas vezes. Lance a fatura de novo em Viagens."
    }
  }
  return null
}

/** null quando a ordem segue cancelada e não paga; senão, o motivo para recusar. */
export async function ordemSegueCancelada(ordemId: string, recusa: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("ordens_pagamento")
    .select("situacao, pago")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) return mensagemErro(error)
  return data && data.situacao === SITUACAO_CANCELADA && data.pago !== true ? null : recusa
}

/**
 * Marca, na trilha da ordem cancelada, o que a substituiu: é o que impede que
 * ela reabra (bloqueioDaSubstituida). Grava ANTES da troca do vínculo, e falha
 * aqui interrompe a substituição — por isso não usa registrarEvento.
 */
export async function marcarSubstituida(
  ordemId: string,
  usuarioId: string | null,
  descricao: string,
  dados: Record<string, unknown>
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("ordens_pagamento_eventos").insert({
    emp_proprietaria_id: await tenantAtual(),
    ordem_id: ordemId,
    tipo: "substituida",
    usuario_id: usuarioId,
    descricao,
    dados,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

/**
 * Troca MANUAL de situação de uma ordem ainda não paga, pelo Financeiro, com
 * motivo (opcional de "A pagar" para "Processando" — ver motivoOpcional). Cada destino ajusta os campos de autorização do jeito que a
 * transição normal faria (ver DESTINOS_SITUACAO): "A pagar" vale como
 * autorizada por quem trocou; "Em autorização" e "Aguardando documento
 * fiscal" desfazem a autorização; "Aguardando informações" é a devolução.
 * Paga e Cancelada têm caminho próprio (remover pagamento / cancelar).
 */
export async function alterarSituacaoOrdem(
  ordemId: string,
  usuarioId: string,
  nova: string,
  motivo: string
): Promise<{ erro?: string }> {
  const destino = DESTINOS_SITUACAO.find((d) => d.valor === nova)
  if (!destino) return { erro: "Situação de destino inválida." }
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("ordens_pagamento")
    .select(
      "id, situacao, contrato_id, caixa_conta_id, processo_compra_id, valor_inicial_cobranca, autorizacao_esta_autorizado, " +
        "autorizacao_autorizador_id, autorizacao_data, autorizacao_observacao, autorizacao_dispensada, autorizacao_dispensa_motivo, " +
        "cancelamento_motivo, cancelado_em, cancelado_por_id"
    )
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle<Record<string, unknown>>()
  if (!o) return { erro: "Ordem não encontrada." }
  const atual = String(o.situacao ?? "")
  // "A pagar" já é autorizada (há ordens antigas sem a marca).
  const autorizada = o.autorizacao_esta_autorizado === true || atual === SITUACAO_A_PAGAR
  if (atual === nova) return { erro: `A ordem já está "${nova}".` }
  if (!motivo.trim() && !motivoOpcional(atual, nova)) return { erro: "Informe o motivo da troca de situação." }
  // Cancelada pode voltar ao fluxo (16/10/2026): o Financeiro escolhe a
  // situação. O débito de caixa cancelado junto NÃO volta — se a ordem for
  // paga em dinheiro de novo, o pagamento debita o caixa outra vez.
  const reabrindo = atual === SITUACAO_CANCELADA
  if (SITUACOES_ENCERRADAS.includes(atual) && !reabrindo) {
    return {
      erro:
        atual === "Paga"
          ? "A ordem está paga — remova o registro de pagamento para ela voltar à fila."
          : "A ordem está encerrada e não muda mais de situação.",
    }
  }
  if (atual === SITUACAO_NA_FATURA) {
    const travaFatura = await bloqueioDaFatura(ordemId)
    if (travaFatura) return { erro: travaFatura }
  }
  if (reabrindo) {
    const travaHospedagem = await bloqueioDaHospedagem(ordemId)
    if (travaHospedagem) return { erro: travaHospedagem }
    const travaSubstituida = await bloqueioDaSubstituida(ordemId)
    if (travaSubstituida) return { erro: travaSubstituida }
  }
  if (destino.exigeContrato && !o.contrato_id) {
    return { erro: "Só ordens geradas por contrato podem voltar a aguardar o documento fiscal." }
  }
  if (destino.exigeAutorizada && !autorizada) {
    return { erro: "Só ordem autorizada pode ir para \"Processando\" — autorize-a antes." }
  }
  // Processando ⇄ A pagar: a ordem segue autorizada; muda só a situação.
  const soSituacao =
    nova === SITUACAO_PROCESSANDO || (atual === SITUACAO_PROCESSANDO && nova === SITUACAO_A_PAGAR && autorizada)
  const { data: pendente } = await admin
    .from("ordens_pagamento_estornos")
    .select("id")
    .eq("ordem_id", ordemId)
    .is("resolvido_em", null)
    .maybeSingle()
  if (pendente) {
    return {
      erro: "O pagamento desta ordem foi estornado — confira os dados de pagamento pela tela do estorno, que reenvia para autorização.",
    }
  }

  const limpaAutorizacao = {
    autorizacao_esta_autorizado: false,
    autorizacao_autorizador_id: null,
    autorizacao_data: null,
    autorizacao_observacao: null,
    autorizacao_dispensada: false,
    autorizacao_dispensa_motivo: null,
  }
  const campos: Record<string, unknown> = soSituacao
    ? { situacao: nova }
    : nova === SITUACAO_A_PAGAR
      ? {
          situacao: nova,
          autorizacao_esta_autorizado: true,
          autorizacao_autorizador_id: usuarioId,
          autorizacao_data: hojeSP(),
          autorizacao_observacao: motivo,
          autorizacao_dispensada: false,
          autorizacao_dispensa_motivo: null,
        }
      : nova === SITUACAO_AGUARDANDO
        ? {
            situacao: nova,
            autorizacao_esta_autorizado: false,
            autorizacao_autorizador_id: usuarioId,
            autorizacao_data: hojeSP(),
            autorizacao_observacao: motivo,
          }
        : { situacao: nova, ...limpaAutorizacao }
  if (reabrindo) {
    Object.assign(campos, { cancelamento_motivo: null, cancelado_em: null, cancelado_por_id: null })
  }

  // A situação no filtro evita sobrescrever uma mudança feita por outra pessoa.
  const { data, error } = await admin
    .from("ordens_pagamento")
    .update(campos)
    .eq("id", ordemId)
    .eq("situacao", atual)
    .select("id")
  if (error) return { erro: `Não foi possível trocar a situação: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "A ordem mudou de situação enquanto você editava — recarregue a página." }
  }
  if (reabrindo) {
    // Substituída enquanto reabria: confere depois de gravar (quem substitui
    // também confere) e devolve a ordem como estava.
    const travaSubstituida = await bloqueioDaSubstituida(ordemId)
    if (travaSubstituida) {
      const { error: erroVolta } = await admin
        .from("ordens_pagamento")
        .update(Object.fromEntries(Object.keys(campos).map((c) => [c, o[c] ?? null])))
        .eq("id", ordemId)
        .eq("situacao", nova)
      if (erroVolta) console.error("alterarSituacaoOrdem: ordem reaberta não voltou a Cancelada", ordemId, erroVolta)
      return { erro: erroVolta ? `${travaSubstituida} Esta ordem ficou reaberta: cancele-a.` : travaSubstituida }
    }
  }
  await registrarEvento(
    ordemId,
    reabrindo ? "cancelamento_desfeito" : "situacao_alterada",
    usuarioId,
    motivo.trim() || null,
    { de: atual, para: nova }
  )
  if (reabrindo) {
    // Custeio cancelado junto com as ordens volta a autorizado.
    const { refletirOrdemNoCusteio } = await import("@/lib/db/custeio")
    await refletirOrdemNoCusteio(ordemId, usuarioId, null)
  }
  // Autorizada ou devolvida à mão: os mesmos marcos (e webhooks) da avaliação.
  if (soSituacao) {
    // sem novo marco de autorização
  } else if (nova === SITUACAO_A_PAGAR) {
    await registrarEvento(ordemId, "autorizada", usuarioId, `Pela troca manual de situação: ${motivo}`)
    // Compra em dinheiro já debitada no caixa fecha como paga, como na avaliação.
    const valor = o.valor_inicial_cobranca === null || o.valor_inicial_cobranca === undefined ? null : Number(o.valor_inicial_cobranca)
    if (o.caixa_conta_id && valor !== null && (await caixaJaDebitado(ordemId))) {
      await pagarPeloCaixa(ordemId, valor, String(o.caixa_conta_id), (o.processo_compra_id as string | null) ?? null)
    }
    await assentarSeDeFatura(ordemId)
  } else if (nova === SITUACAO_AGUARDANDO) {
    await registrarEvento(ordemId, "devolvida", usuarioId, `Pela troca manual de situação: ${motivo}`)
  }
  return {}
}

// ── Recorrentes de contrato e custeio (05/10/2026) ─────────────────────────

/**
 * Parcela RECORRENTE de contrato ou custeio AUTORIZADO: nasce autorizada —
 * pela autorização do contrato/custeio — e espera só o documento fiscal.
 * Com o documento no mesmo valor, segue direto para pagamento.
 */
export function camposRecorrenteAutorizada(motivo: string, autorizadorId: string | null) {
  return {
    situacao: SITUACAO_AGUARDANDO_DOCUMENTO,
    autorizacao_esta_autorizado: true,
    autorizacao_autorizador_id: autorizadorId,
    autorizacao_data: hojeSP(),
    autorizacao_observacao: motivo,
    autorizacao_dispensada: true,
    autorizacao_dispensa_motivo: motivo,
  }
}
