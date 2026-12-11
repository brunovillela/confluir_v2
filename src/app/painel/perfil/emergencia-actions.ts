"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  excluirContatoEmergenciaFuncionario,
  lerContatoEmergenciaFuncionario,
  salvarContatoEmergenciaFuncionario,
} from "@/lib/db/pessoal-contatos-emergencia"
import { obterPerfil } from "@/lib/db/perfil"

/**
 * Meus contatos de emergência (Meu perfil, 11/12/2026). A pessoa vem SEMPRE
 * da sessão — nada de id no formulário. Só quem tem vínculo de funcionário.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function euFuncionario(): Promise<string | null> {
  const { usuario } = await requireSessaoPainel()
  const perfil = await obterPerfil(usuario.id)
  return perfil?.ehFuncionario ? String(usuario.id) : null
}

export async function salvarMeuContatoEmergenciaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const eu = await euFuncionario()
  if (!eu) return { erro: "Os contatos de emergência são para quem trabalha na entidade." }
  const lido = lerContatoEmergenciaFuncionario(formData)
  if ("erro" in lido) return { erro: lido.erro }
  const id = String(formData.get("contato_id") ?? "")
  const { erro } = await salvarContatoEmergenciaFuncionario({
    funcionarioId: eu,
    id: UUID.test(id) ? id : null,
    dados: lido.dados,
    origem: "perfil",
    usuarioId: eu,
  })
  if (erro) return { erro }
  revalidatePath("/painel/perfil")
  return { ok: "Contato salvo." }
}

export async function excluirMeuContatoEmergenciaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const eu = await euFuncionario()
  if (!eu) return { erro: "Os contatos de emergência são para quem trabalha na entidade." }
  const id = String(formData.get("contato_id") ?? "")
  if (!UUID.test(id)) return { erro: "Contato não encontrado." }
  const { erro } = await excluirContatoEmergenciaFuncionario(eu, id)
  if (erro) return { erro }
  revalidatePath("/painel/perfil")
  return { ok: "Contato excluído." }
}
