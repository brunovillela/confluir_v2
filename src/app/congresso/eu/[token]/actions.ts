"use server"

import { presencaPeloCodigoDaSala } from "@/lib/db/congressos-dia"
import { tenantAtual } from "@/lib/tenant"

/** Presença pelo código da sala, feita pela própria pessoa no link pessoal. */
export async function presencaNaSalaAction(d: { token: string; texto: string }): Promise<{ erro?: string; ok?: string }> {
  const tenantId = await tenantAtual()
  const r = await presencaPeloCodigoDaSala(tenantId, d.token, d.texto)
  if (r.erro) return { erro: r.erro }
  return { ok: r.jaEstava ? `Sua presença em "${r.sessao}" já estava registrada.` : `Presença registrada em "${r.sessao}".` }
}

/** Pesquisa de avaliação pelo link pessoal (Fase 11): uma vez por pessoa, anônima. */
export async function responderPesquisaAction(d: { token: string; respostas: Record<string, string> }): Promise<{ erro?: string; ok?: string }> {
  const { responderPesquisa } = await import("@/lib/db/congressos-depois")
  const tenantId = await tenantAtual()
  const bruto = d.respostas && typeof d.respostas === "object" ? d.respostas : {}
  return responderPesquisa(String(d.token ?? ""), tenantId, bruto)
}
