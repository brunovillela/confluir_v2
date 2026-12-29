"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import {
  alcanceDe,
  conferirPaginas,
  enviarFonte,
  incluirFonte,
  lerPaginasDoPdf,
  lerPaginasPorIA,
  retirarFonte,
  versaoDaFonte,
} from "@/lib/db/documentos-base"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import type { AlcanceDasFontes } from "@/lib/documentos-base"

const BASE = "/painel/ferramentas/documentos/base"

const texto = (d: FormData, campo: string) => String(d.get(campo) ?? "").trim()

/** Só a gestão de Documentos monta a Base, e só onde há documentos controlados. */
async function gestor(): Promise<{ usuarioId: string; alcance: AlcanceDasFontes; erro?: string }> {
  const sessao = await requirePermissao("ferramentas_documentos_gestao")
  const usuarioId = String(sessao.usuario.id)
  const alcance = alcanceDe(sessao.permissoes)
  return (await controleAtivo()) ? { usuarioId, alcance } : { usuarioId, alcance, erro: "Os documentos controlados não estão ativos nesta entidade." }
}

function revalidar(versaoId?: string) {
  revalidatePath(BASE)
  if (versaoId) revalidatePath(`${BASE}/${versaoId}`)
}

export async function incluirFonteAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { usuarioId, alcance, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const tipo = texto(dados, "tipo")
  const id = texto(dados, "item")
  const { erro } = await incluirFonte({ tipo, id }, alcance, usuarioId)
  if (erro) return { erro }
  revalidar()
  if (tipo === "acordo" || tipo === "deliberacao") return { ok: "Incluído na Base." }
  // O documento precisa ter o PDF lido e conferido: segue para lá.
  const v = await versaoDaFonte({ documentoId: id })
  if (!v) return { ok: "Incluído na Base." }
  await lerPaginasDoPdf(v.versaoId)
  redirect(`${BASE}/${v.versaoId}`)
}

export async function enviarFonteAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { usuarioId, alcance, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const r = await enviarFonte({ titulo: texto(dados, "titulo"), tipo: texto(dados, "tipo"), envio: texto(dados, "caminho") }, alcance, usuarioId)
  revalidatePath("/painel/ferramentas/documentos")
  revalidar()
  if (r.erro || !r.versaoId) return { erro: r.erro ?? "Não foi possível incluir o documento." }
  await lerPaginasDoPdf(r.versaoId)
  redirect(`${BASE}/${r.versaoId}`)
}

export async function retirarFonteAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await retirarFonte(texto(dados, "id"))
  if (erro) return { erro }
  revalidar()
  return { ok: "Retirado da Base." }
}

export async function lerPdfAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const versaoId = texto(dados, "versao_id")
  const { erro } = await lerPaginasDoPdf(versaoId)
  if (erro) return { erro }
  revalidar(versaoId)
  return { ok: "PDF lido." }
}

/** Uma rodada da leitura por IA; a tela chama de novo enquanto houver página. */
export async function lerPorIAAction(versaoId: string, pagina?: number): Promise<{ lidas?: number; restantes?: number; erro?: string }> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const r = await lerPaginasPorIA(String(versaoId), usuarioId, typeof pagina === "number" ? pagina : undefined)
  revalidar(String(versaoId))
  return r
}

export async function conferirPaginaAction(_prev: EstadoForm, dados: FormData): Promise<EstadoForm> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const versaoId = texto(dados, "versao_id")
  const todas = texto(dados, "todas") === "1"
  const { erro } = await conferirPaginas(
    versaoId,
    todas ? "todas" : { pagina: Number(texto(dados, "pagina")), texto: String(dados.get("texto") ?? "") },
    usuarioId
  )
  if (erro) return { erro }
  revalidar(versaoId)
  return { ok: todas ? "Páginas conferidas." : "Página conferida." }
}
