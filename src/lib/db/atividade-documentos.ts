import "server-only"

import { lerEmLotes, texto } from "@/lib/db/comum"
import { mensagemErro } from "@/lib/erro-amigavel"
import { opcoesDeProcedimento } from "@/lib/db/documentos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/** Documentos que dizem como a atividade é feita (Pessoal › Atribuições). */

export type DocumentoDaAtividade = { id: string; atividadeId: string; nome: string; versaoId: string | null }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Dos restritos, só diz que existe: o título não aparece fora de quem tem acesso. */
export async function documentosDasAtividades(atividades: string[]): Promise<DocumentoDaAtividade[]> {
  if (atividades.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  type Linha = { id: string; atividade_id: string; documento_id: string; documento: Record<string, unknown> | Record<string, unknown>[] | null }
  const linhas = await lerEmLotes<Linha>((de, ate) =>
    admin
      .from("pessoal_atividade_documentos")
      .select("id, atividade_id, documento_id, documento:fa_documentos(documento, codigo, restrito, situacao)")
      .eq("emp_proprietaria_id", emp)
      .in("atividade_id", atividades)
      .order("id")
      .range(de, ate)
  )
  const abertos = linhas.map((l) => ({ ...l, doc: Array.isArray(l.documento) ? l.documento[0] : l.documento }))
  const ids = [...new Set(abertos.filter((l) => l.doc?.situacao === "ativo" && l.doc.restrito !== true).map((l) => l.documento_id))]
  const { data: vigentes, error } = ids.length
    ? await admin.from("fa_documentos_versao").select("id, documento_id").eq("situacao", "vigente").in("documento_id", ids)
    : { data: [], error: null }
  if (error) throw error
  const versao = new Map((vigentes ?? []).map((v) => [String(v.documento_id), String(v.id)]))
  return abertos
    .map((l) => ({
      id: l.id,
      atividadeId: l.atividade_id,
      nome: l.doc?.restrito === true ? "Documento de acesso restrito" : [texto(l.doc?.codigo), texto(l.doc?.documento) ?? "(sem título)"].filter(Boolean).join(" · "),
      versaoId: versao.get(l.documento_id) ?? null,
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}

export async function vincularDocumento(atividadeId: string, documentoId: string): Promise<{ erro?: string }> {
  if (!UUID.test(atividadeId)) return { erro: "Atividade inválida." }
  if (!(await opcoesDeProcedimento()).some((o) => o.id === documentoId)) return { erro: "Escolha um documento em uso." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("pessoal_atividade_documentos")
    .insert({ atividade_id: atividadeId, documento_id: documentoId, emp_proprietaria_id: await tenantAtual() })
  return error ? { erro: error.code === "23505" ? "Este documento já está na atividade." : mensagemErro(error) } : {}
}

export async function desvincularDocumento(id: string): Promise<{ erro?: string }> {
  if (!UUID.test(id)) return { erro: "Registro inválido." }
  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_atividade_documentos").delete().eq("id", id).eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: mensagemErro(error) } : {}
}
