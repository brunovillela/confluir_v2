import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { cadastrosPendentes, ROTULO_PENDENCIA } from "@/lib/db/filiacao-cadastros-pendentes"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarCnpjCpf } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { planilhaXlsx, respostaXlsx } from "@/lib/xlsx"

import { filtrarPendentes, lerFontePendente, lerTipoPendente } from "../filtro"

export const maxDuration = 300

/** Cadastros pendentes em XLSX, com os filtros da tela (revisão da Filiação, item 36). */
export async function GET(request: NextRequest): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "filiacao_filiados", ["filiacao_gestao"])) {
    return new Response("Sem acesso", { status: 403 })
  }
  const sp = new URL(request.url).searchParams
  const dados = await cadastrosPendentes()
  const linhas = filtrarPendentes(dados.linhas, sp.get("busca") ?? "", lerTipoPendente(sp.get("tipo")), lerFontePendente(sp.get("fonte")))
  await registrarExportacao(request, { usuarioId: sessao.usuario.id, recurso: "filiacao_pendentes", formato: "xlsx", quantidade: linhas.length })
  return respostaXlsx(
    "cadastros-pendentes",
    planilhaXlsx("Cadastros pendentes", [
      { titulo: "Nome", valor: (f) => f.nome, largura: 40 },
      { titulo: "CPF", valor: (f) => formatarCnpjCpf(f.cpf) || null, largura: 16 },
      { titulo: "Matrícula", valor: (f) => f.matricula },
      { titulo: "Pendências", valor: (f) => f.tipos.map((t) => ROTULO_PENDENCIA[t]).join("; ") || null, largura: 50 },
      { titulo: "Falta no vínculo", valor: (f) => f.faltamNoVinculo.join(", ") || null, largura: 34 },
      { titulo: "Apontamentos", valor: (f) => f.apontamentos.join("; ") || null, largura: 40 },
    ], linhas)
  )
}
