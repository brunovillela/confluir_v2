import "server-only"

import { rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { avisarQuemPode } from "@/lib/db/avisos"
import { texto } from "@/lib/db/comum"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * PEDIDOS DO PORTAL (revisão da Filiação, itens 32 e 34): o que o filiado pede
 * pelo portal e só a equipe pode fazer — a desfiliação (com o motivo, que
 * alimenta o churn) e a mudança de emprego (empresa, matrícula, lotação).
 * Antes eram texto livre num atendimento, sem estrutura nem fila. A equipe
 * trata pela ficha do filiado ou pela lista em Filiados › Pedidos do portal.
 */

export type TipoPedidoPortal = "desfiliacao" | "emprego"

export type DadosDesfiliacao = { motivo: string; detalhe: string | null }
export type DadosEmprego = {
  empresaId: string | null
  /** Empresa digitada quando não está na lista. */
  empresaNome: string | null
  matricula: string | null
  cargo: string | null
  lotacao: string | null
  admissao: string | null
  /** Saiu da empresa anterior em (AAAA-MM-DD), se saiu. */
  saidaAnterior: string | null
  observacao: string | null
}

export type PedidoPortal = {
  id: string
  filiacaoId: string
  nome: string | null
  tipo: TipoPedidoPortal
  dados: Record<string, unknown>
  atendimentoId: string | null
  situacao: "pendente" | "aplicado" | "arquivado"
  resolucao: string | null
  resolvidoEm: string | null
  criadoEm: string
}

const TABELA = "filiacao_solicitacoes_portal"

function paraPedido(r: Record<string, unknown>): PedidoPortal {
  const f = r.filiacao as { nome_completo?: string | null } | { nome_completo?: string | null }[] | null
  const filiacao = Array.isArray(f) ? f[0] : f
  return {
    id: String(r.id),
    filiacaoId: String(r.filiacao_id),
    nome: filiacao?.nome_completo ?? null,
    tipo: r.tipo as TipoPedidoPortal,
    dados: (r.dados as Record<string, unknown>) ?? {},
    atendimentoId: texto(r.atendimento_id),
    situacao: r.situacao as PedidoPortal["situacao"],
    resolucao: texto(r.resolucao),
    resolvidoEm: texto(r.resolvido_em),
    criadoEm: String(r.created_at),
  }
}

const SELECT = "id, filiacao_id, tipo, dados, atendimento_id, situacao, resolucao, resolvido_em, created_at, filiacao:filiacao_id(nome_completo)"

/** Resumo legível do pedido (prontuário, aviso e telas). */
export function resumoDoPedido(tipo: TipoPedidoPortal, dados: Record<string, unknown>, nomeEmpresa?: string | null): string {
  if (tipo === "desfiliacao") {
    const d = dados as Partial<DadosDesfiliacao>
    return `Desfiliação — motivo: ${rotuloMotivoDesfiliacao(d.motivo ?? null)}${d.detalhe ? ` (${d.detalhe})` : ""}`
  }
  const d = dados as Partial<DadosEmprego>
  const partes = [
    `empresa: ${nomeEmpresa ?? d.empresaNome ?? "não informada"}`,
    d.matricula ? `matrícula ${d.matricula}` : null,
    d.cargo ? `cargo ${d.cargo}` : null,
    d.lotacao ? `lotação ${d.lotacao}` : null,
    d.admissao ? `admissão em ${formatarData(d.admissao)}` : null,
    d.saidaAnterior ? `saiu da anterior em ${formatarData(d.saidaAnterior)}` : null,
    d.observacao ? `obs.: ${d.observacao}` : null,
  ].filter(Boolean)
  return `Mudança de emprego — ${partes.join("; ")}`
}

/** O pedido pendente do mesmo tipo, se houver (o portal não abre outro igual). */
export async function pedidoPendente(filiacaoId: string, tipo: TipoPedidoPortal): Promise<PedidoPortal | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .select(SELECT)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("filiacao_id", filiacaoId)
    .eq("tipo", tipo)
    .eq("situacao", "pendente")
    .order("created_at", { ascending: false })
    .limit(1)
  return data?.[0] ? paraPedido(data[0] as Record<string, unknown>) : null
}

/** Grava o pedido, anota no prontuário e avisa quem cuida da filiação. */
export async function registrarPedidoPortal(p: {
  filiacaoId: string
  tipo: TipoPedidoPortal
  dados: DadosDesfiliacao | DadosEmprego
  atendimentoId?: string | null
  nomeEmpresa?: string | null
}): Promise<{ erro?: string; id?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from(TABELA)
    .insert({
      emp_proprietaria_id: emp,
      filiacao_id: p.filiacaoId,
      tipo: p.tipo,
      dados: p.dados,
      atendimento_id: p.atendimentoId ?? null,
    })
    .select("id")
    .single()
  if (error || !data) return { erro: `Não foi possível registrar o pedido: ${mensagemErro(error)}` }
  const resumo = resumoDoPedido(p.tipo, p.dados as Record<string, unknown>, p.nomeEmpresa)
  await anotarNoProntuario({
    filiacaoId: p.filiacaoId,
    tipo: p.tipo === "desfiliacao" ? "Desfiliação" : "Atualização cadastral",
    descricao: `Pedido pelo portal: ${resumo}.`,
    usuarioId: null,
  })
  await avisarQuemPode("filiacao_gestao", [], {
    texto:
      p.tipo === "desfiliacao"
        ? "Pedido de desfiliação pelo portal: confira e inicie a desfiliação na ficha do filiado."
        : "Mudança de emprego informada pelo portal: confira e atualize o vínculo na ficha do filiado.",
    link: `/painel/filiados/${p.filiacaoId}#pedidos-portal`,
    evento: "pendencia_filiacao",
    fila: "filiacao_pedidos_portal",
    assunto: p.tipo === "desfiliacao" ? "Pedido de desfiliação pelo portal" : "Mudança de emprego pelo portal",
  }).catch(() => 0)
  return { id: String(data.id) }
}

/** Pedidos de um filiado (a ficha mostra os pendentes e os últimos tratados). */
export async function pedidosDoFiliado(filiacaoIds: string[]): Promise<PedidoPortal[]> {
  if (!filiacaoIds.length) return []
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from(TABELA)
    .select(SELECT)
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("filiacao_id", filiacaoIds)
    .order("created_at", { ascending: false })
    .limit(20)
  if (error) throw new Error(`Falha ao ler os pedidos do portal: ${mensagemErro(error)}`)
  return (data ?? []).map((r) => paraPedido(r as Record<string, unknown>))
}

/** A lista da equipe: pendentes primeiro (os mais antigos no alto). */
export async function listarPedidosPortal(situacao: "pendente" | "tratados"): Promise<PedidoPortal[]> {
  const admin = await createAdminClient()
  let q = admin.from(TABELA).select(SELECT).eq("emp_proprietaria_id", await tenantAtual())
  q = situacao === "pendente" ? q.eq("situacao", "pendente") : q.neq("situacao", "pendente")
  const { data, error } = await q.order("created_at", { ascending: situacao === "pendente" }).limit(300)
  if (error) throw new Error(`Falha ao ler os pedidos do portal: ${mensagemErro(error)}`)
  return (data ?? []).map((r) => paraPedido(r as Record<string, unknown>))
}

async function lerPedido(id: string): Promise<PedidoPortal | null> {
  const admin = await createAdminClient()
  const { data } = await admin.from(TABELA).select(SELECT).eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return data ? paraPedido(data as Record<string, unknown>) : null
}

async function fechar(id: string, situacao: "aplicado" | "arquivado", resolucao: string, usuarioId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from(TABELA)
    .update({ situacao, resolucao, resolvido_em: new Date().toISOString(), resolvido_por: usuarioId })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "pendente")
    .select("id")
  return Boolean(data?.length)
}

/**
 * Inicia a desfiliação pedida: Ativo → "Desfiliação não informada à fonte"
 * (carimbada), e o motivo do pedido vai para os vínculos abertos que ainda
 * não têm motivo — quando a saída for registrada, o churn já sabe por quê.
 */
export async function iniciarDesfiliacaoDoPedido(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const pedido = await lerPedido(id)
  if (!pedido || pedido.tipo !== "desfiliacao") return { erro: "Pedido não encontrado." }
  if (pedido.situacao !== "pendente") return { erro: "Este pedido já foi tratado." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: f } = await admin
    .from("filiacoes")
    .select("filiacao_condicao")
    .eq("id", pedido.filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (f?.filiacao_condicao !== "Ativo") {
    return { erro: `A condição atual é ${f?.filiacao_condicao ?? "—"}: só se inicia a desfiliação de quem está Ativo. Arquive o pedido ou ajuste a condição na ficha.` }
  }
  const agora = new Date().toISOString()
  const { data: mudou, error } = await admin
    .from("filiacoes")
    .update({ filiacao_condicao: "Desfiliação não informada à fonte", condicao_desde: agora })
    .eq("id", pedido.filiacaoId)
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_condicao", "Ativo")
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!mudou?.length) return { erro: "A condição mudou enquanto isso. Recarregue a página." }
  const d = pedido.dados as Partial<DadosDesfiliacao>
  if (d.motivo) {
    await admin
      .from("filiacao_vinculos")
      .update({ desfiliacao_motivo: d.motivo, ...(d.detalhe ? { desfiliacao_motivo_detalhe: d.detalhe } : {}) })
      .eq("filiado_id", pedido.filiacaoId)
      .eq("emp_proprietaria_id", emp)
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
      .is("desfiliacao_motivo", null)
  }
  await fechar(id, "aplicado", "Desfiliação iniciada (Desfiliação não informada à fonte).", usuarioId)
  await anotarNoProntuario({
    filiacaoId: pedido.filiacaoId,
    tipo: "Desfiliação",
    descricao: `Desfiliação iniciada pelo pedido do portal de ${formatarData(pedido.criadoEm)} (motivo: ${rotuloMotivoDesfiliacao(d.motivo ?? null)}): Ativo → Desfiliação não informada à fonte.`,
    usuarioId,
  })
  invalidarCachesDaFiliacao()
  return {}
}

/** Marca o pedido como tratado (aplicado à mão) ou arquivado, com a anotação. */
export async function concluirPedido(
  id: string,
  situacao: "aplicado" | "arquivado",
  resolucao: string,
  usuarioId: string
): Promise<{ erro?: string; filiacaoId?: string }> {
  const pedido = await lerPedido(id)
  if (!pedido) return { erro: "Pedido não encontrado." }
  if (!(await fechar(id, situacao, resolucao, usuarioId))) return { erro: "Este pedido já foi tratado." }
  await anotarNoProntuario({
    filiacaoId: pedido.filiacaoId,
    tipo: pedido.tipo === "desfiliacao" ? "Desfiliação" : "Atualização cadastral",
    descricao: `Pedido do portal de ${formatarData(pedido.criadoEm)} ${situacao === "aplicado" ? "tratado" : "arquivado"}: ${resolucao}`,
    usuarioId,
  })
  return { filiacaoId: pedido.filiacaoId }
}
