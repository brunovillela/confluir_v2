import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { nomesDeEmpresas } from "@/lib/db/fontes"
import { buscarRemessa, formasDosLancamentos, relatorioFonteRemessa, type LancamentoRelatorio, type RelatorioFonte } from "@/lib/db/receitas"
import { registrarExportacao } from "@/lib/exportacoes"
import { ROTULO_CURTO_FORMA_RECEBIMENTO } from "@/lib/filiacao"
import { formatarCnpjCpf } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { planilhaXlsxAbas, respostaXlsx, type AbaXlsx } from "@/lib/xlsx"

export const maxDuration = 120

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A relação de uma fonte na remessa em XLSX (revisão da Filiação, item 36). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string; fonteId: string }> }): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_receitas", ["filiacao_gestao"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const { id, fonteId } = await params
  const semFonte = fonteId === "sem-fonte"
  const remessa = UUID.test(id) && (semFonte || UUID.test(fonteId)) ? await buscarRemessa(id) : null
  if (!remessa) return new Response("Remessa não encontrada", { status: 404 })
  const [relatorio, nomes] = await Promise.all([
    relatorioFonteRemessa(id, semFonte ? null : fonteId),
    semFonte ? Promise.resolve(new Map<string, string>()) : nomesDeEmpresas([fonteId]),
  ])
  const todos = [...relatorio.lancamentos, ...relatorio.naoEncontrados]
  const formas = await formasDosLancamentos(todos.map((l) => l.id))
  await registrarExportacao(request, {
    usuarioId: sessao.usuario.id,
    recurso: "filiacao_relacao",
    formato: "xlsx",
    quantidade: todos.length,
    filtros: { remessa: `${remessa.tipo ?? ""} ${remessa.rotulo}`.trim(), fonte: semFonte ? "sem fonte" : (nomes.get(fonteId) ?? fonteId) },
  })
  const relacao: AbaXlsx<LancamentoRelatorio> = {
    aba: "Relação",
    colunas: [
      { titulo: "Nome", valor: (l) => l.nome, largura: 40 },
      { titulo: "CPF", valor: (l) => (l.cpf ? formatarCnpjCpf(l.cpf) : null), largura: 16 },
      { titulo: "Matrícula sindical", valor: (l) => l.matriculaSindical },
      { titulo: "Matrícula na fonte", valor: (l) => l.matriculaFonte },
      { titulo: "Cadastro", valor: (l) => (l.filiadoId ? (l.condicao ?? "sem condição") : "não encontrado"), largura: 30 },
      {
        titulo: "Forma",
        valor: (l) => {
          const f = formas.get(l.id)
          return f ? ROTULO_CURTO_FORMA_RECEBIMENTO[f] : null
        },
      },
      { titulo: "Valor", valor: (l) => l.valor, largura: 12 },
    ],
    linhas: todos,
  }
  const fora: AbaXlsx<RelatorioFonte["ativosNaoPagantes"][number]> = {
    aba: "Ativos fora da relação",
    colunas: [
      { titulo: "Nome", valor: (a) => a.nome, largura: 40 },
      { titulo: "Matrícula sindical", valor: (a) => a.matriculaSindical },
      { titulo: "Matrícula na fonte", valor: (a) => a.matriculaFonte },
    ],
    linhas: relatorio.ativosNaoPagantes,
  }
  return respostaXlsx(
    `relacao-${(remessa.tipo ?? "").toLowerCase()}-${remessa.rotulo.replace(/\D+/g, "-")}`,
    planilhaXlsxAbas([relacao, fora] as unknown as AbaXlsx<unknown>[])
  )
}
