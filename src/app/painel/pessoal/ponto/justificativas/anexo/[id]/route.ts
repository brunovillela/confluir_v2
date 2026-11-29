import { getSessaoPainel } from "@/lib/auth"
import { urlAnexoJustificativa } from "@/lib/db/ponto-justificativas"

/**
 * Comprovante de uma justificativa do ponto (Onda B — 29/11/2026): redireciona
 * para a URL assinada (10 min) se a pessoa pode ver — o próprio funcionário, a
 * gestão do Pessoal, ou o coordenador quando o motivo não é de saúde.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSessaoPainel()
  if (!sessao) return new Response("Sem acesso", { status: 403 })
  const { id } = await params
  const r = await urlAnexoJustificativa(sessao, id)
  if (!r.url) return new Response(r.erro ?? "Sem acesso", { status: 403 })
  return Response.redirect(r.url, 302)
}
