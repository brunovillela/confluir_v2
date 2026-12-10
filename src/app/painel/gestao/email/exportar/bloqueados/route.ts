import type { NextRequest } from "next/server"

import { getSessaoPainel } from "@/lib/auth"
import { origensDosEnderecos } from "@/lib/db/email-bloqueios-origem"
import { listarBloqueios, type BloqueioEmail } from "@/lib/db/email-controles"
import { origemEditavel, resumoOrigens } from "@/lib/email-bloqueios-origem"
import { registrarExportacao } from "@/lib/exportacoes"
import { formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { planilhaXlsxAbas, respostaXlsx, type AbaXlsx, type ColunaXlsx } from "@/lib/xlsx"

const LOTE = 1000
const MAX_LOTES = 50

type Linha = BloqueioEmail & { onde: string; corrigivel: boolean }

/** Endereços bloqueados em planilha (Gestão › E-mail), com o cadastro onde cada um aparece. `b`: o mesmo filtro da tela. */
export async function GET(request: NextRequest): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao || !podeAcessar(sessao.permissoes, "gestao_sistema")) {
    return new Response("Sem acesso", { status: 403 })
  }
  const busca = new URL(request.url).searchParams.get("b") || null

  const todos: BloqueioEmail[] = []
  for (let i = 0; i < MAX_LOTES; i++) {
    const lote = await listarBloqueios(busca, LOTE, i * LOTE)
    if (!lote.disponivel) return new Response("A lista de bloqueados não está disponível.", { status: 503 })
    todos.push(...lote.bloqueios)
    if (lote.bloqueios.length < LOTE) break
  }

  const origens = await origensDosEnderecos(todos.map((b) => b.endereco)).catch(() => null)
  if (!origens) return new Response("Não foi possível conferir os cadastros agora. Tente de novo em instantes.", { status: 503 })
  const linhas: Linha[] = todos.map((b) => {
    const os = origens.get(b.endereco) ?? []
    return { ...b, onde: resumoOrigens(os), corrigivel: os.some((o) => origemEditavel(o.tipo)) }
  })

  const colunas: ColunaXlsx<Linha>[] = [
    { titulo: "Endereço", valor: (l) => l.endereco, largura: 36 },
    { titulo: "Motivo", valor: (l) => l.motivo, largura: 40 },
    { titulo: "Como entrou", valor: (l) => (l.origem === "manual" ? "Bloqueado à mão" : "Rejeição do provedor"), largura: 20 },
    { titulo: "Bloqueado por", valor: (l) => l.criadoPor, largura: 24 },
    { titulo: "Desde", valor: (l) => formatarDataHora(l.criadoEm), largura: 17 },
    { titulo: "Onde aparece", valor: (l) => l.onde, largura: 70 },
    { titulo: "Corrigível na Gestão", valor: (l) => (l.corrigivel ? "Sim" : "Não"), largura: 12 },
  ]
  const abas: AbaXlsx<unknown>[] = [{ aba: "Bloqueados", colunas: colunas as ColunaXlsx<unknown>[], linhas }]

  await registrarExportacao(request, { usuarioId: sessao.usuario.id, recurso: "email_bloqueios", formato: "xlsx", quantidade: linhas.length })
  return respostaXlsx("emails-bloqueados", planilhaXlsxAbas(abas))
}
