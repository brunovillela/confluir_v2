import { obterEvento } from "@/lib/db/eventos"
import { certificadoDaInscricao } from "@/lib/db/eventos-certificados"
import { obterInscricaoPorToken } from "@/lib/db/eventos-publico"
import { pdfCertificadosEvento } from "@/lib/pdf/certificado-evento"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

export const runtime = "nodejs"

/**
 * O certificado da própria pessoa, pela página da inscrição (29/11/2026):
 * devolve o emitido ou emite na hora, se o evento emite certificado, já
 * terminou e a inscrição teve presença registrada.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const tenantId = await tenantAtual()
  const insc = await obterInscricaoPorToken(token, tenantId)
  if (!insc || insc.anonimizada) return new Response("Inscrição não encontrada.", { status: 404 })
  const evento = await obterEvento(insc.eventoId)
  if (!evento) return new Response("Evento não encontrado.", { status: 404 })
  const r = await certificadoDaInscricao(evento, insc.id, tenantId)
  if (!r.certificado) {
    return new Response(r.motivo ?? "Certificado indisponível.", {
      status: 403,
      headers: { "content-type": "text/plain; charset=utf-8" },
    })
  }
  const pdf = await pdfCertificadosEvento(evento, [r.certificado], await origemAtual())
  return new Response(new Uint8Array(pdf), {
    headers: {
      "content-type": "application/pdf",
      "content-disposition": `inline; filename="certificado-${evento.slug || "evento"}.pdf"`,
      "referrer-policy": "no-referrer",
      "cache-control": "private, no-store",
    },
  })
}
