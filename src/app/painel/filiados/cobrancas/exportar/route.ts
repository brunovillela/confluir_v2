import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { listarCobrancas, rotuloCompetencia } from "@/lib/db/cobrancas"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarCnpjCpf } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { dataXlsx, planilhaXlsx, respostaXlsx } from "@/lib/xlsx"

import { lerSituacaoCobranca } from "../filtro"

/** Cobranças da contribuição em XLSX, com os filtros da tela (revisão da Filiação, item 36). */
export async function GET(request: NextRequest): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_receitas", ["filiacao_gestao"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const sp = new URL(request.url).searchParams
  const { cobrancas } = await listarCobrancas({
    competencia: sp.get("competencia") || undefined,
    situacao: lerSituacaoCobranca(sp.get("situacao")),
  })
  await registrarExportacao(request, { usuarioId: sessao.usuario.id, recurso: "filiacao_cobrancas", formato: "xlsx", quantidade: cobrancas.length })
  return respostaXlsx(
    "cobrancas-contribuicao",
    planilhaXlsx("Cobranças", [
      { titulo: "Competência", valor: (c) => rotuloCompetencia(c.competencia), largura: 14 },
      { titulo: "Filiado", valor: (c) => c.nome, largura: 40 },
      { titulo: "CPF", valor: (c) => (c.cpf ? formatarCnpjCpf(c.cpf) : null), largura: 16 },
      { titulo: "Vencimento", valor: (c) => dataXlsx(c.vencimento), largura: 12 },
      { titulo: "Valor", valor: (c) => c.valor, largura: 12 },
      { titulo: "Situação", valor: (c) => (c.vencida ? "vencida" : c.situacao), largura: 12 },
      { titulo: "Paga em", valor: (c) => dataXlsx(c.pagoEm), largura: 12 },
      { titulo: "Valor pago", valor: (c) => c.valorPago, largura: 12 },
      { titulo: "Identificador do Pix", valor: (c) => c.txid, largura: 30 },
      { titulo: "E-mail de aviso em", valor: (c) => dataXlsx(c.avisadaEm), largura: 16 },
    ], cobrancas)
  )
}
