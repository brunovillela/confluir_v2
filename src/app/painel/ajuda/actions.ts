"use server"

import { areasDeAcesso } from "@/lib/ajuda/areas-acesso"
import { requireSessaoPainel } from "@/lib/auth"
import { responderPerguntaAjuda } from "@/lib/db/ajuda-ia"

export type EstadoPergunta = { erro?: string; resposta?: string; pergunta?: string }

export async function perguntarAjudaAction(
  _prev: EstadoPergunta,
  formData: FormData
): Promise<EstadoPergunta> {
  const sessao = await requireSessaoPainel()
  const pergunta = String(formData.get("pergunta") ?? "").trim()
  if (!pergunta) return { erro: "Escreva sua pergunta." }

  const r = await responderPerguntaAjuda(pergunta, {
    nome: sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra,
    areas: areasDeAcesso(sessao.permissoes),
  })
  if (r.erro) return { erro: r.erro, pergunta }
  return { resposta: r.texto, pergunta }
}
