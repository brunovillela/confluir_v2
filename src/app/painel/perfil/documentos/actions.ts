"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireSessaoPainel } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { versaoParaAbrir } from "@/lib/db/documentos-acesso"
import { depoisDaResposta } from "@/lib/db/avisos"
import { confirmarLeitura } from "@/lib/db/documentos-ciencia"
import { pedirLeituras } from "@/lib/db/documentos-leitura-avisos"
import { perguntarAoAcervo, type Resposta } from "@/lib/db/documentos-perguntas"
import { aprovarEmLote, assinarRevisao, decidirRevisao, tornarObsoleto } from "@/lib/db/documentos-controlados"

/** Quem aprova pode não ter a área Documentos: a decisão mora no Meu perfil. */

const texto = (d: FormData, campo: string) => String(d.get(campo) ?? "").trim()

/** Responde com os documentos em vigor que a pessoa pode abrir. Nada fica guardado. */
export async function perguntarAction(
  _prev: { resposta?: Resposta; erro?: string },
  formData: FormData
): Promise<{ resposta?: Resposta; erro?: string }> {
  const sessao = await requireSessaoPainel()
  return perguntarAoAcervo(texto(formData, "pergunta"), sessao)
}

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
  if (decisao === "aprovada" && !assinar) depoisDaResposta(() => pedirLeituras())
  revalidar()
  redirect(`/painel/perfil/documentos?decisao=${assinar ? "assinar" : decisao}`)
}

export async function assinarRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const { erro } = await assinarRevisao(texto(formData, "versao_id"), texto(formData, "hash"), String(sessao.usuario.id))
  if (erro) return { erro }
  depoisDaResposta(() => pedirLeituras())
  revalidar()
  redirect("/painel/perfil/documentos?decisao=assinada")
}

export async function confirmarLeituraAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const versaoId = texto(formData, "versao_id")
  const v = await versaoParaAbrir(sessao, { versaoId })
  if (!v?.controlado) return { erro: "Documento não encontrado." }
  const { erro } = await confirmarLeitura(versaoId, texto(formData, "hash"), String(sessao.usuario.id))
  if (erro) return { erro }
  revalidar()
  redirect("/painel/perfil/documentos?decisao=lida")
}

export type EstadoLote = { erro?: string }

export async function aprovarEmLoteAction(_prev: EstadoLote, formData: FormData): Promise<EstadoLote> {
  const sessao = await requireSessaoPainel()
  const itens = formData.getAll("revisao").map((x) => {
    const [versaoId, hash] = String(x).split(":")
    return { versaoId, hash: hash ?? "" }
  })
  const r = await aprovarEmLote(itens, String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  if (r.aprovadas > 0) depoisDaResposta(() => pedirLeituras())
  revalidar()
  if (r.recusas.length === 0) redirect("/painel/perfil/documentos?decisao=lote")
  const aprovadas = r.aprovadas === 0 ? "Nenhum documento aprovado." : r.aprovadas === 1 ? "1 documento aprovado." : `${r.aprovadas} documentos aprovados.`
  return { erro: `${aprovadas} Não foi possível aprovar: ${r.recusas.join(" ")}` }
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
