import { NextResponse } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { PERMISSAO_DO_ANEXO } from "@/lib/congressos/papel"
import { obterCongresso } from "@/lib/db/congressos"
import { anexoParaAbrir } from "@/lib/db/congressos-papel"
import { podeAcessar } from "@/lib/permissoes"

export const runtime = "nodejs"

/**
 * Abre a folha em papel anexada (Fase 12): confere a permissão do tipo e
 * redireciona para um link assinado de 2 minutos. A folha de moção mostra os
 * nomes de quem assinou: nunca sai por link pessoal nem página pública.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; anexoId: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao) return new NextResponse("Sem acesso.", { status: 403 })
  const { id, anexoId } = await params
  const c = await obterCongresso(id)
  if (!c) return new NextResponse("Congresso não encontrado.", { status: 404 })
  const a = await anexoParaAbrir(c, anexoId)
  if (!a) return new NextResponse("Folha não encontrada.", { status: 404 })
  const [principal, outras] = PERMISSAO_DO_ANEXO[a.tipo]
  if (!podeAcessar(sessao.permissoes, principal as never, outras as never)) return new NextResponse("Sem acesso.", { status: 403 })
  return NextResponse.redirect(a.url, { headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } })
}
