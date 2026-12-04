"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { desfazerAplicacao } from "@/lib/db/ponto-desfazer"

/** Desfaz a última aplicação do AFD ou de um relatório em PDF (04/12/2026). */
export async function desfazerAplicacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const remessaId = String(f.get("remessa_id") ?? "")
  const lote = String(f.get("lote") ?? "")
  if (!remessaId || !lote) return { erro: "Aplicação inválida." }
  const r = await desfazerAplicacao(remessaId, lote)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/pessoal/ponto/${remessaId}`, "layout")
  revalidatePath("/painel/pessoal/ponto", "layout")
  return { ok: `${r.ok}${r.avisos?.length ? ` Atenção: ${r.avisos.join(" · ")}` : ""}` }
}
