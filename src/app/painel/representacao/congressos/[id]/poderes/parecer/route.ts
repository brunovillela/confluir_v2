import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { requirePermissao } from "@/lib/auth"
import { ROTULO_PEDIDO, ROTULO_SITUACAO_CASO, ROTULO_TIPO_CASO } from "@/lib/congressos/poderes"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDoParecer } from "@/lib/db/congressos-poderes"
import { periodoDoCongresso } from "@/lib/db/congressos-relatorio"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarDataHora } from "@/lib/formato"
import { ParecerPoderesPDF } from "@/lib/pdf/parecer-poderes-congresso"

/** Parecer da comissão de verificação de poderes, para ler na plenária e assinar. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  const [d, org] = await Promise.all([dadosDoParecer(c), obterOrganizacao().catch(() => null)])
  const buf = await renderToBuffer(
    createElement(ParecerPoderesPDF, {
      d: {
        entidade: org?.nomeFantasia ?? org?.nomeRazao ?? "Entidade",
        congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        periodo: periodoDoCongresso(c),
        local: c.local,
        credenciados: d.credenciados,
        votam: d.votam,
        semCredencial: d.confirmadosSemCredencial,
        trocas: d.trocas,
        porPapel: d.porPapel,
        porBase: d.porBase,
        casos: d.casos
          .filter((x) => x.situacao !== "retirado")
          .map((x) => ({
            numero: x.numero,
            tipo: ROTULO_TIPO_CASO[x.tipo],
            pessoa: x.pessoa,
            pedido: ROTULO_PEDIDO[x.pedido],
            situacao: ROTULO_SITUACAO_CASO[x.situacao],
            decisao: x.decisao,
          })),
        parecer: d.parecer,
        comissao: d.comissao,
        lidoEm: d.lidoEm ? formatarDataHora(d.lidoEm) : null,
        geradoEm: formatarDataHora(new Date().toISOString()),
      },
    }) as Parameters<typeof renderToBuffer>[0]
  )
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="parecer-verificacao-de-poderes.pdf"`, "cache-control": "private, no-store" },
  })
}
