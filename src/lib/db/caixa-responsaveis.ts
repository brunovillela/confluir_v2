import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { areaDaFila, areaPorId, type Responsaveis } from "@/lib/caixa-filas"
import { esquemaAusente, texto } from "@/lib/db/comum"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Responsáveis pelas filas da Caixa de entrada e as filas que cada pessoa
 * acompanha (migração 20261215190843; regra em lib/caixa-filas.ts). Sem as
 * tabelas, as leituras vêm vazias e tudo segue como antes.
 */

const RESPONSAVEIS = "plataforma_filas_responsaveis"
const ACOMPANHADAS = "plataforma_filas_acompanhadas"

function avisarFalha(onde: string, error: { message?: string; code?: string } | null) {
  if (error && !esquemaAusente(error)) console.error(`${onde}:`, error.message)
}

/**
 * Responsáveis da entidade, por alvo ('area:<id>' ou 'fila:<chave>'). Quem foi
 * desligado ou inativado não conta: a fila não pode ficar com um responsável
 * que não recebe mais nada (ela volta a ir para todos com acesso).
 */
export async function lerResponsaveis(client: SupabaseClient, emp: string): Promise<Responsaveis> {
  try {
    const { data, error } = await client
      .from(RESPONSAVEIS)
      .select("alvo, usuario_id, usuario:usuarios!plataforma_filas_responsaveis_usuario_id_fkey(inativo, deletado)")
      .eq("emp_proprietaria_id", emp)
      .limit(1000)
    if (error) {
      avisarFalha("lerResponsaveis", error)
      return new Map()
    }
    const mapa = new Map<string, string[]>()
    for (const l of (data ?? []) as Record<string, unknown>[]) {
      const u = (Array.isArray(l.usuario) ? l.usuario[0] : l.usuario) as Record<string, unknown> | null
      if (!u || u.inativo === true || u.deletado === true) continue
      const alvo = String(l.alvo)
      mapa.set(alvo, [...(mapa.get(alvo) ?? []), String(l.usuario_id)])
    }
    return mapa
  } catch (e) {
    console.error("lerResponsaveis:", e)
    return new Map()
  }
}

/** Filas que a pessoa acompanha sem ser a responsável. */
export async function filasAcompanhadas(client: SupabaseClient, emp: string, usuarioId: string): Promise<Set<string>> {
  try {
    const { data, error } = await client
      .from(ACOMPANHADAS)
      .select("fila")
      .eq("emp_proprietaria_id", emp)
      .eq("usuario_id", usuarioId)
    if (error) {
      avisarFalha("filasAcompanhadas", error)
      return new Set()
    }
    return new Set((data ?? []).map((l) => String(l.fila)))
  } catch (e) {
    console.error("filasAcompanhadas:", e)
    return new Set()
  }
}

/** Quem acompanha a fila (para os avisos de pedido novo). */
export async function acompanhantesDaFila(client: SupabaseClient, emp: string, fila: string): Promise<Set<string>> {
  try {
    const { data, error } = await client
      .from(ACOMPANHADAS)
      .select("usuario_id")
      .eq("emp_proprietaria_id", emp)
      .eq("fila", fila)
    if (error) {
      avisarFalha("acompanhantesDaFila", error)
      return new Set()
    }
    return new Set((data ?? []).map((l) => String(l.usuario_id)))
  } catch (e) {
    console.error("acompanhantesDaFila:", e)
    return new Set()
  }
}

// ── Página "Quem cuida de quê" ───────────────────────────────────────────────

export type PessoaResponsavel = { id: string; nome: string; ativo: boolean }

/** Responsáveis com nome, por alvo, e se as tabelas existem. */
export async function responsaveisComNomes(): Promise<{
  disponivel: boolean
  porAlvo: Map<string, PessoaResponsavel[]>
}> {
  const client = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await client
    .from(RESPONSAVEIS)
    .select("alvo, usuario_id, usuario:usuarios!plataforma_filas_responsaveis_usuario_id_fkey(nome_completo, nome_guerra, inativo, deletado)")
    .eq("emp_proprietaria_id", emp)
    .limit(1000)
  if (error) {
    avisarFalha("responsaveisComNomes", error)
    return { disponivel: !esquemaAusente(error), porAlvo: new Map() }
  }
  const porAlvo = new Map<string, PessoaResponsavel[]>()
  for (const l of (data ?? []) as Record<string, unknown>[]) {
    const u = (Array.isArray(l.usuario) ? l.usuario[0] : l.usuario) as Record<string, unknown> | null
    const pessoa = {
      id: String(l.usuario_id),
      nome: texto(u?.nome_guerra) ?? texto(u?.nome_completo) ?? "Pessoa removida",
      ativo: !!u && u.inativo !== true && u.deletado !== true,
    }
    const alvo = String(l.alvo)
    porAlvo.set(alvo, [...(porAlvo.get(alvo) ?? []), pessoa])
  }
  for (const lista of porAlvo.values()) lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  return { disponivel: true, porAlvo }
}

function alvoValido(alvo: string): boolean {
  const [tipo, id] = alvo.split(":")
  if (tipo === "area") return !!areaPorId(id ?? "")
  if (tipo === "fila") return !!areaDaFila(id ?? "")
  return false
}

/**
 * Troca os responsáveis de um alvo pela lista dada (vazia = sem responsável).
 * Quem pode nomear é conferido na action.
 */
export async function definirResponsaveis(
  alvo: string,
  usuarioIds: string[],
  criadoPor: string
): Promise<{ erro?: string }> {
  if (!alvoValido(alvo)) return { erro: "Área ou fila desconhecida — recarregue a página." }
  const client = await createAdminClient()
  const emp = await tenantAtual()
  const ids = [...new Set(usuarioIds.filter(Boolean))]
  const { data: atuais, error } = await client
    .from(RESPONSAVEIS)
    .select("id, usuario_id")
    .eq("emp_proprietaria_id", emp)
    .eq("alvo", alvo)
  if (error) return { erro: mensagemErro(error) }
  const saem = (atuais ?? []).filter((l) => !ids.includes(String(l.usuario_id))).map((l) => String(l.id))
  const jaEstao = new Set((atuais ?? []).map((l) => String(l.usuario_id)))
  const entram = ids.filter((id) => !jaEstao.has(id))
  if (saem.length) {
    const { error: e } = await client.from(RESPONSAVEIS).delete().in("id", saem)
    if (e) return { erro: mensagemErro(e) }
  }
  if (entram.length) {
    const { error: e } = await client
      .from(RESPONSAVEIS)
      .insert(entram.map((usuario_id) => ({ emp_proprietaria_id: emp, alvo, usuario_id, criado_por: criadoPor })))
    if (e) return { erro: mensagemErro(e) }
  }
  return {}
}

/** Liga ou desliga "Acompanhar" de uma fila para a própria pessoa. */
export async function definirAcompanhamento(
  usuarioId: string,
  fila: string,
  acompanhar: boolean
): Promise<{ erro?: string }> {
  if (!areaDaFila(fila)) return { erro: "Fila desconhecida — recarregue a página." }
  const client = await createAdminClient()
  const emp = await tenantAtual()
  if (acompanhar) {
    const { error } = await client
      .from(ACOMPANHADAS)
      .upsert({ emp_proprietaria_id: emp, usuario_id: usuarioId, fila }, {
        onConflict: "emp_proprietaria_id,usuario_id,fila",
        ignoreDuplicates: true,
      })
    return error ? { erro: mensagemErro(error) } : {}
  }
  const { error } = await client
    .from(ACOMPANHADAS)
    .delete()
    .eq("emp_proprietaria_id", emp)
    .eq("usuario_id", usuarioId)
    .eq("fila", fila)
  return error ? { erro: mensagemErro(error) } : {}
}

