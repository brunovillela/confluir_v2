import { requireSessaoPainel } from "@/lib/auth"
import { versaoParaAbrir } from "@/lib/db/documentos-acesso"
import { respostaDaVersao } from "@/lib/db/documento-resposta"

export const runtime = "nodejs"

/**
 * Abre o arquivo de uma versão (PDF enviado ou gerado do texto). Fica no Meu
 * perfil, fora do módulo Ferramentas: quem consulta ou aprova não precisa ter
 * a área. O link não carrega acesso: cada abertura confere quem está pedindo.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ versaoId: string }> }) {
  const sessao = await requireSessaoPainel()
  const { versaoId } = await params
  if (!/^[0-9a-f-]{36}$/i.test(versaoId)) return new Response("Documento não encontrado.", { status: 404 })
  const v = await versaoParaAbrir(sessao, { versaoId })
  if (!v) return new Response("Este documento não existe ou você não tem acesso a ele.", { status: 404 })
  return respostaDaVersao(v)
}
