"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { acessoAoDocumento } from "@/lib/db/documentos-acesso"
import { descartar, liberarDescarte, suspenderDescarte, tentarApagarDeNovo } from "@/lib/db/documentos-guarda"

const BASE = "/painel/ferramentas/documentos"
const campo = (d: FormData, nome: string) => String(d.get(nome) ?? "").trim()

async function gestor(): Promise<string> {
  return String((await requirePermissao("ferramentas_documentos_gestao")).usuario.id)
}

export async function descartarAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const usuarioId = await gestor()
  const versoes = [...new Set(dados.getAll("versao").map(String))]
  const motivo = campo(dados, "motivo")
  if (versoes.length === 0) return { erro: "Marque pelo menos um arquivo." }
  if (!motivo) return { erro: "Informe o motivo do descarte." }
  if (dados.get("ciente") !== "on") return { erro: "Confirme que os arquivos serão apagados em definitivo." }
  const { termoId, erro } = await descartar(versoes, motivo.slice(0, 1000), usuarioId)
  if (!termoId) return { erro: erro ?? "Não foi possível descartar." }
  revalidatePath(BASE, "layout")
  redirect(`${BASE}/guarda/termos/${termoId}`)
}

export async function apagarDeNovoAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  await gestor()
  const termoId = campo(dados, "termo_id")
  const { erro } = await tentarApagarDeNovo(termoId)
  revalidatePath(`${BASE}/guarda`, "layout")
  return erro ? { erro } : { ok: "Arquivos apagados." }
}

async function documentoDoGestor(dados: FormData): Promise<{ usuarioId: string; id: string; erro?: string }> {
  const usuarioId = await gestor()
  const id = campo(dados, "documento_id")
  const { abre } = await acessoAoDocumento(usuarioId, id)
  return abre ? { usuarioId, id } : { usuarioId, id, erro: "Documento não encontrado ou de acesso restrito." }
}

export async function suspenderDescarteAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { usuarioId, id, erro: recusa } = await documentoDoGestor(dados)
  if (recusa) return { erro: recusa }
  const { erro } = await suspenderDescarte(id, campo(dados, "motivo").slice(0, 1000), usuarioId)
  if (erro) return { erro }
  revalidatePath(`${BASE}/${id}`)
  revalidatePath(`${BASE}/guarda`)
  return { ok: "Descarte suspenso." }
}

export async function liberarDescarteAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { usuarioId, id, erro: recusa } = await documentoDoGestor(dados)
  if (recusa) return { erro: recusa }
  const { erro } = await liberarDescarte(id, usuarioId)
  if (erro) return { erro }
  revalidatePath(`${BASE}/${id}`)
  revalidatePath(`${BASE}/guarda`)
  return { ok: "Suspensão encerrada." }
}
