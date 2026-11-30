import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { getSessaoPainel } from "@/lib/auth"
import { nomesDosUsuarios } from "@/lib/db/comum"
import { logoDataUri } from "@/lib/db/oficios-assinatura"
import { obterOrganizacao, urlLogo } from "@/lib/db/organizacao"
import { faixasHoraExtra } from "@/lib/db/ponto-config"
import { dossiesDaRemessa } from "@/lib/db/ponto-fiscalizacao"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import { DossiePontoPDF } from "@/lib/pdf/dossie-ponto"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Dossiê do ponto para fiscalização (Onda 5 — 29/11/2026): o PDF de uma
 * pessoa (?funcionario=) ou de todos da remessa.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "pessoal_gestao")) return new Response("Sem acesso", { status: 403 })
  const { id } = await params
  const funcionario = new URL(request.url).searchParams.get("funcionario")
  const [res, org, faixas, nomes] = await Promise.all([
    dossiesDaRemessa(id, funcionario),
    obterOrganizacao().catch(() => null),
    faixasHoraExtra(),
    nomesDosUsuarios([String(sessao.usuario.id)]),
  ])
  if (!res) return new Response("Remessa não encontrada", { status: 404 })
  if (!res.dossies.length) return new Response("Nenhum registro de ponto para este recorte.", { status: 404 })
  const logo = await logoDataUri(urlLogo(org?.logomarca ?? null))
  const elemento = createElement(DossiePontoPDF, {
    dossies: res.dossies,
    remessa: res.remessa,
    entidade: org?.nomeRazao ?? org?.nomeFantasia ?? "Organização",
    logoDataUri: logo,
    geradoEm: new Date().toISOString(),
    geradoPor: nomes.get(String(sessao.usuario.id)) ?? "—",
    faixas,
  }) as Parameters<typeof renderToBuffer>[0]
  const pdf = await renderToBuffer(elemento)
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "ponto_fiscalizacao",
    formato: "pdf",
    quantidade: res.dossies.length,
    filtros: { remessa: id, funcionario: funcionario ?? "todos" },
  })
  const nome = res.remessa.replace(/[^\w-]+/g, "-").toLowerCase()
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="dossie-ponto-${nome}${funcionario ? "-1" : ""}.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
