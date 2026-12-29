import { requirePermissao } from "@/lib/auth"
import { lerItem } from "@/lib/db/documentos-lote"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Lê um arquivo do envio em lote. É rota, e não action, porque o navegador
 * manda as actions uma por vez, e aqui a tela lê três arquivos ao mesmo tempo.
 */
export async function POST(req: Request) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const { itemId } = (await req.json().catch(() => ({}))) as { itemId?: unknown }
  const item = await lerItem(String(itemId ?? ""), String(sessao.usuario.id))
  return item ? Response.json({ item }) : Response.json({ erro: "Arquivo não encontrado neste envio." }, { status: 404 })
}
