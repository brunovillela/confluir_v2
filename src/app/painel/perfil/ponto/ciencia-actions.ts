"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { responderCiencia } from "@/lib/db/ponto-ciencia"

/** O funcionário dá ciência do espelho do mês: de acordo, ou contesta (Onda 4 — 29/11/2026). */
export async function responderCienciaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const h = await headers()
  const r = await responderCiencia(sessao, {
    registroId: String(f.get("registro_id") ?? ""),
    hashVisto: String(f.get("hash") ?? "") || null,
    resposta: String(f.get("resposta") ?? ""),
    motivo: String(f.get("motivo") ?? ""),
    ip: h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null,
    navegador: h.get("user-agent"),
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel/pessoal/ponto/ciencia")
  revalidatePath("/painel")
  return { ok: r.ok }
}
