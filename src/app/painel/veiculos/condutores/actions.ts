"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  definirAutorizacaoCondutor,
  salvarCondutor,
  subirArquivoVeiculos,
} from "@/lib/db/veiculos"
import { unificarCondutores } from "@/lib/db/veiculos-condutores-cnh"
import { CATEGORIAS_CNH } from "@/lib/veiculos-constantes"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

export async function salvarCondutorAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_condutores", ["veiculos_gestao"])
  const usuarioId = texto(formData, "usuario_id")
  if (!usuarioId) return { erro: "Escolha o usuário." }
  const categoriaBruta = texto(formData, "cnh_categoria")
  const categoria = (CATEGORIAS_CNH as readonly string[]).includes(
    categoriaBruta
  )
    ? categoriaBruta
    : null

  let arquivoUrl: string | null = null
  const arquivo = formData.get("cnh_arquivo")
  if (arquivo instanceof File && arquivo.size > 0) {
    const { caminho, erro } = await subirArquivoVeiculos(
      `cnh/${usuarioId}`,
      arquivo
    )
    if (erro) return { erro }
    arquivoUrl = caminho ?? null
  }

  const { erro } = await salvarCondutor({
    usuario_id: usuarioId,
    cnh_numero: texto(formData, "cnh_numero") || null,
    cnh_categoria: categoria,
    cnh_validade: dataISO(texto(formData, "cnh_validade")),
    cnh_arquivo_url: arquivoUrl,
    observacao: texto(formData, "observacao") || null,
  }, String(sessao.usuario.id))
  if (erro) return { erro }
  revalidatePath("/painel/veiculos/condutores")
  revalidatePath("/painel/veiculos")
  redirect("/painel/veiculos/condutores?salvo=1")
}

export async function definirAutorizacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_condutores", ["veiculos_gestao"])
  const condutorId = texto(formData, "condutor_id")
  const autorizado = texto(formData, "autorizado") === "1"
  if (!condutorId) return { erro: "Condutor inválido." }
  const { erro, canceladas } = await definirAutorizacaoCondutor(
    condutorId,
    autorizado,
    sessao.usuario.id
  )
  // Mesmo com erro a autorização pode ter mudado (as reservas é que falharam).
  revalidatePath("/painel")
  revalidatePath("/painel/veiculos/condutores")
  revalidatePath("/painel/veiculos/agendamentos")
  revalidatePath("/painel/veiculos")
  if (erro) return { erro }
  redirect(`/painel/veiculos/condutores?salvo=1${canceladas ? `&canceladas=${canceladas}` : ""}`)
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Unifica cadastros repetidos da mesma pessoa: todos os membros do grupo
 * passam para o principal escolhido (cadastro, CNH e lançamentos).
 */
export async function unificarCondutoresAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_condutores", ["veiculos_gestao"])
  const principal = texto(formData, "principal")
  const membros = formData.getAll("membro").map(String).filter((id) => UUID.test(id))
  if (!UUID.test(principal) || !membros.includes(principal) || membros.length < 2) {
    return { erro: "Escolha qual cadastro fica." }
  }
  for (const secundario of membros.filter((id) => id !== principal)) {
    const { erro } = await unificarCondutores(principal, secundario, String(sessao.usuario.id))
    if (erro) return { erro }
  }
  revalidatePath("/painel/veiculos/condutores")
  revalidatePath("/painel/veiculos")
  redirect(`/painel/veiculos/condutores/${principal}?unificado=1`)
}
