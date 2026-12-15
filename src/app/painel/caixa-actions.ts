"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { definirAcompanhamento } from "@/lib/db/caixa-responsaveis"

/**
 * "Acompanhar" e "Deixar de acompanhar" uma fila da Caixa de entrada que tem
 * outro responsável (lib/caixa-filas.ts). Vale só para a própria pessoa: a
 * fila volta (ou sai) da Caixa dela e dos avisos de pedido novo.
 */
export async function acompanharFilaAction(fila: string, acompanhar: boolean): Promise<{ erro?: string }> {
  const sessao = await requireSessaoPainel()
  const r = await definirAcompanhamento(String(sessao.usuario.id), fila, acompanhar)
  if (!r.erro) revalidatePath("/painel", "layout")
  return r
}
