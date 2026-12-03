"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { salvarConfigSeguranca } from "@/lib/db/acessos-seguranca"

/** Exigir 2FA dos administradores: de quem cuida de usuários e permissões ou da Gestão do sistema. */
export async function salvarExigir2faAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("permissoes", ["gestao_sistema"])
  const exigir = fd.get("exigir") === "on"
  const r = await salvarConfigSeguranca(exigir, String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/gestao/usuarios")
  revalidatePath("/painel/gestao")
  return {
    ok: exigir
      ? "Duas etapas exigidas: em até um minuto, o administrador sem aplicativo autenticador só abre o painel depois de cadastrar um."
      : "Duas etapas opcionais de novo para os administradores.",
  }
}
