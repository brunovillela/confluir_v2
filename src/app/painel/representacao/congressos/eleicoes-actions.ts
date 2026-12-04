"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { ResultadoTese } from "@/lib/congressos/eleicoes"
import { obterCongresso } from "@/lib/db/congressos"
import { participanteDoLink } from "@/lib/db/congressos-ao-vivo"
import {
  aclamarChapa,
  adicionarFiscal,
  apurarEleicaoB,
  apurarUrna,
  buscarNaUrna,
  criarUrna,
  desfazerApuracaoB,
  desfazerApuracaoDaUrna,
  desfazerVotante,
  excluirEleicao,
  excluirUrna,
  inscreverCandidatura,
  registrarVotante,
  removerFiscal,
  salvarEleicao,
  situacaoDaCandidatura,
  situacaoDaUrna,
  type CandidaturaB,
  type DadosNovaEleicao,
  type PessoaNaUrna,
} from "@/lib/db/congressos-eleicoes"
import { adicionarTeses, enviarRelato, excluirTese, resultadoDaTese, salvarSintese } from "@/lib/db/congressos-participa"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { tenantAtual } from "@/lib/tenant"

/**
 * Congressos — ações das eleições com urnas (Fase 8B) e do modo "participa".
 * Eleições: comissão de relatoria (eleitoral) ou gestão. Mesa da urna: também
 * quem opera o credenciamento. Relato do delegado: pelo link pessoal.
 */

type Resp = { erro?: string; ok?: string }

type Nivel = "eleitoral" | "urna" | "gestao"
async function contexto(congressoId: string, nivel: Nivel = "eleitoral"): Promise<ContextoRelatoria> {
  const s =
    nivel === "gestao"
      ? await requirePermissao("congressos_gestao")
      : nivel === "urna"
        ? await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
        : await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, tenantId: await tenantAtual(), autor: { nome, usuarioId: s.usuario.id } }
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")
const resp = (r: { erro?: string }, ok: string): Resp => (r.erro ? { erro: r.erro } : { ok })

// ── Eleição ─────────────────────────────────────────────────────────────────

export async function salvarEleicaoAction(congressoId: string, id: string | null, d: DadosNovaEleicao): Promise<Resp & { id?: string }> {
  const ctx = await contexto(congressoId)
  const r = await salvarEleicao(ctx, id, d)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro } : { ok: id ? "Regras da eleição gravadas." : "Eleição criada.", id: r.id }
}

export async function excluirEleicaoAction(congressoId: string, id: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await excluirEleicao(ctx, id)
  revalidar(congressoId)
  return resp(r, "Eleição excluída.")
}

export async function inscreverCandidaturaAction(
  congressoId: string,
  eleicaoId: string,
  d: { nome: string; membros: { participanteId: string; condicao: "titular" | "suplente"; cargo: string | null }[] }
): Promise<Resp & { problemas?: string[] }> {
  const ctx = await contexto(congressoId)
  const r = await inscreverCandidatura(ctx, eleicaoId, d)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro, problemas: r.problemas } : { ok: `Inscrita com o número ${r.numero}.` }
}

export async function situacaoCandidaturaAction(congressoId: string, eleicaoId: string, chapaId: string, situacao: CandidaturaB["situacao"], motivo: string | null): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await situacaoDaCandidatura(ctx, eleicaoId, chapaId, situacao, motivo)
  revalidar(congressoId)
  return resp(r, "Situação gravada.")
}

export async function adicionarFiscalAction(congressoId: string, eleicaoId: string, d: { chapaId: string; urnaId: string | null; participanteId: string | null; nome: string }): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await adicionarFiscal(ctx, eleicaoId, d)
  revalidar(congressoId)
  return resp(r, "Fiscal registrado.")
}

export async function removerFiscalAction(congressoId: string, eleicaoId: string, fiscalId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await removerFiscal(ctx, eleicaoId, fiscalId)
  revalidar(congressoId)
  return resp(r, "Fiscal retirado.")
}

export async function criarUrnaAction(congressoId: string, eleicaoId: string, d: { nome: string; local: string | null; unidadeId: string | null; coordenadorNome: string | null }): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await criarUrna(ctx, eleicaoId, d)
  revalidar(congressoId)
  return resp(r, "Urna cadastrada.")
}

export async function excluirUrnaAction(congressoId: string, eleicaoId: string, urnaId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await excluirUrna(ctx, eleicaoId, urnaId)
  revalidar(congressoId)
  return resp(r, "Urna excluída.")
}

export async function situacaoUrnaAction(congressoId: string, eleicaoId: string, urnaId: string, situacao: "aberta" | "encerrada"): Promise<Resp> {
  const ctx = await contexto(congressoId, "urna")
  const r = await situacaoDaUrna(ctx, eleicaoId, urnaId, situacao)
  revalidar(congressoId)
  return resp(r, situacao === "aberta" ? "Urna aberta." : "Urna encerrada.")
}

export async function apurarUrnaAction(
  congressoId: string,
  eleicaoId: string,
  urnaId: string,
  d: { cedulas: number; brancos: number; nulos: number; votos: Record<string, number>; ocorrencias: string | null }
): Promise<Resp & { problemas?: string[] }> {
  const ctx = await contexto(congressoId)
  const r = await apurarUrna(ctx, eleicaoId, urnaId, d)
  revalidar(congressoId)
  if (r.erro) return { erro: r.erro }
  return { ok: r.problemas?.length ? "Apuração gravada, com diferenças na conferência (registre nas ocorrências da urna)." : "Apuração gravada: a conferência bate.", problemas: r.problemas }
}

export async function desfazerApuracaoUrnaAction(congressoId: string, eleicaoId: string, urnaId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await desfazerApuracaoDaUrna(ctx, eleicaoId, urnaId)
  revalidar(congressoId)
  return resp(r, "Apuração da urna desfeita.")
}

export async function buscarNaUrnaAction(congressoId: string, eleicaoId: string, urnaId: string, termo: string): Promise<{ pessoas: PessoaNaUrna[]; aviso?: string }> {
  const ctx = await contexto(congressoId, "urna")
  return buscarNaUrna(ctx.c, eleicaoId, urnaId, termo)
}

export async function registrarVotanteAction(congressoId: string, eleicaoId: string, urnaId: string, participanteId: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "urna")
  const r = await registrarVotante(ctx, eleicaoId, urnaId, participanteId)
  revalidatePath(`/painel/representacao/congressos/${congressoId}/eleicoes/${eleicaoId}/urna/${urnaId}`)
  return r.erro ? { erro: r.erro } : { ok: `${r.nome}: voto registrado. Entregue a cédula.` }
}

export async function desfazerVotanteAction(congressoId: string, eleicaoId: string, urnaId: string, participanteId: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "urna")
  const r = await desfazerVotante(ctx, eleicaoId, urnaId, participanteId)
  revalidatePath(`/painel/representacao/congressos/${congressoId}/eleicoes/${eleicaoId}/urna/${urnaId}`)
  return resp(r, "Registro desfeito.")
}

export async function apurarEleicaoBAction(
  congressoId: string,
  eleicaoId: string,
  lancado: { votos: Record<string, number>; brancos: number; nulos: number } | null
): Promise<Resp & { problemas?: string[] }> {
  const ctx = await contexto(congressoId)
  const r = await apurarEleicaoB(ctx, eleicaoId, lancado)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro } : { ok: "Eleição apurada.", problemas: r.avisos }
}

export async function aclamarChapaAction(congressoId: string, eleicaoId: string, obs: string): Promise<Resp & { problemas?: string[] }> {
  const ctx = await contexto(congressoId)
  const r = await aclamarChapa(ctx, eleicaoId, obs)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro } : { ok: "Chapa aclamada.", problemas: r.avisos }
}

export async function desfazerApuracaoBAction(congressoId: string, eleicaoId: string): Promise<Resp> {
  const ctx = await contexto(congressoId)
  const r = await desfazerApuracaoB(ctx, eleicaoId)
  revalidar(congressoId)
  return resp(r, "Apuração desfeita.")
}

// ── Modo "participa" ────────────────────────────────────────────────────────

export async function adicionarTesesAction(congressoId: string, texto: string, eixo: string | null): Promise<Resp> {
  const ctx = await contexto(congressoId, "gestao")
  const r = await adicionarTeses(ctx, texto, eixo)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro } : { ok: `${r.criadas} tese(s) incluída(s).` }
}

export async function resultadoTeseAction(congressoId: string, id: string, resultado: ResultadoTese, observacao: string | null): Promise<Resp> {
  const ctx = await contexto(congressoId, "gestao")
  const r = await resultadoDaTese(ctx, id, resultado, observacao)
  revalidar(congressoId)
  return resp(r, "Resultado gravado.")
}

export async function excluirTeseAction(congressoId: string, id: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "gestao")
  const r = await excluirTese(ctx, id)
  revalidar(congressoId)
  return resp(r, "Tese excluída.")
}

export async function salvarSinteseAction(congressoId: string, texto: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "gestao")
  const r = await salvarSintese(ctx, texto)
  revalidar(congressoId)
  return resp(r, "Síntese gravada.")
}

/** Pelo link pessoal: o delegado envia o relato da participação. */
export async function enviarRelatoAction(token: string, texto: string): Promise<Resp> {
  const tenantId = await tenantAtual()
  const p = await participanteDoLink(token, tenantId)
  if (!p) return { erro: "Link inválido." }
  const c = await obterCongresso(p.congressoId)
  if (!c) return { erro: "Congresso não encontrado." }
  const r = await enviarRelato(c, tenantId, p.id, texto)
  revalidatePath(`/congresso/eu/${token}`)
  return resp(r, "Relato enviado. Obrigado!")
}
