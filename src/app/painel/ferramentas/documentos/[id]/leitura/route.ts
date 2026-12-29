import { requirePermissao } from "@/lib/auth"
import { acessoAoDocumento } from "@/lib/db/documentos-acesso"
import { pdfDaListaDeLeitura } from "@/lib/db/documentos-leitura-pdf"

export const runtime = "nodejs"

/** Lista de ciência do documento: quem confirmou a leitura e quem falta. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("ferramentas_documentos_edicao", ["ferramentas_documentos_gestao"])
  const { id } = await params
  const { abre } = await acessoAoDocumento(String(sessao.usuario.id), id)
  const pdf = abre ? await pdfDaListaDeLeitura(id) : null
  if (!pdf) return new Response("Documento não encontrado ou sem confirmação de leitura.", { status: 404 })
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="lista-de-leitura.pdf"',
      "Cache-Control": "no-store",
    },
  })
}
