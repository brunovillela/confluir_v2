import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { listarEncaminhamentosParaExportar } from "@/lib/db/juridico-encaminhamentos"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarData } from "@/lib/formato"
import { filtroEncaminhamentoValido, rotuloDesfecho, rotuloTipoPessoa, situacaoExibida } from "@/lib/juridico-encaminhamento"
import { podeAcessar } from "@/lib/permissoes"

/** CSV da lista com os filtros atuais. Sem CPF, contato nem relato: serve para números, não para refazer o caso. */
export async function GET(request: NextRequest) {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "juridico_geral", ["juridico_gestao", "juridico_homologacoes"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const sp = request.nextUrl.searchParams
  const situacao = sp.get("situacao") ?? ""
  const linhas = await listarEncaminhamentosParaExportar({
    busca: (sp.get("busca") ?? "").trim(),
    situacao: filtroEncaminhamentoValido(situacao) ? situacao : "",
    escritorioId: sp.get("escritorio") ?? "",
    empregadorId: sp.get("empregador") ?? "",
    filiadoId: sp.get("filiado") ?? "",
  })
  await registrarExportacao(request, { usuarioId: sessao.usuario.id, recurso: "juridico_encaminhamentos", formato: "csv", quantidade: linhas.length })

  const hoje = hojeSP()
  // Texto digitado que começa com = + - @ viraria fórmula no Excel.
  const celula = (v: string) => {
    const s = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [
    ["Pessoa", "Vínculo", "Assunto", "Área", "Escritório", "Empregador", "Situação", "Desfecho", "Aberto em", "Autorizado em", "Enviado em", "Cobrar retorno em", "Encerrado em", "Quem acompanha"],
    ...linhas.map((e) => [
      e.nome,
      rotuloTipoPessoa(e.pessoa_tipo),
      e.assunto,
      e.area ?? "",
      e.escritorio ?? "",
      e.empregador ?? "",
      situacaoExibida(e, hoje).rotulo,
      rotuloDesfecho(e.desfecho) ?? "",
      ...[e.created_at, e.autorizado_em, e.encaminhado_em, e.cobrar_retorno_em, e.encerrado_em].map((d) => (d ? formatarData(d) : "")),
      e.responsavel ?? "",
    ]),
  ]
    .map((l) => l.map(celula).join(";"))
    .join("\r\n")
  return new Response(`\uFEFF${csv}`, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="encaminhamentos-${hoje}.csv"` },
  })
}
