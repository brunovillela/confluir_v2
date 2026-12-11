import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { baseRelatorioFuncionarios } from "@/lib/db/pessoal-relatorio"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import {
  categoriasDasColunas,
  CHAVES_FILTRO_FUNCIONARIOS,
  FILTROS_LISTA,
  colunasDoPedido,
  csvFuncionarios,
  filtrarFuncionarios,
  pedidoDeColunas,
  valorDoParametro,
  type FiltrosRelatorioFuncionarios,
} from "@/lib/pessoal-relatorio"

/** Relatório de funcionários (filtros e colunas da URL) em CSV. Só a gestão do Pessoal: leva CPF e salário. */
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
  filtros.colunas = pedidoDeColunas(searchParams.getAll("col"), filtros.colunas)
  const hoje = hojeSP()
  const colunas = colunasDoPedido(filtros.colunas)
  const base = await baseRelatorioFuncionarios()
  const linhas = filtrarFuncionarios(base.linhas, filtros, hoje)
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "funcionarios_relatorio",
    formato: "csv",
    quantidade: linhas.length,
    filtros: { colunas: colunas.join(",") },
    categorias: categoriasDasColunas(colunas),
  })
  return new Response(csvFuncionarios(linhas, colunas, hoje, base.plano.competencia), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="funcionarios-${hoje}.csv"`,
    },
  })
}
