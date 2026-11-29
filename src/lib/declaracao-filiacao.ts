import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import QRCode from "qrcode"

import type { DadosCarteirinha } from "@/lib/db/carteirinha"
import { hojeSP } from "@/lib/db/comum"
import { logoDataUri } from "@/lib/db/oficios-assinatura"
import { listarSedes, obterOrganizacao, urlLogo } from "@/lib/db/organizacao"
import { formatarCnpjCpf } from "@/lib/formato"
import { DeclaracaoFiliacaoPDF } from "@/lib/pdf/declaracao-filiacao"

/**
 * O PDF da declaração de filiação — o mesmo documento no portal (emitido pelo
 * filiado) e na ficha do filiado no painel (emitido pela entidade); muda só a
 * frase de quem emitiu.
 */
export async function pdfDeclaracaoFiliacao(
  dados: DadosCarteirinha,
  emitidaPor: "filiado" | "entidade"
): Promise<Uint8Array> {
  const [org, sedes] = await Promise.all([
    obterOrganizacao().catch(() => null),
    listarSedes().catch(() => ({ disponivel: false, sedes: [] as { cidade: string | null }[] })),
  ])
  const cidade = sedes.sedes.find((x) => x.cidade)?.cidade ?? null
  const [logo, qr] = await Promise.all([
    logoDataUri(urlLogo(org?.logomarca ?? null)),
    dados.urlVerificacao
      ? QRCode.toDataURL(dados.urlVerificacao, { errorCorrectionLevel: "M", margin: 1, width: 256 })
      : Promise.resolve(null),
  ])
  const elemento = createElement(DeclaracaoFiliacaoPDF, {
    dados,
    org: {
      nomeRazao: org?.nomeRazao ?? org?.nomeFantasia ?? null,
      cnpjCpf: org?.cnpjCpf ? formatarCnpjCpf(org.cnpjCpf) : null,
      cidade,
      logoDataUri: logo,
    },
    qrDataUri: qr,
    emitidaEm: hojeSP(),
    emitidaPor,
  }) as Parameters<typeof renderToBuffer>[0]
  return new Uint8Array(await renderToBuffer(elemento))
}
