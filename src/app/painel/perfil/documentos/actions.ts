"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireSessaoPainel } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { assinarRevisao, decidirRevisao, tornarObsoleto } from "@/lib/db/documentos-controlados"

/** Quem aprova pode não ter a área Documentos: a decisão mora no Meu perfil. */

const texto = (d: FormData, campo: string) => String(d.get(campo) ?? "").trim()

function revalidar() {
  revalidatePath("/painel/perfil/documentos")
  revalidatePath("/painel/ferramentas/documentos", "layout")
}

async function decidir(formData: FormData, decisao: "aprovada" | "devolvida"): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const { erro, assinar } = await decidirRevisao(
    texto(formData, "versao_id"),
    decisao,
    { motivo: texto(formData, "motivo"), hash: texto(formData, "hash") },
    sessao
  )
  if (erro) return { erro }
  revalidar()
  redirect(`/painel/perfil/documentos?decisao=${assinar ? "assinar" : decisao}`)
}

export async function assinarRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const { erro } = await assinarRevisao(texto(formData, "versao_id"), texto(formData, "hash"), String(sessao.usuario.id))
  if (erro) return { erro }
  revalidar()
  redirect("/painel/perfil/documentos?decisao=assinada")
}

export async function aprovarRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  return decidir(formData, "aprovada")
}

export async function devolverRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  return decidir(formData, "devolvida")
}

export async function tornarObsoletoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const { erro } = await tornarObsoleto(texto(formData, "versao_id"), texto(formData, "motivo"), String(sessao.usuario.id))
  if (erro) return { erro }
  revalidar()
  redirect("/painel/perfil/documentos?decisao=obsoleto")
}
