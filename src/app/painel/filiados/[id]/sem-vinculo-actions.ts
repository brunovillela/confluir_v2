"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { invalidarCacheChurn } from "@/lib/db/churn"
import { invalidarCacheAtivos } from "@/lib/db/filiacao-ativos"
import { invalidarCacheCadastrosPendentes } from "@/lib/db/filiacao-cadastros-pendentes"
import { invalidarCacheFontes } from "@/lib/db/fontes"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { formatarData } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Ativo com todos os vínculos encerrados (revisão da Filiação, item 20).
 * Fechar o último vínculo não mexe na condição da pessoa — pode ser
 * aposentadoria com contribuição por Pix, por exemplo —, então a ficha pede a
 * decisão: concluir a desfiliação, iniciar a desfiliação (a empresa ainda
 * precisa ser avisada) ou registrar que continua filiado pagando direto.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function conferir(fd: FormData) {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(fd.get("filiado_id") ?? "")
  if (!UUID.test(id)) redirect("/painel/filiados")
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: f } = await admin
    .from("filiacoes")
    .select("id, cpf, filiacao_condicao, forma_recebimento")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .not("filiacao_excluida", "is", true)
    .maybeSingle()
  // Os vínculos da PESSOA (todos os cadastros vivos do CPF), como a ficha mostra.
  const cpf = cpfConfiavel(f?.cpf ?? "")
  let ids = [id]
  if (cpf) {
    const { data: irmaos } = await admin
      .from("filiacoes")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .in("cpf", grafiasDoCpf(cpf))
      .not("filiacao_excluida", "is", true)
    ids = [...new Set([id, ...(irmaos ?? []).map((i) => String(i.id))])]
  }
  const { data: vinculos } = await admin
    .from("filiacao_vinculos")
    .select("data_desfiliacao, filiacao_data_saida")
    .in("filiado_id", ids)
    .eq("emp_proprietaria_id", emp)
  const lista = vinculos ?? []
  const semAberto = lista.length > 0 && lista.every((v) => v.data_desfiliacao || v.filiacao_data_saida)
  // A situação mudou com a página aberta (outra aba, outra pessoa): só volta.
  if (!f || f.filiacao_condicao !== "Ativo" || !semAberto) redirect(`/painel/filiados/${id}`)
  // A data da saída mais recente entre os vínculos.
  const saida =
    lista
      .map((v) => String(v.data_desfiliacao ?? v.filiacao_data_saida ?? "").slice(0, 10))
      .filter(Boolean)
      .sort()
      .at(-1) ?? null
  return { id, admin, emp, usuarioId: sessao.usuario.id as string, saida }
}

function concluir(id: string, flag: string): never {
  invalidarCacheAtivos()
  invalidarCacheCadastrosPendentes()
  invalidarCacheFontes()
  invalidarCacheChurn()
  revalidatePath("/painel/filiados")
  revalidatePath("/painel/filiados/lista")
  revalidatePath("/painel/filiados/cadastros-pendentes")
  revalidatePath(`/painel/filiados/${id}`)
  redirect(`/painel/filiados/${id}?semVinculo=${flag}`)
}

/** A desfiliação já está acertada com a empresa: Inativo na data da última saída. */
export async function concluirDesfiliacaoAction(fd: FormData): Promise<void> {
  const { id, admin, emp, usuarioId, saida } = await conferir(fd)
  const agora = new Date().toISOString()
  const { error } = await admin
    .from("filiacoes")
    .update({
      filiacao_condicao: "Inativo",
      condicao_desde: agora,
      inativo_em: saida ? `${saida}T12:00:00-03:00` : agora,
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_condicao", "Ativo")
  if (error) redirect(`/painel/filiados/${id}?semVinculo=erro`)
  await anotarNoProntuario({
    filiacaoId: id,
    tipo: "Desfiliação",
    descricao: `Desfiliação concluída: todos os vínculos estavam encerrados${saida ? ` (última saída em ${formatarData(saida)})` : ""}. Ativo → Inativo.`,
    usuarioId,
  })
  concluir(id, "inativo")
}

/** A empresa ainda precisa ser avisada: entra na trilha da desfiliação. */
export async function iniciarDesfiliacaoAction(fd: FormData): Promise<void> {
  const { id, admin, emp, usuarioId } = await conferir(fd)
  const { error } = await admin
    .from("filiacoes")
    .update({ filiacao_condicao: "Desfiliação não informada à fonte", condicao_desde: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .eq("filiacao_condicao", "Ativo")
  if (error) redirect(`/painel/filiados/${id}?semVinculo=erro`)
  await anotarNoProntuario({
    filiacaoId: id,
    tipo: "Desfiliação",
    descricao: "Todos os vínculos encerrados: desfiliação iniciada (Ativo → Desfiliação não informada à fonte) para avisar a empresa.",
    usuarioId,
  })
  concluir(id, "desfiliacao")
}

/** Continua filiado sem empresa: paga por Pix ou boleto. */
export async function continuaFiliadoAction(fd: FormData): Promise<void> {
  const { id, admin, emp, usuarioId } = await conferir(fd)
  const forma = String(fd.get("forma") ?? "")
  if (forma !== "pix" && forma !== "boleto") redirect(`/painel/filiados/${id}`)
  const { error } = await admin
    .from("filiacoes")
    .update({ forma_recebimento: forma })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  if (error) redirect(`/painel/filiados/${id}?semVinculo=erro`)
  await anotarNoProntuario({
    filiacaoId: id,
    tipo: "Atualização cadastral",
    descricao: `Todos os vínculos encerrados, mas continua filiado: a contribuição passa a ser por ${forma === "pix" ? "Pix" : "boleto"}.`,
    usuarioId,
  })
  concluir(id, "continua")
}
