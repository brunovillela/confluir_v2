"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { FormaVotacao, ResultadoPlenaria } from "@/lib/congressos/relatoria"
import { obterCongresso } from "@/lib/db/congressos"
import {
  aprovarRegimento,
  criarCronograma,
  desfazerAprovacao,
  desligarCronograma,
  excluirProposta,
  registrarDestaque,
  registrarProposta,
  retirarOuReabrirDestaque,
  sincronizarMarcosDoCongresso,
  votarDestaque,
  type Votacao,
} from "@/lib/db/congressos-preparacao"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { textoDoArquivo } from "@/lib/ia-arquivo"
import { tenantAtual } from "@/lib/tenant"

/**
 * Congressos — ações da preparação (Fase 10). Proposta e aprovação do
 * regimento e o cronograma: a gestão (a comissão organizadora). Destaques e
 * votos na plenária: também a relatoria (quem opera a mesa da plenária).
 */

type Resp = { erro?: string; ok?: string }

async function contexto(congressoId: string, plenaria = false): Promise<ContextoRelatoria> {
  const s = plenaria ? await requirePermissao("congressos_relatoria", ["congressos_gestao"]) : await requirePermissao("congressos_gestao")
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, tenantId: await tenantAtual(), autor: { nome, usuarioId: s.usuario.id } }
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")

const FORMAS: FormaVotacao[] = ["sem_oposicao", "visual", "contagem", "urna"]
const inteiro = (v: unknown): number | null => {
  const s = String(v ?? "").trim()
  if (!s) return null
  const n = Number(s)
  return Number.isInteger(n) && n >= 0 ? n : null
}

export type VotacaoForm = { forma: string; favor?: string; contra?: string; abstencoes?: string; declarado?: string }

function lerVotacao(v: VotacaoForm): Votacao | { erro: string } {
  const forma = v.forma as FormaVotacao
  if (!FORMAS.includes(forma)) return { erro: "Escolha como a plenária votou." }
  const declarado = v.declarado === "aprovada" || v.declarado === "rejeitada" ? (v.declarado as ResultadoPlenaria) : null
  const conta = forma === "contagem" || forma === "urna"
  return {
    forma,
    favor: conta ? inteiro(v.favor) : null,
    contra: conta ? inteiro(v.contra) : null,
    abstencoes: conta ? (inteiro(v.abstencoes) ?? 0) : null,
    declarado,
  }
}

// ── Regimento ────────────────────────────────────────────────────────────────

/** Proposta de regimento: texto colado ou lido do arquivo (PDF com texto, TXT ou MD). */
export async function registrarPropostaAction(_p: Resp, fd: FormData): Promise<Resp> {
  const congressoId = String(fd.get("congresso_id") ?? "")
  const ctx = await contexto(congressoId)
  let texto = String(fd.get("texto") ?? "").trim()
  let arquivoNome: string | null = null
  const arquivo = fd.get("arquivo")
  if (arquivo instanceof File && arquivo.size > 0) {
    if (arquivo.size > 4 * 1024 * 1024) return { erro: "Arquivo grande demais: o máximo é 4 MB." }
    const lido = await textoDoArquivo(arquivo)
    if (lido.erro) return { erro: lido.erro }
    if (lido.texto.trim().length < 20) {
      return { erro: "O arquivo não tem texto legível (talvez seja digitalizado). Cole o texto do regimento no campo." }
    }
    texto = lido.texto.trim()
    arquivoNome = arquivo.name
  }
  const r = await registrarProposta(ctx, { texto, arquivoNome, obs: String(fd.get("obs") ?? "").trim() || null })
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function excluirPropostaAction(congressoId: string, versaoId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await excluirProposta(ctx, versaoId)
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function registrarDestaqueAction(congressoId: string, d: { artigo: string; texto: string; autor: string }): Promise<Resp> {
  const ctx = await contexto(congressoId, true)
  const r = await registrarDestaque(ctx, { artigo: d.artigo, texto: d.texto, autor: d.autor })
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function votarDestaqueAction(congressoId: string, destaqueId: string, v: VotacaoForm): Promise<Resp> {
  const ctx = await contexto(congressoId, true)
  const votacao = lerVotacao(v)
  if ("erro" in votacao) return votacao
  const r = await votarDestaque(ctx, destaqueId, votacao)
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function retirarDestaqueAction(congressoId: string, destaqueId: string, acao: "retirar" | "reabrir"): Promise<Resp> {
  const ctx = await contexto(congressoId, true)
  const r = await retirarOuReabrirDestaque(ctx, destaqueId, acao)
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function aprovarRegimentoAction(
  congressoId: string,
  d: { texto: string; votacao: VotacaoForm | null; deliberacao: string; obs: string }
): Promise<Resp> {
  const ctx = await contexto(congressoId, true)
  let votacao: Votacao | null = null
  if (d.votacao) {
    const v = lerVotacao(d.votacao)
    if ("erro" in v) return v
    votacao = v
  }
  const r = await aprovarRegimento(ctx, { texto: d.texto, votacao, deliberacao: d.deliberacao.trim() || null, obs: d.obs.trim() || null })
  if (!r.erro) revalidar(congressoId)
  return r
}

export async function desfazerAprovacaoAction(congressoId: string, versaoId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await desfazerAprovacao(ctx, versaoId)
  if (!r.erro) revalidar(congressoId)
  return r
}

// ── Cronograma ───────────────────────────────────────────────────────────────

export async function criarCronogramaAction(congressoId: string, copiarDe: string | null): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await criarCronograma(ctx, { copiarDe })
  if (!r.erro || r.projetoId) revalidar(congressoId)
  return { erro: r.erro, ok: r.ok }
}

export async function sincronizarMarcosAction(congressoId: string): Promise<Resp> {
  await contexto(congressoId)
  const r = await sincronizarMarcosDoCongresso(congressoId)
  revalidar(congressoId)
  const mudou = r.criados + r.atualizados + r.removidos
  return { ok: mudou ? `Marcos em dia: ${r.criados} criado(s), ${r.atualizados} ajustado(s), ${r.removidos} removido(s).` : "Os marcos já estavam em dia com as datas do congresso." }
}

export async function desligarCronogramaAction(congressoId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await desligarCronograma(ctx)
  if (!r.erro) revalidar(congressoId)
  return r
}
