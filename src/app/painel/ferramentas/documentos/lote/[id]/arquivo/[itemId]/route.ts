import { requirePermissao } from "@/lib/auth"
import { urlArquivoDocumento } from "@/lib/db/documentos"
import { arquivoDoItem } from "@/lib/db/documentos-lote"

export const runtime = "nodejs"

/** Abre o PDF que espera conferência; só quem enviou. */
export async function GET(_req: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const url = await urlArquivoDocumento(await arquivoDoItem((await params).itemId, String(sessao.usuario.id)), 60)
  if (!url) return new Response("Este arquivo não está mais no envio.", { status: 404 })
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store" } })
}
