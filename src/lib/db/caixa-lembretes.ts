import "server-only"

import type { LembreteCaixa } from "@/lib/caixa-lembretes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Lembretes de quem pegou dinheiro do caixa. PESSOAL: toda leitura e gravação
 * leva o usuário da sessão no filtro; só Meu caixa e o cartão do Painel leem.
 */

/** Em aberto (todos) e os últimos 30 devolvidos. */
export async function lembretesDoUsuario(
  usuarioId: string
): Promise<{ abertos: LembreteCaixa[]; devolvidos: LembreteCaixa[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const base = () =>
    admin
      .from("caixa_lembretes")
      .select("id, nome, valor, entregue_em, observacao, devolvido_em")
      .eq("emp_proprietaria_id", emp)
      .eq("usuario_id", usuarioId)
  const [abertos, devolvidos] = await Promise.all([
    base().is("devolvido_em", null).order("entregue_em").order("created_at"),
    base().not("devolvido_em", "is", null).order("devolvido_em", { ascending: false }).limit(30),
  ])
  const erro = abertos.error ?? devolvidos.error
  if (erro) throw erro
  const converter = (l: Record<string, unknown>): LembreteCaixa => ({
    id: String(l.id),
    nome: String(l.nome),
    valor: Number(l.valor),
    entregueEm: String(l.entregue_em),
    observacao: (l.observacao as string | null) ?? null,
    devolvidoEm: (l.devolvido_em as string | null) ?? null,
  })
  return { abertos: (abertos.data ?? []).map(converter), devolvidos: (devolvidos.data ?? []).map(converter) }
}

/** Só os valores em aberto (cartão Meu caixa do Painel, do próprio usuário). */
export async function lembretesAbertos(usuarioId: string): Promise<{ valor: number }[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("caixa_lembretes")
    .select("valor")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("usuario_id", usuarioId)
    .is("devolvido_em", null)
  if (error) throw error
  return (data ?? []).map((l) => ({ valor: Number(l.valor) }))
}

type DadosLembrete = { nome: string; valor: number; entregue_em: string; observacao: string | null }

export async function gravarLembrete(usuarioId: string, id: string | null, dados: DadosLembrete) {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  if (!id) {
    const { error } = await admin
      .from("caixa_lembretes")
      .insert({ ...dados, usuario_id: usuarioId, emp_proprietaria_id: emp })
    return { error, achou: true }
  }
  const { data, error } = await admin
    .from("caixa_lembretes")
    .update(dados)
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .eq("emp_proprietaria_id", emp)
    .select("id")
  return { error, achou: Boolean(data?.length) }
}

export async function marcarDevolvido(usuarioId: string, id: string, devolvido: boolean) {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("caixa_lembretes")
    .update({ devolvido_em: devolvido ? new Date().toISOString() : null })
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  return { error, achou: Boolean(data?.length) }
}

export async function apagarLembrete(usuarioId: string, id: string) {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("caixa_lembretes")
    .delete()
    .eq("id", id)
    .eq("usuario_id", usuarioId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  return { error, achou: Boolean(data?.length) }
}
