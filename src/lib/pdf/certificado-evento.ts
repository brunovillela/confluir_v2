import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import QRCode from "qrcode"

import type { CertificadoEvento } from "@/lib/db/eventos-certificados"
import { periodoDoEvento } from "@/lib/db/eventos-certificados"
import type { Evento } from "@/lib/db/eventos"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarData } from "@/lib/formato"
import { CertificadosPDF } from "@/lib/pdf/certificado-congresso"
import { logoDataUri } from "@/lib/pdf/logo-pdf"

/** O texto depois do nome: evento, quando, onde e, em vários dias, em quantos esteve. */
export function descricaoCertificadoEvento(
  evento: Pick<Evento, "titulo" | "inicio" | "termino" | "local">,
  c: Pick<CertificadoEvento, "diasPresente" | "totalDias">
): string {
  const periodo = periodoDoEvento(evento)
  return [
    `participou do evento “${(evento.titulo ?? "Evento").trim()}”`,
    periodo ? `, realizado ${periodo}` : "",
    evento.local ? `, em ${evento.local}` : "",
    c.totalDias > 1 ? `, com presença em ${c.diasPresente} de ${c.totalDias} dias` : "",
  ].join("")
}

/** PDF com um certificado por página (A4 deitado), com o QR de /verificar. */
export async function pdfCertificadosEvento(
  evento: Evento,
  certificados: CertificadoEvento[],
  origem: string
): Promise<Buffer> {
  const org = await obterOrganizacao().catch(() => null)
  const itens = await Promise.all(
    certificados.map(async (c) => {
      const url = `${origem}/verificar/${c.codigo}`
      return {
        nome: c.nome,
        condicao: "",
        frequencia: null,
        codigo: c.codigo,
        verificarUrl: url,
        qrDataUri: await QRCode.toDataURL(url, { margin: 1, width: 200 }),
        descricao: descricaoCertificadoEvento(evento, c),
        emitidoEm: formatarData(c.emitidoEm),
      }
    })
  )
  return renderToBuffer(
    createElement(CertificadosPDF, {
      d: {
        entidade: org?.nomeFantasia ?? org?.nomeRazao ?? null,
        logo: await logoDataUri(org?.logoUrl ?? null),
        congresso: evento.titulo ?? "Evento",
        periodo: null,
        local: null,
        // A data da emissão do primeiro (no PDF de um só, a dele).
        emitidoEm: certificados[0] ? formatarData(certificados[0].emitidoEm) : formatarData(new Date().toISOString()),
        certificados: itens,
      },
    }) as Parameters<typeof renderToBuffer>[0]
  )
}
