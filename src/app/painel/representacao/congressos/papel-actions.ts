"use server"

import { mensagemErro } from "@/lib/erro-amigavel"
import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { PERMISSAO_DO_ANEXO, TIPOS_ANEXO, type TipoAnexo } from "@/lib/congressos/papel"
import { obterCongresso } from "@/lib/db/congressos"
import { anexar, desfazerLote, lancarListaDePapel, retirarAnexo, tipoDoAnexo } from "@/lib/db/congressos-papel"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { tenantAtual } from "@/lib/tenant"

/**
 * Congressos — ações do papel como reserva (Fase 12). Lista de presença:
 * credenciamento ou gestão. Folhas de moção, boletins de urna e relatórios de
 * grupo: relatoria ou gestão.
 */

type Resp = { erro?: string; ok?: string }

async function contexto(congressoId: string, tipo: TipoAnexo): Promise<ContextoRelatoria> {
  const [principal, outras] = PERMISSAO_DO_ANEXO[tipo]
  const s = await requirePermissao(principal, outras)
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, tenantId: await tenantAtual(), autor: { nome, usuarioId: s.usuario.id } }
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")

async function rodar<T extends Resp>(congressoId: string, tipo: TipoAnexo, f: (ctx: ContextoRelatoria) => Promise<T>): Promise<T | Resp> {
  try {
    const r = await f(await contexto(congressoId, tipo))
    if (!r.erro) revalidar(congressoId)
    return r
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
}

export async function anexarAction(fd: FormData): Promise<Resp & { anexoId?: string }> {
  const congressoId = String(fd.get("congresso_id") ?? "")
  const tipo = String(fd.get("tipo") ?? "") as TipoAnexo
  if (!TIPOS_ANEXO.includes(tipo)) return { erro: "Tipo de folha inválido." }
  const arquivo = fd.get("arquivo")
  return rodar(congressoId, tipo, (ctx) =>
    anexar(ctx, {
      tipo,
      alvoId: String(fd.get("alvo_id") ?? ""),
      descricao: String(fd.get("descricao") ?? "") || null,
      arquivo: arquivo instanceof File ? arquivo : null,
    })
  )
}

export async function retirarAnexoAction(congressoId: string, id: string, motivo: string): Promise<Resp> {
  const tipo = await tipoDoAnexo(congressoId, id)
  if (!tipo) return { erro: "Folha não encontrada." }
  return rodar(congressoId, tipo, (ctx) => retirarAnexo(ctx, id, String(motivo ?? "")))
}

export async function lancarListaAction(
  congressoId: string,
  d: { sessaoId: string; participanteIds: string[]; entradaEm: string | null; anexoId: string | null }
): Promise<Resp & { recusadas?: { nome: string; motivo: string }[] }> {
  return rodar(congressoId, "presenca", (ctx) =>
    lancarListaDePapel(ctx, {
      sessaoId: String(d.sessaoId ?? ""),
      participanteIds: Array.isArray(d.participanteIds) ? d.participanteIds.map(String) : [],
      entradaEm: d.entradaEm ? String(d.entradaEm) : null,
      anexoId: d.anexoId ? String(d.anexoId) : null,
    })
  )
}

export async function desfazerLoteAction(congressoId: string, loteId: string): Promise<Resp> {
  return rodar(congressoId, "presenca", (ctx) => desfazerLote(ctx, String(loteId ?? "")))
}
