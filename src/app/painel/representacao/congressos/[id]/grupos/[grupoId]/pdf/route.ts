import { getSessaoPainel } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDoGrupo } from "@/lib/db/congressos-relatoria"
import { podeAcessar } from "@/lib/permissoes"
import { pdfDoRelatorioDoGrupo, respostaPdfDoGrupo } from "@/lib/pdf/relatorio-grupo-render"

export const runtime = "nodejs"
export const maxDuration = 30

/** Relatório do grupo em PDF, para imprimir e colher as assinaturas (Fase 12). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; grupoId: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "congressos_relatoria", ["congressos_gestao"])) return new Response("Sem acesso.", { status: 403 })
  const { id, grupoId } = await params
  const c = await obterCongresso(id)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  const d = await dadosDoGrupo(c, grupoId)
  if (!d) return new Response("Grupo não encontrado.", { status: 404 })
  return respostaPdfDoGrupo(await pdfDoRelatorioDoGrupo(c, d), grupoId)
}
