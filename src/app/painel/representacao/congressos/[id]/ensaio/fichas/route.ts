import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import QRCode from "qrcode"

import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { fichasDoEnsaio } from "@/lib/db/congressos-ensaio"
import { formatarDataHora } from "@/lib/formato"
import { FichasEnsaioPDF } from "@/lib/pdf/fichas-ensaio"
import { origemAtual } from "@/lib/tenant-url"

export const runtime = "nodejs"
export const maxDuration = 60

/** Fichas dos participantes fictícios do ensaio (Fase 14), com o QR do link pessoal. Só existe no ensaio. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  await requirePermissao("congressos_gestao", ["congressos_credenciamento"])
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c || !c.ensaio) return new Response("Ensaio não encontrado.", { status: 404 })
  const [r, origem] = await Promise.all([fichasDoEnsaio(c), origemAtual()])
  if (r.erro || !r.fichas) return new Response(r.erro ?? "Sem fichas.", { status: 404 })
  const fichas = await Promise.all(
    r.fichas.map(async (f) => {
      const link = `${origem}/congresso/eu/${f.token}`
      return {
        nome: f.nome,
        detalhe: [f.papel, f.base, f.grupo].filter(Boolean).join(" · "),
        espera: f.situacao === "lista_espera",
        link,
        qrDataUri: await QRCode.toDataURL(link, { errorCorrectionLevel: "M", margin: 1, width: 240 }),
      }
    })
  )
  const buf = await renderToBuffer(
    createElement(FichasEnsaioPDF, { d: { congresso: c.nome, geradoEm: formatarDataHora(new Date().toISOString()), fichas } }) as Parameters<typeof renderToBuffer>[0]
  )
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="fichas-ensaio-${id.slice(0, 8)}.pdf"`, "Cache-Control": "no-store" },
  })
}
