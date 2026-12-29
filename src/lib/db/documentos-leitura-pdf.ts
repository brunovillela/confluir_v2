import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { texto } from "@/lib/db/comum"
import { quadroDeLeitura } from "@/lib/db/documentos-ciencia"
import { urlLogo } from "@/lib/db/organizacao"
import { numeroRevisao, rotuloTipo } from "@/lib/documentos-constantes"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { ListaLeituraPDF } from "@/lib/pdf/lista-leitura"
import { logoDataUri } from "@/lib/pdf/logo-pdf"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/** Null = o documento não pede a confirmação de leitura. */
export async function pdfDaListaDeLeitura(documentoId: string): Promise<Buffer | null> {
  const q = await quadroDeLeitura(documentoId)
  if (!q) return null
  const admin = await createAdminClient()
  const { data: org } = await admin.from("empresa").select("nome_razao, nome_fantasia, logomarca").eq("id", await tenantAtual()).maybeSingle()
  const d = {
    entidade: texto(org?.nome_razao) ?? texto(org?.nome_fantasia),
    logo: await logoDataUri(urlLogo(texto(org?.logomarca))),
    documento: q.titulo,
    tipo: rotuloTipo(q.tipo),
    codigo: q.codigo,
    revisao: numeroRevisao(q.revisao),
    leram: q.leram.map((l) => ({ nome: l.nome, em: formatarDataHora(l.em), revisao: numeroRevisao(l.revisao) })),
    faltam: q.faltam.map((p) => ({ nome: p.nome, avisado: p.avisadoEm ? formatarDataHora(p.avisadoEm) : null, prazo: p.prazo ? formatarData(p.prazo) : null })),
    textos: q.textos.map((t) => ({ revisao: numeroRevisao(t.revisao), hash: t.hash })),
    geradoEm: formatarDataHora(new Date().toISOString()),
  }
  return renderToBuffer(createElement(ListaLeituraPDF, { d }) as Parameters<typeof renderToBuffer>[0])
}
