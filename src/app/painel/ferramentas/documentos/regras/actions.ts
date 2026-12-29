"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { repetirItem } from "@/lib/db/documentos-cadeia"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import {
  abrirConfiguracao,
  criarFormulariosPadrao,
  departamentosAtivos,
  descartarConfiguracao,
  gravarConfiguracao,
  incluirSubstituto,
  obterConfiguracao,
  retirarSubstituto,
  salvarPessoas,
} from "@/lib/db/documentos-regras"
import { aplicarEtapa, ehEtapa, ETAPAS, type Etapa } from "@/lib/documentos-regras"

const BASE = "/painel/ferramentas/documentos"
const REGRAS = `${BASE}/regras`

const texto = (d: FormData, campo: string) => String(d.get(campo) ?? "").trim()

/** Regras e pessoas que decidem: só a gestão, e só onde o controle está ligado. */
async function gestor(): Promise<{ usuarioId: string; erro?: string }> {
  const sessao = await requirePermissao("ferramentas_documentos_gestao")
  const usuarioId = String(sessao.usuario.id)
  return (await controleAtivo()) ? { usuarioId } : { usuarioId, erro: "Os documentos controlados não estão ativos nesta entidade." }
}

function revalidar() {
  revalidatePath(BASE, "layout")
  revalidatePath("/painel/perfil/documentos")
}

export async function abrirRegrasAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await abrirConfiguracao(texto(formData, "motivo"), usuarioId)
  if (erro) return { erro }
  revalidar()
  redirect(`${REGRAS}?etapa=${ETAPAS[0].chave}`)
}

export async function salvarEtapaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const etapa = texto(formData, "etapa")
  if (!ehEtapa(etapa)) return { erro: "Etapa não encontrada." }
  const { aberta } = await obterConfiguracao()
  if (!aberta || aberta.situacao !== "rascunho") return { erro: "Não há regras em rascunho. Recarregue a página." }
  const { regras, erro } = aplicarEtapa(etapa, formData, aberta.regras, await departamentosAtivos())
  if (erro || !regras) return { erro: erro ?? "Confira os campos." }
  if (etapa === "aprova") {
    const r = await salvarPessoas({ maximoId: texto(formData, "maximo_id"), alternativoId: texto(formData, "alternativo_id") })
    if (r.erro) return { erro: r.erro }
  }
  const r = await gravarConfiguracao({ configId: aberta.id, carimbo: texto(formData, "carimbo"), regras }, usuarioId)
  if (r.erro) return { erro: r.erro }
  revalidar()
  const i = ETAPAS.findIndex((e) => e.chave === etapa)
  const proxima: Etapa = texto(formData, "destino") === "conferencia" ? "conferencia" : (ETAPAS[i + 1]?.chave ?? "conferencia")
  redirect(`${REGRAS}?etapa=${proxima}`)
}

export async function gerarProcedimentoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { aberta } = await obterConfiguracao()
  if (!aberta || aberta.situacao !== "rascunho") return { erro: "Não há regras em rascunho. Recarregue a página." }
  const { documentoId, erro } = await gravarConfiguracao(
    { configId: aberta.id, carimbo: texto(formData, "carimbo"), regras: aberta.regras, gerar: true },
    usuarioId
  )
  if (erro || !documentoId) return { erro: erro ?? "Não foi possível gerar o procedimento." }
  revalidar()
  redirect(`${BASE}/${documentoId}/rascunho`)
}

export async function descartarRegrasAction(): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { aberta } = await obterConfiguracao()
  if (!aberta) return { erro: "Não há mudança aberta para descartar." }
  const { erro } = await descartarConfiguracao(aberta.id)
  if (erro) return { erro }
  revalidar()
  redirect(REGRAS)
}

export async function salvarPessoasAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await salvarPessoas({ maximoId: texto(formData, "maximo_id"), alternativoId: texto(formData, "alternativo_id") })
  if (erro) return { erro }
  revalidar()
  return { ok: "Salvo. O que espera decisão já passa para as pessoas indicadas." }
}

export async function incluirSubstitutoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { usuarioId, erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await incluirSubstituto(
    {
      titularId: texto(formData, "titular_id"),
      substitutoId: texto(formData, "substituto_id"),
      inicio: texto(formData, "inicio"),
      fim: texto(formData, "fim"),
    },
    usuarioId
  )
  if (erro) return { erro }
  revalidar()
  return { ok: "Substituição incluída." }
}

export async function retirarSubstitutoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await retirarSubstituto(texto(formData, "id"))
  if (erro) return { erro }
  revalidar()
  return { ok: "Substituição retirada." }
}

export async function repetirItemAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await repetirItem(texto(formData, "id"))
  if (erro) return { erro }
  revalidar()
  return { ok: "O sistema vai tentar de novo." }
}

export async function criarFormulariosAction(): Promise<EstadoForm> {
  const { erro: recusa } = await gestor()
  if (recusa) return { erro: recusa }
  const { erro } = await criarFormulariosPadrao()
  if (erro) return { erro }
  revalidar()
  return { ok: "Formulários criados em Em elaboração." }
}
