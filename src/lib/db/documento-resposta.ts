import "server-only"

import { pdfDaRevisao } from "@/lib/db/documento-pdf"
import { urlArquivoDocumento } from "@/lib/db/documentos"
import type { VersaoAcessivel } from "@/lib/db/documentos-acesso"

/** Entrega a versão já liberada: o PDF do texto ou o arquivo, por um link que dura um minuto. */
export async function respostaDaVersao(v: VersaoAcessivel): Promise<Response> {
  if (v.controlado) {
    const r = await pdfDaRevisao(v.id)
    if (!r) return new Response("Documento não encontrado.", { status: 404 })
    return new Response(new Uint8Array(r.pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="${r.nome}"`,
        "cache-control": "no-store",
      },
    })
  }
  if (v.descartada) return new Response("O arquivo desta versão foi descartado depois do prazo de guarda.", { status: 410 })
  const url = await urlArquivoDocumento(v.arquivo, 60)
  if (!url) return new Response("Este documento não tem arquivo.", { status: 404 })
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "no-store" } })
}
