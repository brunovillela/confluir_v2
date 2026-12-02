import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { fontesDoGrupo } from "@/lib/db/grupos-empresariais"
import { formatarCpf } from "@/lib/cpf"
import {
  comContatoEVinculos,
  listarFiliadosParaExportar,
  type FiltrosFiliados,
} from "@/lib/db/filiados"
import { FILIACAO_CONDICOES, GRUPOS_CONDICAO } from "@/lib/filiacao"
import { formatarData } from "@/lib/formato"
import { registrarExportacao } from "@/lib/exportacoes"
import { podeAcessar } from "@/lib/permissoes"
import { dataXlsx, planilhaXlsx, respostaXlsx } from "@/lib/xlsx"

export const maxDuration = 120

/** Exporta a listagem de filiados (com os filtros atuais) em CSV ou XLSX. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoPainel()
  if (
    !sessao ||
    !podeAcessar(sessao.permissoes, "filiacao_filiados", [
      "filiacao_gestao",
      "filiacao_receitas",
    ])
  ) {
    return new Response("Sem acesso", { status: 403 })
  }

  const { searchParams } = new URL(request.url)
  const situacoes = ["todas", "ativas", "excluidas"] as const
  const situacao = searchParams.get("situacao")
  const condicao = searchParams.get("condicao")
  const condicoes = [
    ...FILIACAO_CONDICOES,
    "nenhuma",
    ...Object.keys(GRUPOS_CONDICAO),
  ]
  const sexo = searchParams.get("sexo")
  const sexos = ["Masculino", "Feminino", "Outro", "nenhum"]
  const fonte = searchParams.get("fonte") ?? ""
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
  const filtros: FiltrosFiliados = {
    busca: searchParams.get("busca") ?? "",
    situacao: situacoes.includes(situacao as never)
      ? (situacao as (typeof situacoes)[number])
      : "ativas",
    condicao:
      condicao && condicoes.includes(condicao as never) ? condicao : "todas",
    sexo: sexo && sexos.includes(sexo) ? sexo : "todos",
    fonte: uuid.test(fonte) ? fonte : "",
  }
  // Grupo empresarial: as empresas representadas dele.
  const grupoId = searchParams.get("grupo") ?? ""
  if (uuid.test(grupoId)) {
    const ids = await fontesDoGrupo(grupoId)
    filtros.fontes = ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]
  }

  const linhas = await comContatoEVinculos(await listarFiliadosParaExportar(filtros))
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "filiados",
    formato: searchParams.get("formato") === "xlsx" ? "xlsx" : "csv",
    quantidade: linhas.length,
  })

  // XLSX (I8): mesma seleção, planilha de verdade (datas e filtros no Excel).
  if (searchParams.get("formato") === "xlsx") {
    return respostaXlsx(
      "filiados",
      planilhaXlsx("Filiados", [
        { titulo: "Nome", valor: (f) => f.nome_completo, largura: 40 },
        { titulo: "CPF", valor: (f) => (f.cpf ? formatarCpf(f.cpf) : null) },
        { titulo: "Matrícula", valor: (f) => f.matricula_sindical },
        { titulo: "Lotação", valor: (f) => f.filiacao_lotacao, largura: 28 },
        { titulo: "Condição", valor: (f) => f.filiacao_condicao },
        { titulo: "Situação", valor: (f) => (f.filiacao_excluida === true ? "Excluída" : "Ativa") },
        { titulo: "Cadastro", valor: (f) => dataXlsx(f.created_at) },
        { titulo: "E-mail pessoal", valor: (f) => f.emailPessoal, largura: 30 },
        { titulo: "E-mail corporativo", valor: (f) => f.emailCorporativo, largura: 30 },
        { titulo: "Telefones", valor: (f) => f.telefones, largura: 32 },
        { titulo: "Fonte pagadora", valor: (f) => f.fontes, largura: 36 },
        { titulo: "Matrícula na fonte", valor: (f) => f.matriculasFonte },
        { titulo: "Cargo", valor: (f) => f.cargos, largura: 28 },
        { titulo: "Forma de recebimento", valor: (f) => f.forma },
        { titulo: "Filiado desde", valor: (f) => dataXlsx(f.ativoEm) },
      ], linhas)
    )
  }

  const escapar = (v: string) =>
    /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
  const csv = [
    ["Nome", "CPF", "Matrícula", "Lotação", "Condição", "Situação", "Cadastro",
      "E-mail pessoal", "E-mail corporativo", "Telefones", "Fonte pagadora", "Matrícula na fonte", "Cargo", "Forma de recebimento", "Filiado desde"].join(";"),
    ...linhas.map((f) =>
      [
        f.nome_completo ?? "",
        f.cpf ? formatarCpf(f.cpf) : "",
        f.matricula_sindical ?? "",
        f.filiacao_lotacao ?? "",
        f.filiacao_condicao ?? "",
        f.filiacao_excluida === true ? "Excluída" : "Ativa",
        formatarData(f.created_at),
        f.emailPessoal ?? "",
        f.emailCorporativo ?? "",
        f.telefones ?? "",
        f.fontes ?? "",
        f.matriculasFonte ?? "",
        f.cargos ?? "",
        f.forma ?? "",
        f.ativoEm ? formatarData(f.ativoEm) : "",
      ]
        .map(escapar)
        .join(";")
    ),
  ].join("\r\n")

  const hoje = new Date().toISOString().slice(0, 10)
  return new Response(`﻿${csv}`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="filiados-${hoje}.csv"`,
    },
  })
}
