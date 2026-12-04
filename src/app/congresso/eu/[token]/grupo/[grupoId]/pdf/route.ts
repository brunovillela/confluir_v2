import { obterCongresso } from "@/lib/db/congressos"
import { acessoDeRelatoria, dadosDoGrupoPorLink } from "@/lib/db/congressos-relatoria"
import { pdfDoRelatorioDoGrupo, respostaPdfDoGrupo } from "@/lib/pdf/relatorio-grupo-render"
import { tenantAtual } from "@/lib/tenant"

export const runtime = "nodejs"
export const maxDuration = 30

/** Relatório do grupo em PDF pelo link pessoal: só quem tem função neste grupo (Fase 12). */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string; grupoId: string }> }): Promise<Response> {
  const { token, grupoId } = await params
  const tenantId = await tenantAtual()
  const acesso = await acessoDeRelatoria(token, tenantId, (id) => obterCongresso(id))
  if (!acesso) return new Response("Link inválido.", { status: 404 })
  const d = await dadosDoGrupoPorLink(acesso, grupoId)
  if (!d) return new Response("Grupo não encontrado.", { status: 404 })
  return respostaPdfDoGrupo(await pdfDoRelatorioDoGrupo(acesso.congresso, d), grupoId)
}
