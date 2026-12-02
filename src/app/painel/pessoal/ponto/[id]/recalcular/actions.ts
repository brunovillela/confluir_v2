"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { aplicarRecalculoRemessa } from "@/lib/db/ponto-recalculo-remessa"
import { mensagemErro } from "@/lib/erro-amigavel"

/** Recalcular a remessa inteira pelas marcações (01/12/2026). */
export async function aplicarRecalculoRemessaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const remessa = String(f.get("remessa_id") ?? "").trim()
  const ids = [...new Set(f.getAll("registro").map(String).filter(Boolean))]
  if (!remessa) return { erro: "Remessa inválida." }
  if (!ids.length) return { erro: "Marque ao menos um registro." }
  const cascata = f.get("cascata") === "on"
  let r: Awaited<ReturnType<typeof aplicarRecalculoRemessa>>
  try {
    r = await aplicarRecalculoRemessa(remessa, ids, cascata, String(sessao.usuario.id))
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/pessoal/ponto", "layout")
  const q = new URLSearchParams({ aplicados: String(r.aplicados ?? 0) })
  if (cascata) q.set("recalculadas", (r.recalculadas ?? []).join("|"))
  if (r.paradas?.length) q.set("parada", r.paradas.join(", "))
  if (r.falhas?.length) q.set("falhas", r.falhas.join("|"))
  redirect(`/painel/pessoal/ponto/${remessa}/recalcular?${q}`)
}
