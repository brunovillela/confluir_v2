import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { getSessaoPainel } from "@/lib/auth"
import { ROTULO_BASE_RATEIO, ROTULO_CATEGORIA, ROTULO_PAGAMENTO_RATEIO, situacaoPagamentoRateio } from "@/lib/congressos/logistica"
import { obterCongresso } from "@/lib/db/congressos"
import { rateiosDoCongresso } from "@/lib/db/congressos-logistica"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { RateioCongressoPDF } from "@/lib/pdf/rateio-congresso"
import { podeAcessar } from "@/lib/permissoes"

export const runtime = "nodejs"
export const maxDuration = 30

/** Demonstrativo do rateio em vigor (Fase 13), para mandar às entidades. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "congressos_gestao")) return new Response("Sem acesso.", { status: 403 })
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  const [rateios, org] = await Promise.all([rateiosDoCongresso(c), obterOrganizacao().catch(() => null)])
  const r = rateios.find((x) => !x.reabertoEm)
  if (!r) return new Response("Não há rateio fechado.", { status: 404 })
  const buf = await renderToBuffer(
    createElement(RateioCongressoPDF, {
      d: {
        entidade: org?.nomeFantasia ?? org?.nomeRazao ?? null,
        congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        geradoEm: formatarDataHora(new Date().toISOString()),
        fechadoEm: formatarDataHora(r.createdAt),
        fechadoPor: r.fechadoPor,
        total: formatarMoeda(r.total),
        origem: r.origem === "previsto" ? "previsto" : "valor informado",
        base: ROTULO_BASE_RATEIO[r.base],
        // As linhas como estavam no fechamento: editar o orçamento depois não desfaz a soma.
        linhasOrcamento: r.linhas.map((l) => ({ categoria: ROTULO_CATEGORIA[l.categoria], descricao: l.descricao, previsto: formatarMoeda(l.previsto) })),
        entidades: r.entidades.map((e) => ({
          nome: e.entidade,
          quantidade: r.base === "partes_iguais" ? "—" : String(e.quantidade),
          valor: formatarMoeda(e.valor),
          // A mesma regra da tela: valor pago menor que a parte = "Pago em parte".
          situacao: e.pagoEm ? `${ROTULO_PAGAMENTO_RATEIO[situacaoPagamentoRateio(e)]} ${formatarData(e.pagoEm)}` : ROTULO_PAGAMENTO_RATEIO.pendente,
        })),
      },
    }) as Parameters<typeof renderToBuffer>[0]
  )
  return new Response(new Uint8Array(buf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="rateio-${id.slice(0, 8)}.pdf"`, "Cache-Control": "no-store" },
  })
}
