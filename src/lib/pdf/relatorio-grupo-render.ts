import "server-only"

import { createElement } from "react"
import { renderToBuffer } from "@react-pdf/renderer"

import { ROTULO_APRECIACAO } from "@/lib/congressos/relatoria"
import type { Congresso } from "@/lib/db/congressos"
import { ROTULO_APONTAMENTO, ROTULO_FUNCAO, ROTULO_ORIGEM_PROPOSTA, ROTULO_SITUACAO_PROPOSTA, type Apontamento, type DadosDoGrupo } from "@/lib/db/congressos-relatoria"
import { obterOrganizacao } from "@/lib/db/organizacao"
import { formatarDataHora } from "@/lib/formato"
import { RelatorioGrupoPDF, type DadosRelatorioGrupoPDF } from "@/lib/pdf/relatorio-grupo-congresso"

const ORDEM_FUNCAO = { coordenacao: 0, relatoria: 1, relatoria_adjunta: 2 } as const

/** Monta e desenha o relatório do grupo (painel e link pessoal da relatoria usam o mesmo). */
export async function pdfDoRelatorioDoGrupo(c: Congresso, d: DadosDoGrupo): Promise<Uint8Array> {
  const org = await obterOrganizacao().catch(() => null)
  const ap = (a: Apontamento) => ({ tipo: ROTULO_APONTAMENTO[a.tipo], texto: a.texto, autor: a.autor })
  const vivos = d.apontamentos.filter((a) => !a.retiradoEm)
  const dados: DadosRelatorioGrupoPDF = {
    entidade: org?.nomeFantasia ?? org?.nomeRazao ?? null,
    congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
    grupo: d.grupo.nome,
    eixo: d.eixo?.nome ?? null,
    sala: d.grupo.sala,
    geradoEm: formatarDataHora(new Date().toISOString()),
    entregue: d.grupo.relatorioEntregueEm
      ? `${formatarDataHora(d.grupo.relatorioEntregueEm)}${d.grupo.relatorioEntreguePor ? ` por ${d.grupo.relatorioEntreguePor}` : ""}`
      : null,
    funcoes: d.funcoes
      .filter((f) => f.grupoId === d.grupo.id)
      .sort((a, b) => ORDEM_FUNCAO[a.funcao] - ORDEM_FUNCAO[b.funcao])
      .map((f) => ({ funcao: ROTULO_FUNCAO[f.funcao], nome: f.nome })),
    propostas: d.propostas.map((p) => {
      const a = d.apreciacoes.find((x) => x.propostaId === p.id && x.grupoId === d.grupo.id)
      return {
        numero: p.numero,
        origem: ROTULO_ORIGEM_PROPOSTA[p.origem],
        situacao: ROTULO_SITUACAO_PROPOSTA[p.situacao],
        texto: p.texto,
        apreciacao: a ? `${ROTULO_APRECIACAO[a.resultado]} — ${a.aFavor} a favor, ${a.contra} contra, ${a.abstencao} abstenção(ões)` : null,
        apontamentos: vivos.filter((x) => x.propostaId === p.id).map(ap),
      }
    }),
    gerais: vivos.filter((x) => !x.propostaId).map(ap),
  }
  const buf = await renderToBuffer(createElement(RelatorioGrupoPDF, { d: dados }) as Parameters<typeof renderToBuffer>[0])
  return new Uint8Array(buf)
}

export function respostaPdfDoGrupo(bytes: Uint8Array, grupoId: string): Response {
  return new Response(bytes as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="relatorio-grupo-${grupoId.slice(0, 8)}.pdf"`,
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  })
}
