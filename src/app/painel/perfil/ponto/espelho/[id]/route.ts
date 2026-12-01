import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { getSessaoPainel } from "@/lib/auth"
import { nomesDosUsuarios } from "@/lib/db/comum"
import { logoDataUri } from "@/lib/db/oficios-assinatura"
import { obterOrganizacao, urlLogo } from "@/lib/db/organizacao"
import { faixasHoraExtra } from "@/lib/db/ponto-config"
import { dossiesDaRemessa } from "@/lib/db/ponto-fiscalizacao"
import { registrarExportacao } from "@/lib/exportacoes"
import { DossiePontoPDF } from "@/lib/pdf/dossie-ponto"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

export const runtime = "nodejs"
export const maxDuration = 60

/**
 * O espelho de ponto do próprio funcionário em PDF (30/11/2026), para o mês
 * que veio do AFD (sem arquivo guardado): gerado na hora pelas marcações, no
 * modelo do dossiê — batidas originais, ajustes, justificativas e ciência.
 * Gerar na hora mantém o PDF igual ao espelho depois de cada correção.
 * Só o dono do registro, e só registro liberado.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSessaoPainel()
  if (!sessao) return new Response("Sem acesso", { status: 403 })
  const { id } = await params
  const uid = String(sessao.usuario.id)
  const admin = await createAdminClient()
  const { data: reg } = await admin
    .from("pessoal_registro_ponto")
    .select("id, remessa_id, funcionario_id, liberado, marcacoes")
    .eq("id", id)
    .maybeSingle()
  if (!reg || String(reg.funcionario_id) !== uid || reg.liberado !== true) return new Response("Espelho não encontrado", { status: 404 })
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id")
    .eq("id", String(reg.remessa_id))
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!rem) return new Response("Espelho não encontrado", { status: 404 })
  const dias = (reg.marcacoes as { dias?: unknown[] } | null)?.dias
  if (!Array.isArray(dias) || !dias.length) return new Response("Este espelho não tem as marcações dia a dia: abra o arquivo do Pessoal.", { status: 404 })

  const [res, org, faixas, nomes] = await Promise.all([
    dossiesDaRemessa(String(reg.remessa_id), uid),
    obterOrganizacao().catch(() => null),
    faixasHoraExtra(),
    nomesDosUsuarios([uid]),
  ])
  const dossies = (res?.dossies ?? []).filter((d) => d.registroId === id)
  if (!res || !dossies.length) return new Response("Espelho não encontrado", { status: 404 })
  const logo = await logoDataUri(urlLogo(org?.logomarca ?? null))
  const elemento = createElement(DossiePontoPDF, {
    titulo: "Espelho de ponto",
    dossies,
    remessa: res.remessa,
    entidade: org?.nomeRazao ?? org?.nomeFantasia ?? "Organização",
    logoDataUri: logo,
    geradoEm: new Date().toISOString(),
    geradoPor: nomes.get(uid) ?? "—",
    faixas,
  }) as Parameters<typeof renderToBuffer>[0]
  const pdf = await renderToBuffer(elemento)
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "ponto_espelho",
    formato: "pdf",
    quantidade: 1,
    filtros: { remessa: String(reg.remessa_id), registro: id },
  })
  const nome = res.remessa.replace(/[^\w-]+/g, "-").toLowerCase()
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="espelho-ponto-${nome}.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
