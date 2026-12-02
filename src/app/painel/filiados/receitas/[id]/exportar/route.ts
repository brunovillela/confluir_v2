import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { detalheRemessa, type FonteDaRemessa } from "@/lib/db/receitas"
import { podeAcessar } from "@/lib/permissoes"
import { dataXlsx, planilhaXlsxAbas, respostaXlsx, type AbaXlsx } from "@/lib/xlsx"

export const maxDuration = 120

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A remessa por fonte em XLSX (revisão da Filiação, item 36). Só dados de empresas. */
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_receitas", ["filiacao_gestao"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const { id } = await params
  const detalhe = UUID.test(id) ? await detalheRemessa(id) : null
  if (!detalhe) return new Response("Remessa não encontrada", { status: 404 })
  // Planilha com metade dos valores enganaria: a falha da carga não vira arquivo.
  if (detalhe.erroCarga) return new Response(detalhe.erroCarga, { status: 503 })
  const { remessa, fontes, fontesSemInformacao } = detalhe
  const comPagamento: AbaXlsx<FonteDaRemessa> = {
    aba: "Por fonte",
    colunas: [
      { titulo: "Fonte pagadora", valor: (f) => f.nome, largura: 42 },
      { titulo: "Pagantes", valor: (f) => f.pagantes, largura: 10 },
      { titulo: "Valor informado", valor: (f) => f.total, largura: 16 },
      { titulo: "Média", valor: (f) => Math.round(f.media * 100) / 100, largura: 12 },
      { titulo: "Maior", valor: (f) => f.maior, largura: 12 },
      { titulo: "Menor", valor: (f) => f.menor, largura: 12 },
      { titulo: "Último depósito", valor: (f) => dataXlsx(f.recebimento?.data), largura: 15 },
      { titulo: "Depositado", valor: (f) => f.recebimento?.valor ?? null, largura: 14 },
      {
        titulo: "Diferença (depositado − informado)",
        valor: (f) => (f.recebimento?.valor == null ? null : Math.round((f.recebimento.valor - f.total) * 100) / 100),
        largura: 30,
      },
    ],
    linhas: fontes,
  }
  const semInformacao: AbaXlsx<{ id: string; nome: string }> = {
    aba: "Sem pagamento informado",
    colunas: [{ titulo: "Fonte pagadora", valor: (f) => f.nome, largura: 42 }],
    linhas: fontesSemInformacao,
  }
  return respostaXlsx(
    `remessa-${(remessa.tipo ?? "").toLowerCase()}-${remessa.rotulo.replace(/\D+/g, "-")}`,
    planilhaXlsxAbas([comPagamento, semInformacao] as unknown as AbaXlsx<unknown>[])
  )
}
