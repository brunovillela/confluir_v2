import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { requirePermissao } from "@/lib/auth"
import { naDelegacao } from "@/lib/congressos/eleicoes"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDoDia } from "@/lib/db/congressos-dia"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarDataHora } from "@/lib/formato"
import { IndicacaoPDF } from "@/lib/pdf/indicacao-congresso"

/**
 * Modo "participa": a ficha de indicação da nossa delegação ao evento
 * externo, com linha para a assinatura à mão do representante legal.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) return new Response("Congresso não encontrado.", { status: 404 })
  const [d, org] = await Promise.all([dadosDoDia(c.id), obterOrganizacao().catch(() => null)])
  const ordem: Record<string, number> = { delegado: 0, nato: 1, suplente: 2 }
  const indicados = d.participantes
    .filter((p) => naDelegacao(p.situacao))
    .map((p) => {
      const papel = p.papelId ? d.papelPorId.get(p.papelId) : undefined
      return { nome: p.nome, papel: papel?.nome ?? "Participante", cat: papel?.categoria ?? "outro", cpfFinal: p.cpf ? p.cpf.slice(-4) : null }
    })
    .sort((a, b) => (ordem[a.cat] ?? 9) - (ordem[b.cat] ?? 9) || a.nome.localeCompare(b.nome, "pt-BR"))
  const buf = await renderToBuffer(
    createElement(IndicacaoPDF, {
      d: {
        // O congresso não guarda quem promove o evento externo (não há campo nem chave de configuração): fica sem o topo.
        promotora: null,
        congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        entidade: org?.nomeFantasia ?? org?.nomeRazao ?? "Entidade",
        indicados: indicados.map(({ nome, papel, cpfFinal }) => ({ nome, papel, cpfFinal })),
        representante: null,
        cargo: null,
        cpfMascarado: null,
        assinadaEm: null,
        ip: null,
        hash: null,
        valida: true,
        geradoEm: formatarDataHora(new Date().toISOString()),
        manual: true,
      },
    }) as Parameters<typeof renderToBuffer>[0]
  )
  return new Response(new Uint8Array(buf), {
    headers: { "content-type": "application/pdf", "content-disposition": `inline; filename="indicacao-delegacao.pdf"`, "cache-control": "private, no-store" },
  })
}
