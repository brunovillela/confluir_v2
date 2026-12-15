import { NextResponse } from "next/server"

import { dadosCarteirinha } from "@/lib/db/carteirinha"
import { bloqueioDaParte, configDoPortal } from "@/lib/db/portal-partes"
import { pdfDeclaracaoFiliacao } from "@/lib/declaracao-filiacao"
import { origemAtual } from "@/lib/tenant-url"
import { getVisualizacaoPortal } from "@/lib/visualizacao-filiado"

export const runtime = "nodejs"
export const maxDuration = 30

/**
 * Declaração de filiação em PDF, emitida pelo próprio filiado (F1).
 *
 * Só sai para o filiado da sessão do portal. Na visualização pela gestão
 * ("Ver como filiado") não emite nada: a declaração é ato do próprio
 * associado (antes, com getSessaoPortal, o atendente que também é filiado
 * recebia a DELE dentro da tela de outra pessoa). Se a entidade quiser que
 * o atendimento emita a do visualizado, é este ramo que muda — e o botão
 * em carteirinha/page.tsx. (A gestão emite a do filiado pela ficha no painel:
 * /painel/filiados/[id]/declaracao.)
 *
 * Os desvios voltam a uma página do portal (o botão abre em aba nova),
 * nunca a uma frase solta. A origem vem da requisição (origemAtual, pelo
 * cabeçalho host), para cair no subdomínio da entidade — `request.url`,
 * fora da Vercel, sai com o hostname do servidor.
 *
 * Área do associado: não emite com a Carteirinha suspensa ou desabilitada,
 * com o portal em modo de consulta ou fora do ar (bloqueioDaParte), nem com a
 * declaração desligada — volta à carteirinha com ?aviso=declaracao, que diz o
 * motivo (a parte desabilitada mostra "indisponível" no lugar). O botão abre
 * em aba nova e o link pode estar guardado: a trava tem de estar aqui. Sem o
 * vínculo (mostrar_fontes desligado), a declaração sai sem as fontes.
 */
export async function GET(): Promise<Response> {
  const [vis, origem] = await Promise.all([getVisualizacaoPortal(), origemAtual()])
  if (!vis) return NextResponse.redirect(`${origem}/portal`)
  if (vis.preview) return NextResponse.redirect(`${origem}/portal/carteirinha?aviso=visualizacao`)
  // Uma leitura da configuração e da sessão, passadas adiante: em route
  // handler o cache() não divide nada (sem preview, vis.filiado é a sessão).
  const cfg = await configDoPortal()
  const bloqueio = await bloqueioDaParte("carteirinha", undefined, { cfg, pessoa: vis.filiado })
  const opcoes = cfg.partes.carteirinha.opcoes
  if (bloqueio || !opcoes.declaracao_pdf) return NextResponse.redirect(`${origem}/portal/carteirinha?aviso=declaracao`)
  const lidos = await dadosCarteirinha(vis.filiado.cpf)
  // A carteirinha explica a falha ("fale com o sindicato").
  if (!lidos) return NextResponse.redirect(`${origem}/portal/carteirinha`)
  const dados = opcoes.mostrar_fontes ? lidos : { ...lidos, fontes: [] }
  const pdf = await pdfDeclaracaoFiliacao(dados, "filiado")
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="declaracao-filiacao.pdf"`,
      "Cache-Control": "no-store",
    },
  })
}
