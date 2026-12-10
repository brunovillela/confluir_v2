"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { lerDadosBancariosForm } from "@/lib/dados-bancarios"
import { excluirDadoBancarioFiliado, salvarDadoBancarioFiliado } from "@/lib/db/filiacao-dados-bancarios"
import { anotarNoProntuario } from "@/lib/db/prontuario"

/** Dados bancários na ficha do filiado — só a gestão da filiação edita. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function salvarDadoBancarioFiliadoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const filiadoId = String(formData.get("filiado_id") ?? "")
  if (!UUID.test(filiadoId)) return { erro: "Filiado inválido." }
  const lido = lerDadosBancariosForm(formData)
  if ("erro" in lido) return { erro: lido.erro }
  const id = String(formData.get("dado_id") ?? "")
  const { erro } = await salvarDadoBancarioFiliado({
    filiadoId,
    id: UUID.test(id) ? id : null,
    dados: lido.dados,
    principal: formData.get("principal") === "on",
  })
  if (erro) return { erro }
  // Sem banco, conta nem chave: o prontuário é lido por quem não vê a conta.
  const principal = formData.get("principal") === "on"
  await anotarNoProntuario({
    filiacaoId: filiadoId,
    tipo: "Atualização cadastral",
    descricao: `Conta bancária ${UUID.test(id) ? "alterada" : "incluída"} pela equipe no painel${principal ? " (marcada como principal)" : ""}.`,
    usuarioId: sessao.usuario.id as string,
  })
  revalidatePath(`/painel/filiados/${filiadoId}`)
  return { ok: "Dados bancários salvos." }
}

export async function excluirDadoBancarioFiliadoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const filiadoId = String(formData.get("filiado_id") ?? "")
  const id = String(formData.get("dado_id") ?? "")
  if (!UUID.test(filiadoId) || !UUID.test(id)) return { erro: "Dado bancário inválido." }
  const { erro } = await excluirDadoBancarioFiliado(filiadoId, id)
  if (erro) return { erro }
  await anotarNoProntuario({
    filiacaoId: filiadoId,
    tipo: "Atualização cadastral",
    descricao: "Conta bancária excluída pela equipe no painel.",
    usuarioId: sessao.usuario.id as string,
  })
  revalidatePath(`/painel/filiados/${filiadoId}`)
  return { ok: "Dado bancário excluído." }
}
