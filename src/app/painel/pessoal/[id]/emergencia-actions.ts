"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  excluirContatoEmergenciaFuncionario,
  lerContatoEmergenciaFuncionario,
  salvarContatoEmergenciaFuncionario,
} from "@/lib/db/pessoal-contatos-emergencia"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/** Contatos de emergência na ficha do funcionário — só a gestão do Pessoal edita. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** O funcionário do formulário, se for uma pessoa desta entidade. */
async function funcionarioDoFormulario(formData: FormData): Promise<string | null> {
  const id = String(formData.get("funcionario_id") ?? "")
  if (!UUID.test(id)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("usuarios")
    .select("id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return data ? String(data.id) : null
}

export async function salvarContatoEmergenciaFuncionarioAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const funcionarioId = await funcionarioDoFormulario(formData)
  if (!funcionarioId) return { erro: "Funcionário não encontrado." }
  const lido = lerContatoEmergenciaFuncionario(formData)
  if ("erro" in lido) return { erro: lido.erro }
  const id = String(formData.get("contato_id") ?? "")
  const { erro } = await salvarContatoEmergenciaFuncionario({
    funcionarioId,
    id: UUID.test(id) ? id : null,
    dados: lido.dados,
    origem: "painel",
    usuarioId: String(sessao.usuario.id),
  })
  if (erro) return { erro }
  revalidatePath(`/painel/pessoal/${funcionarioId}`)
  return { ok: "Contato salvo." }
}

export async function excluirContatoEmergenciaFuncionarioAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const funcionarioId = await funcionarioDoFormulario(formData)
  if (!funcionarioId) return { erro: "Funcionário não encontrado." }
  const id = String(formData.get("contato_id") ?? "")
  if (!UUID.test(id)) return { erro: "Contato não encontrado." }
  const { erro } = await excluirContatoEmergenciaFuncionario(funcionarioId, id)
  if (erro) return { erro }
  revalidatePath(`/painel/pessoal/${funcionarioId}`)
  return { ok: "Contato excluído." }
}
