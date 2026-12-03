"use server"

import { tenantAtual } from "@/lib/tenant"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { invalidarCacheProntuarios } from "@/lib/db/prontuario"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function lerCampos(formData: FormData):
  | { data: string | null; tipo: string | null; descricao: string }
  | { erro: string } {
  const descricao = String(formData.get("descricao") ?? "").trim()
  if (!descricao) return { erro: "Escreva o apontamento." }
  const dataBruta = String(formData.get("data") ?? "")
  return {
    // `data` é timestamptz — meio-dia em SP evita deslocamento de dia
    data: /^\d{4}-\d{2}-\d{2}$/.test(dataBruta)
      ? `${dataBruta}T12:00:00-03:00`
      : null,
    tipo: String(formData.get("tipo") ?? "").trim() || null,
    descricao,
  }
}

function voltar(filiacaoId: string, flag: string): never {
  revalidatePath(`/painel/filiados/${filiacaoId}`)
  revalidatePath(`/painel/filiados/${filiacaoId}/prontuario`)
  revalidatePath("/painel/filiados/prontuarios")
  redirect(`/painel/filiados/${filiacaoId}/prontuario?${flag}=1`)
}

/** Novo apontamento no prontuário (exige gestão — briefing do schema). */
export async function criarApontamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiacaoId = String(formData.get("filiado_id") ?? "")
  if (!UUID.test(filiacaoId)) return { erro: "Filiado inválido." }

  const campos = lerCampos(formData)
  if ("erro" in campos) return campos

  const agora = new Date().toISOString()
  const admin = await createAdminClient()
  const { error } = await admin.from("filiacao_prontuario").insert({
    filiacao_id: filiacaoId,
    data: campos.data ?? agora,
    tipo: campos.tipo,
    descricao: campos.descricao,
    diretor_funcionario_id: sessao.usuario.id,
    emp_proprietaria_id: await tenantAtual(),
    origem: "manual",
    created_at: agora,
    modified_at: agora,
  })
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") {
      return { erro: "A tabela do prontuário ainda não existe no banco." }
    }
    return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  }

  invalidarCacheProntuarios()
  voltar(filiacaoId, "salvo")
}

/**
 * Só a nota escrita por alguém no formulário (origem manual) se edita ou
 * apaga: as do sistema e as do Bubble são o rastro do que aconteceu — inclusive
 * a cópia do vínculo guardada na mesclagem. A trilha de auditoria registra a
 * alteração e a exclusão (Gestão › Auditoria).
 */
async function apontamentoEditavel(filiacaoId: string, apontamentoId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacao_prontuario")
    .select("origem")
    .eq("id", apontamentoId)
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!data) return "Apontamento não encontrado."
  if (data.origem !== "manual") {
    return "Este é um registro automático do sistema: não se edita nem se apaga. Para corrigir, escreva um novo apontamento."
  }
  return null
}

/** Edita um apontamento (data, tipo e descrição). */
export async function atualizarApontamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiacaoId = String(formData.get("filiado_id") ?? "")
  const apontamentoId = String(formData.get("apontamento_id") ?? "")
  if (!UUID.test(filiacaoId) || !UUID.test(apontamentoId)) {
    return { erro: "Apontamento inválido." }
  }

  const campos = lerCampos(formData)
  if ("erro" in campos) return campos
  const bloqueio = await apontamentoEditavel(filiacaoId, apontamentoId)
  if (bloqueio) return { erro: bloqueio }

  const admin = await createAdminClient()
  const agora = new Date().toISOString()
  const { error, count } = await admin
    .from("filiacao_prontuario")
    .update(
      {
        ...(campos.data ? { data: campos.data } : {}),
        tipo: campos.tipo,
        descricao: campos.descricao,
        modified_at: agora,
        // A linha do tempo mostra "editado por X em DD/MM".
        editado_em: agora,
        editado_por: sessao.usuario.id,
      },
      { count: "exact" }
    )
    .eq("id", apontamentoId)
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("origem", "manual")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Apontamento não encontrado." }

  invalidarCacheProntuarios()
  voltar(filiacaoId, "salvo")
}

/** Exclui um apontamento do prontuário. */
export async function excluirApontamento(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("filiacao_gestao")

  const filiacaoId = String(formData.get("filiado_id") ?? "")
  const apontamentoId = String(formData.get("apontamento_id") ?? "")
  if (!UUID.test(filiacaoId) || !UUID.test(apontamentoId)) {
    return { erro: "Apontamento inválido." }
  }

  const bloqueio = await apontamentoEditavel(filiacaoId, apontamentoId)
  if (bloqueio) return { erro: bloqueio }

  const admin = await createAdminClient()
  const { error } = await admin
    .from("filiacao_prontuario")
    .delete()
    .eq("id", apontamentoId)
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("origem", "manual")
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }

  invalidarCacheProntuarios()
  voltar(filiacaoId, "excluido")
}
