import "server-only"

/**
 * Congressos — modo "participa" (Fase 8B).
 *
 * Quando a entidade não promove o evento e só envia delegação (Resende
 * reserva 2 vagas a cada sindicato): as teses que a delegação leva e o
 * resultado obtido lá, o relato de cada delegado na volta (pelo link pessoal)
 * e a síntese da coordenação. A delegação em si é a lista de participantes.
 */

import { naDelegacao, separarTeses, type ResultadoTese } from "@/lib/congressos/eleicoes"
import type { Congresso } from "@/lib/db/congressos"
import { dadosDoDia } from "@/lib/db/congressos-dia"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Contexto = ContextoRelatoria
const agoraIso = () => new Date().toISOString()

export type Tese = { id: string; texto: string; eixo: string | null; ordem: number; resultado: ResultadoTese; observacao: string | null }

export async function listarTeses(c: Congresso, tenantId?: string): Promise<Tese[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_teses")
    .select("id, texto, eixo, ordem, resultado, observacao")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .order("ordem")
    .order("created_at")
  return (data ?? []).map((t) => ({
    id: t.id as string,
    texto: t.texto as string,
    eixo: (t.eixo as string | null) ?? null,
    ordem: t.ordem as number,
    resultado: t.resultado as ResultadoTese,
    observacao: (t.observacao as string | null) ?? null,
  }))
}

/** Cola as teses (uma por parágrafo). */
export async function adicionarTeses(ctx: Contexto, texto: string, eixo: string | null): Promise<{ erro?: string; criadas?: number }> {
  const teses = separarTeses(texto)
  if (!teses.length) return { erro: "Cole ao menos uma tese (uma por parágrafo)." }
  const admin = await createAdminClient()
  const { count } = await admin.from("congresso_teses").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id)
  const { error } = await admin.from("congresso_teses").insert(
    teses.map((t, i) => ({ emp_proprietaria_id: ctx.tenantId, congresso_id: ctx.c.id, texto: t, eixo: eixo?.trim() || null, ordem: (count ?? 0) + i + 1 }))
  )
  return error ? { erro: mensagemErro(error) } : { criadas: teses.length }
}

export async function resultadoDaTese(ctx: Contexto, id: string, resultado: ResultadoTese, observacao: string | null): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_teses")
    .update({ resultado, observacao: observacao?.trim() || null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", id)
  return error ? { erro: mensagemErro(error) } : {}
}

export async function excluirTese(ctx: Contexto, id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_teses").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).eq("id", id)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Relatos ─────────────────────────────────────────────────────────────────

export type Relato = { participanteId: string; nome: string; papel: string | null; texto: string; enviadoEm: string }

export async function dadosDoRelato(c: Congresso): Promise<{ relatos: Relato[]; sintese: string | null; sinteseEm: string | null; sintesePor: string | null; semRelato: string[]; confirmados: number; delegacao: number }> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data }, { data: cg }, d] = await Promise.all([
    admin.from("congresso_relatos").select("participante_id, texto, enviado_em, updated_at").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("enviado_em"),
    admin.from("congressos").select("relato_sintese, relato_em, relato_por").eq("emp_proprietaria_id", emp).eq("id", c.id).single(),
    dadosDoDia(c.id),
  ])
  const porId = new Map(d.participantes.map((p) => [p.id, p]))
  const relatos = (data ?? []).map((r) => {
    const p = porId.get(r.participante_id as string)
    const papel = p?.papelId ? d.papelPorId.get(p.papelId) : undefined
    return {
      participanteId: r.participante_id as string,
      nome: p ? (p.nomeSocial ?? p.nome) : "—",
      papel: papel?.nome ?? null,
      texto: r.texto as string,
      enviadoEm: ((r.updated_at as string | null) ?? r.enviado_em) as string,
    }
  })
  const enviaram = new Set(relatos.map((r) => r.participanteId))
  const semRelato = d.participantes
    .filter((p) => naDelegacao(p.situacao) && !enviaram.has(p.id))
    .map((p) => p.nomeSocial ?? p.nome)
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
  return {
    relatos,
    sintese: (cg?.relato_sintese as string | null) ?? null,
    sinteseEm: (cg?.relato_em as string | null) ?? null,
    sintesePor: (cg?.relato_por as string | null) ?? null,
    semRelato,
    confirmados: d.participantes.filter((p) => p.situacao === "confirmado").length,
    /** Quem deve o relato (inscrito ou confirmado): é a base do contador "N de M" e da lista de quem falta. */
    delegacao: d.participantes.filter((p) => naDelegacao(p.situacao)).length,
  }
}

export async function meuRelato(congressoId: string, tenantId: string, participanteId: string): Promise<{ texto: string; enviadoEm: string } | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_relatos")
    .select("texto, enviado_em, updated_at")
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", congressoId)
    .eq("participante_id", participanteId)
    .maybeSingle()
  return data ? { texto: data.texto as string, enviadoEm: ((data.updated_at as string | null) ?? data.enviado_em) as string } : null
}

/** O delegado envia (ou corrige) o relato pelo link pessoal. */
export async function enviarRelato(c: Congresso, tenantId: string, participanteId: string, texto: string): Promise<{ erro?: string }> {
  if (c.modo !== "participa") return { erro: "O relato é para eventos de que a entidade participa." }
  const t = texto.trim()
  if (t.length < 20) return { erro: "Escreva um pouco mais: o que foi debatido, o que foi aprovado e o que a delegação levou." }
  if (t.length > 20000) return { erro: "O relato passou de 20 mil caracteres: resuma ou divida em tópicos." }
  const admin = await createAdminClient()
  // Mesma regra do cartão "Seu relato" e do contador do painel: só quem está na delegação.
  const { data: p, error: ep } = await admin.from("congresso_participantes").select("situacao").eq("emp_proprietaria_id", tenantId).eq("congresso_id", c.id).eq("id", participanteId).maybeSingle()
  if (ep) return { erro: mensagemErro(ep) }
  if (!naDelegacao(p?.situacao as string | undefined)) return { erro: "O relato é de quem está na delegação: a sua inscrição não está ativa." }
  const atual = await meuRelato(c.id, tenantId, participanteId)
  const { error } = atual
    ? await admin.from("congresso_relatos").update({ texto: t, updated_at: agoraIso() }).eq("emp_proprietaria_id", tenantId).eq("congresso_id", c.id).eq("participante_id", participanteId)
    : await admin.from("congresso_relatos").insert({ emp_proprietaria_id: tenantId, congresso_id: c.id, participante_id: participanteId, texto: t })
  return error ? { erro: mensagemErro(error) } : {}
}

export async function salvarSintese(ctx: Contexto, texto: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const t = texto.trim()
  const { error } = await admin
    .from("congressos")
    .update({ relato_sintese: t || null, relato_em: t ? agoraIso() : null, relato_por: t ? ctx.autor.nome : null })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", ctx.c.id)
  return error ? { erro: mensagemErro(error) } : {}
}
