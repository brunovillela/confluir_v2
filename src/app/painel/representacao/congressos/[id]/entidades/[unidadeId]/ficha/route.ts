import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { tenantAtual } from "@/lib/tenant"

import { respostaDaFicha } from "../../../../ficha-indicacao"

/** Ficha da indicação de uma entidade, no painel. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; unidadeId: string }> }) {
  await requirePermissao("congressos_gestao")
  const { id, unidadeId } = await params
  const c = await obterCongresso(id)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  return respostaDaFicha(c, await tenantAtual(), unidadeId)
}
