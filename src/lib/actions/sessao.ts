"use server"

import { redirect } from "next/navigation"

import { registrarSenhaGravada } from "@/lib/entrada-senha"
import { mensagemSenhaRecusada } from "@/lib/senha-recusa"
import { createClient } from "@/lib/supabase/server"

export async function sairDoPainel() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/login")
}

export async function sairDoPortal() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/portal")
}

/** Define/atualiza a senha do usuário logado (pós-convite ou recuperação). */
export async function redefinirSenha(
  _prev: { erro?: string; ok?: string },
  formData: FormData
): Promise<{ erro?: string; ok?: string }> {
  const senha = String(formData.get("senha") ?? "")
  const confirmacao = String(formData.get("confirmacao") ?? "")

  if (senha.length < 8) {
    return { erro: "A senha precisa ter pelo menos 8 caracteres." }
  }
  if (senha !== confirmacao) {
    return { erro: "As senhas não conferem." }
  }

  const supabase = await createClient()
  const { data, error } = await supabase.auth.updateUser({ password: senha })
  if (error) {
    // O motivo real (fraca, vazada, igual à anterior) em vez do genérico.
    console.error("[definir-senha] senha recusada:", error.code ?? "", error.message)
    return { erro: mensagemSenhaRecusada(error as Parameters<typeof mensagemSenhaRecusada>[0]) }
  }

  // Senha de filiado: esta conta passa a ser a que a entrada por CPF confere
  // (vale mesmo com uma senha antiga em outro e-mail do cadastro). Não muda o
  // resultado: sem o registro, vale a regra de antes.
  if (data.user) await registrarSenhaGravada(data.user)

  return { ok: "Senha definida com sucesso." }
}
