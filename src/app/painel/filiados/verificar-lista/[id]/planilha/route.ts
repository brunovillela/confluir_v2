import type { NextRequest } from "next/server"

import { requirePermissao } from "@/lib/auth"
import { formatarCpf } from "@/lib/cpf"
import { linhasComSituacao, lerVerificacao } from "@/lib/db/filiacao-verificacao-lista"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarData } from "@/lib/formato"
import { ROTULOS_SITUACAO, ROTULOS_VIA } from "@/lib/verificacao-lista"
import { planilhaXlsx, respostaXlsx } from "@/lib/xlsx"

export const runtime = "nodejs"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Resultado da verificação em XLSX, na ordem da lista, com a situação de agora. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const sessao = await requirePermissao("filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])
  const { id } = await params
  if (!UUID.test(id)) return new Response("Não encontrada.", { status: 404 })
  const lido = await lerVerificacao(id)
  if (!lido || lido.verificacao.situacao !== "pronta") return new Response("Não encontrada.", { status: 404 })
  const linhas = linhasComSituacao(lido.verificacao.linhas, lido.cadastros)
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "filiacao_verificacao_lista",
    formato: "xlsx",
    quantidade: linhas.length,
    filtros: { verificacao: id },
  })
  const bytes = planilhaXlsx(
    "Verificação",
    [
      { titulo: "Linha", valor: (l) => l.linha, largura: 7 },
      { titulo: "Nome na lista", valor: (l) => l.nome, largura: 36 },
      { titulo: "CPF", valor: (l) => (l.cpf ? formatarCpf(l.cpf) : l.cpfLido ? `${l.cpfLido} (fora do padrão)` : null), largura: 18 },
      { titulo: "Matrícula", valor: (l) => l.matricula, largura: 14 },
      { titulo: "Nascimento", valor: (l) => (l.nascimento ? formatarData(l.nascimento) : null), largura: 12 },
      { titulo: "Resultado", valor: (l) => ROTULOS_SITUACAO[l.situacao], largura: 26 },
      {
        titulo: "Conferir",
        valor: (l) =>
          [
            l.provavel ? (l.cpfDivergente ? "Achado pelo nome; CPF diferente do cadastro" : "Achado só pelo nome") : null,
            l.repeteLinha ? `Repete a linha ${l.repeteLinha}` : null,
            l.situacao === "homonimos" ? `${l.homonimos} cadastros com esse nome${l.nascimento ? " e nascimento (pode ser duplicado)" : ""}` : null,
          ]
            .filter(Boolean)
            .join("; ") || null,
        largura: 34,
      },
      { titulo: "Nome no cadastro", valor: (l) => (l.situacao === "nao_encontrado" ? null : l.cadastroNome), largura: 36 },
      { titulo: "Condição", valor: (l) => (l.situacao === "nao_encontrado" ? null : l.condicao), largura: 26 },
      { titulo: "Achado por", valor: (l) => (l.via && l.situacao !== "nao_encontrado" ? ROTULOS_VIA[l.via] : null), largura: 18 },
    ],
    linhas
  )
  return respostaXlsx(`verificacao-filiacao-${id.slice(0, 8)}`, bytes)
}
