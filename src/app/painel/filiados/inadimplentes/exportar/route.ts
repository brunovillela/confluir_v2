import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { relatorioInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarCnpjCpf } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { planilhaXlsx, respostaXlsx } from "@/lib/xlsx"

import { filtrarInadimplentes } from "../filtro"

export const maxDuration = 300

/** Filiados inadimplentes em XLSX, com os filtros da tela (revisão da Filiação, item 36). */
export async function GET(request: NextRequest): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_gestao")) return new Response("Sem acesso", { status: 403 })
  const sp = new URL(request.url).searchParams
  const dados = await relatorioInadimplencia()
  const linhas = filtrarInadimplentes(dados.lista, {
    busca: sp.get("busca") ?? "",
    tipo: sp.get("tipo") ?? "",
    empresa: sp.get("empresa") ?? "",
  })
  await registrarExportacao(request, { usuarioId: sessao.usuario.id, recurso: "filiacao_inadimplentes", formato: "xlsx", quantidade: linhas.length })
  return respostaXlsx(
    "filiados-inadimplentes",
    planilhaXlsx("Inadimplentes", [
      { titulo: "Nome", valor: (i) => i.nome, largura: 40 },
      { titulo: "CPF", valor: (i) => formatarCnpjCpf(i.cpf), largura: 16 },
      { titulo: "Matrícula", valor: (i) => i.matricula },
      { titulo: "Contribuição", valor: (i) => i.tipo },
      { titulo: "Empresa", valor: (i) => i.empresas.map((e) => e.nome).join(", ") || null, largura: 36 },
      { titulo: "Faltas", valor: (i) => i.faltas, largura: 10 },
      { titulo: "Remessas em falta", valor: (i) => i.remessasEmFalta.join(", ") || null, largura: 40 },
      { titulo: "Sem relação da empresa", valor: (i) => i.empresaSemRelacao.join(", ") || null, largura: 30 },
      { titulo: "Último pagamento", valor: (i) => i.ultimoPagamento ?? "nenhum na janela" },
      { titulo: "Efeito suspensivo", valor: (i) => (i.suspenso ? "Sim" : "Não") },
    ], linhas)
  )
}
