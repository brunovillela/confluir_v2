import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { baseRelatorioFuncionarios } from "@/lib/db/pessoal-relatorio"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import { dataXlsx, planilhaXlsxAbas, respostaXlsx, type AbaXlsx } from "@/lib/xlsx"
import { formatarData } from "@/lib/formato"
import {
  categoriasDasColunas,
  CHAVES_FILTRO_FUNCIONARIOS,
  FILTROS_LISTA,
  colunasDoPedido,
  csvFuncionarios,
  descreverRecorte,
  filtrarFuncionarios,
  larguraPlanilha,
  rotuloColuna,
  rotuloCompetencia,
  valorPlanilha,
  pedidoDeColunas,
  valorDoParametro,
  type FiltrosRelatorioFuncionarios,
} from "@/lib/pessoal-relatorio"

/**
 * Relatório de funcionários (filtros e colunas da URL) em CSV ou, com
 * `formato=xlsx` (o botão "Exportar Excel"), em planilha de verdade: aba
 * "Funcionários" com números e datas tipados, larguras e filtro no cabeçalho,
 * e aba "Recorte" dizendo o que foi exportado, quando e por quem. Só a
 * gestão do Pessoal: leva CPF e salário.
 */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "pessoal_gestao")) {
    return new Response("Sem acesso", { status: 403 })
  }
  const { searchParams } = new URL(request.url)
  const filtros: FiltrosRelatorioFuncionarios = {}
  for (const k of CHAVES_FILTRO_FUNCIONARIOS) {
    // Filtros de lista vêm repetidos (um por valor marcado).
    const v = (FILTROS_LISTA as readonly string[]).includes(k) ? valorDoParametro(searchParams.getAll(k)) : searchParams.get(k)
    if (v) filtros[k] = v
  }
  // O botão envia o formulário da tela (checkboxes "col"): sai o que está marcado, mesmo sem "Aplicar".
  filtros.colunas = pedidoDeColunas(searchParams.getAll("col"), filtros.colunas, searchParams.get("ordemColunas"))
  const hoje = hojeSP()
  const colunas = colunasDoPedido(filtros.colunas)
  const base = await baseRelatorioFuncionarios()
  const linhas = filtrarFuncionarios(base.linhas, filtros, hoje)
  const xlsx = searchParams.get("formato") === "xlsx"
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "funcionarios_relatorio",
    formato: xlsx ? "xlsx" : "csv",
    quantidade: linhas.length,
    filtros: { colunas: colunas.join(",") },
    categorias: categoriasDasColunas(colunas),
  })
  if (xlsx) {
    const competencia = base.plano.competencia
    const funcionarios: AbaXlsx<(typeof linhas)[number]> = {
      aba: "Funcionários",
      colunas: colunas.map((c) => ({
        titulo: rotuloColuna(c, competencia),
        largura: larguraPlanilha(c),
        valor: (l) => {
          const v = valorPlanilha(l, c, hoje)
          return v !== null && typeof v === "object" ? dataXlsx(v.data) : v
        },
      })),
      linhas,
    }
    const usaPlano = colunas.some((c) => c.startsWith("plano")) || Boolean(filtros.plano && filtros.plano !== "todos")
    const sobre: [string, string][] = [
      ["Relatório", "Relatório de funcionários"],
      ["Emitido em", formatarData(hoje)],
      ["Emitido por", sessao.usuario.nome_completo?.trim() || "—"],
      ["Pessoas", String(linhas.length)],
      ...descreverRecorte(filtros, hoje).map((p, i): [string, string] => [i === 0 ? "Recorte" : "", p]),
      ...(usaPlano
        ? [["Plano de saúde", base.plano.situacao === "falha" ? `não foi possível calcular ${rotuloCompetencia(competencia)}` : `valores de ${rotuloCompetencia(competencia)}`] as [string, string]]
        : []),
    ]
    const recorte: AbaXlsx<[string, string]> = {
      aba: "Recorte",
      colunas: [
        { titulo: "Item", valor: (x) => x[0] || null, largura: 18 },
        { titulo: "Valor", valor: (x) => x[1], largura: 70 },
      ],
      linhas: sobre,
    }
    return respostaXlsx("funcionarios", planilhaXlsxAbas([funcionarios, recorte] as AbaXlsx<unknown>[]))
  }
  return new Response(csvFuncionarios(linhas, colunas, hoje, base.plano.competencia), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="funcionarios-${hoje}.csv"`,
    },
  })
}
