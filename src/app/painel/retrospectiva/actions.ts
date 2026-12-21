"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { marcarMinhaRetrospectivaVista } from "@/lib/db/retrospectiva"

/**
 * A pessoa abriu a sua retrospectiva: a faixa do painel deixa de aparecer
 * para ela. Chamada pelos stories já montados no navegador (nunca na
 * renderização da página, que um prefetch poderia disparar); a pessoa é a
 * da sessão, nunca um parâmetro.
 */
export async function marcarRetrospectivaVistaAction(): Promise<void> {
  const { usuario } = await requireSessaoPainel()
  await marcarMinhaRetrospectivaVista(String(usuario.id))
  revalidatePath("/painel")
}
