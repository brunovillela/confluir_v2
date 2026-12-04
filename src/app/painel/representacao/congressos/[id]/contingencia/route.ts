import { createElement } from "react"
import { NextResponse } from "next/server"
import { renderToBuffer } from "@react-pdf/renderer"

import { getSessaoPainel } from "@/lib/auth"
import { cpfParcial } from "@/lib/congressos/credenciamento"
import { assinaListaEmPapel, ordemDaLista } from "@/lib/congressos/papel"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDoDia } from "@/lib/db/congressos-dia"
import { ContingenciaPDF } from "@/lib/pdf/contingencia-congresso"
import { formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

export const runtime = "nodejs"
export const maxDuration = 30

/**
 * Lista de contingência em PDF: confirmados e lista de espera, por base. Com
 * `?sessao=`, é a lista de presença em papel da sessão: só credenciados que
 * podem assinar presencialmente (sem os credenciados a distância), na
 * mesma ordem e numeração da tela que lança a lista depois (Fase 12).
 */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "congressos_credenciamento", ["congressos_gestao"])) {
    return new NextResponse("Sem acesso.", { status: 403 })
  }
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) return new NextResponse("Congresso não encontrado.", { status: 404 })
  const sessaoId = new URL(req.url).searchParams.get("sessao")
  const d = await dadosDoDia(id)
  const s = sessaoId ? d.sessoes.find((x) => x.id === sessaoId) : null
  if (sessaoId && !s) return new NextResponse("Sessão não encontrada.", { status: 404 })
  const pessoas = d.participantes.filter((p) => (s ? assinaListaEmPapel(p) : p.situacao === "confirmado" || p.situacao === "lista_espera"))
  const ordenados = ordemDaLista(
    pessoas.map((p) => ({
      nome: p.nomeSocial ?? p.nome,
      base: p.unidadeId ? (d.unidades.find((u) => u.id === p.unidadeId)?.nome ?? null) : null,
      papel: p.papelId ? (d.papelPorId.get(p.papelId)?.nome ?? null) : null,
      cpf: cpfParcial(p.cpf),
      situacao: p.situacao,
    }))
  ).map((g) => ({ base: g.base, linhas: g.linhas.map(({ nome, papel, cpf, situacao }) => ({ nome, papel, cpf, situacao })) }))
  const geradoEm = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }).format(new Date())
  const buf = await renderToBuffer(
    createElement(ContingenciaPDF, {
      congresso: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
      sessao: s ? `${s.titulo}${s.inicio ? ` (${formatarDataHora(s.inicio)})` : ""}` : null,
      grupos: ordenados,
      geradoEm,
    }) as Parameters<typeof renderToBuffer>[0]
  )
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${s ? "lista-presenca" : "contingencia"}-${id.slice(0, 8)}.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
