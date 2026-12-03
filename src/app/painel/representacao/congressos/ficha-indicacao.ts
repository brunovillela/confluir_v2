import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import type { Congresso } from "@/lib/db/congressos"
import { fichaDaIndicacao } from "@/lib/db/congressos-entidades"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarDataHora } from "@/lib/formato"
import { IndicacaoPDF } from "@/lib/pdf/indicacao-congresso"

/** PDF da ficha de indicação (painel e link da entidade usam o mesmo). */
export async function respostaDaFicha(c: Congresso, tenantId: string, unidadeId: string): Promise<Response> {
  const [f, org] = await Promise.all([fichaDaIndicacao(c, tenantId, unidadeId), obterOrganizacao().catch(() => null)])
  if (!f) return new Response("Entidade não encontrada.", { status: 404 })
  const e = f.dados.entidade
  const buf = await renderToBuffer(
    createElement(IndicacaoPDF, {
      d: {
        promotora: org?.nomeFantasia ?? org?.nomeRazao ?? null,
        congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        entidade: e.nome,
        indicados: f.dados.indicados.map((i) => ({ nome: i.nome, papel: i.papel, cpfFinal: i.cpf ? i.cpf.slice(-4) : null })),
        representante: e.representanteNome,
        cargo: e.representanteCargo,
        cpfMascarado: f.cpfMascarado,
        assinadaEm: e.assinadaEm ? formatarDataHora(e.assinadaEm) : null,
        ip: f.ip,
        hash: e.indicacaoHash,
        valida: f.dados.assinatura === "valida",
        geradoEm: formatarDataHora(new Date().toISOString()),
      },
    }) as Parameters<typeof renderToBuffer>[0]
  )
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="indicacao.pdf"`, "cache-control": "private, no-store" },
  })
}
