import { requirePermissao } from "@/lib/auth"
import { pdfDaFichaDePresenca } from "@/lib/db/ficha-presenca"

export const runtime = "nodejs"

/** Ficha de presença da turma, para imprimir e assinar. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string; turmaId: string }> }) {
  await requirePermissao("pessoal_gestao")
  const { id, turmaId } = await params
  const pdf = await pdfDaFichaDePresenca(id, turmaId)
  if (!pdf) return new Response("Turma não encontrada ou sem participantes.", { status: 404 })
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="ficha-de-presenca.pdf"',
      "Cache-Control": "no-store",
    },
  })
}
