import { getSessaoPainel } from "@/lib/auth"
import { obterEncaminhamento, pdfTermo } from "@/lib/db/juridico-encaminhamentos"
import { podeAcessar } from "@/lib/permissoes"

export const runtime = "nodejs"
export const maxDuration = 30

/** O termo para a pessoa assinar em papel. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "juridico_geral", ["juridico_gestao", "juridico_homologacoes"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const e = await obterEncaminhamento((await params).id)
  const pdf = e ? await pdfTermo(e) : null
  if (!pdf) return new Response("Documento não encontrado.", { status: 404 })
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": 'inline; filename="termo-de-autorizacao.pdf"', "Cache-Control": "no-store" },
  })
}
