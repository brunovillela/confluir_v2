"use server"

import { mensagemErro } from "@/lib/erro-amigavel"
import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { copiarPerguntas, excluirPergunta, moverPergunta, salvarPergunta, usarPerguntasPadrao } from "@/lib/db/congressos-depois"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { tenantAtual } from "@/lib/tenant"

/** Congressos — ações da pesquisa de avaliação (Fase 11): a gestão (comissão organizadora). */

type Resp = { erro?: string; ok?: string }

async function contexto(congressoId: string): Promise<ContextoRelatoria> {
  const s = await requirePermissao("congressos_gestao")
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, tenantId: await tenantAtual(), autor: { nome, usuarioId: s.usuario.id } }
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")

async function rodar(congressoId: string, f: (ctx: ContextoRelatoria) => Promise<Resp>): Promise<Resp> {
  try {
    const r = await f(await contexto(congressoId))
    if (!r.erro) revalidar(congressoId)
    return r
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
}

export async function usarPerguntasPadraoAction(congressoId: string): Promise<Resp> {
  return rodar(congressoId, (ctx) => usarPerguntasPadrao(ctx))
}

export async function copiarPerguntasAction(congressoId: string, origemId: string): Promise<Resp> {
  if (!origemId) return { erro: "Escolha a edição de onde copiar." }
  return rodar(congressoId, (ctx) => copiarPerguntas(ctx, origemId))
}

export async function salvarPerguntaAction(
  congressoId: string,
  d: { id: string | null; texto: string; tipo: string; opcoes: string; obrigatoria: boolean }
): Promise<Resp> {
  return rodar(congressoId, (ctx) =>
    salvarPergunta(ctx, { id: d.id, texto: String(d.texto ?? ""), tipo: String(d.tipo ?? "nota"), opcoes: String(d.opcoes ?? "").split("\n"), obrigatoria: d.obrigatoria === true })
  )
}

export async function excluirPerguntaAction(congressoId: string, id: string): Promise<Resp> {
  return rodar(congressoId, (ctx) => excluirPergunta(ctx, id))
}

export async function moverPerguntaAction(congressoId: string, id: string, direcao: "subir" | "descer"): Promise<Resp> {
  return rodar(congressoId, (ctx) => moverPergunta(ctx, id, direcao === "subir" ? "subir" : "descer"))
}
