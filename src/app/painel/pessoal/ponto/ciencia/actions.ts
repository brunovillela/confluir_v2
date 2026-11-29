"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { responderContestacao } from "@/lib/db/ponto-ciencia"

/** O Pessoal responde à contestação do espelho (Onda 4 do ponto, 29/11/2026). */
export async function responderContestacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const r = await responderContestacao(sessao, {
    cienciaId: String(f.get("ciencia_id") ?? ""),
    decisao: String(f.get("decisao") ?? ""),
    resposta: String(f.get("resposta") ?? ""),
  })
  if (r.erro) return { erro: r.erro }
  const remessa = String(f.get("remessa_id") ?? "")
  revalidatePath("/painel/pessoal/ponto/ciencia")
  if (remessa) revalidatePath(`/painel/pessoal/ponto/${remessa}/ciencia`)
  revalidatePath("/painel")
  return { ok: r.ok }
}
