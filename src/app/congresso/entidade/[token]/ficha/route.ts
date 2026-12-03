import { respostaDaFicha } from "@/app/painel/representacao/congressos/ficha-indicacao"
import { obterCongresso } from "@/lib/db/congressos"
import { entidadePeloLink } from "@/lib/db/congressos-entidades"
import { tenantAtual } from "@/lib/tenant"

/** Ficha da indicação pelo link da entidade. */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const tenantId = await tenantAtual()
  const acesso = await entidadePeloLink(token, tenantId)
  if (!acesso) return new Response("Link inválido.", { status: 404 })
  const c = await obterCongresso(acesso.congressoId)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  return respostaDaFicha(c, tenantId, acesso.entidade.id)
}
