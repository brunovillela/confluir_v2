"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"

import { requirePermissao } from "@/lib/auth"
import { obterCongresso, type Congresso } from "@/lib/db/congressos"
import { participanteDoLink } from "@/lib/db/congressos-ao-vivo"
import {
  assinarIndicacao,
  buscarDaEtapaAnterior,
  cancelarCrianca,
  confirmarCrianca,
  entidadePeloLink,
  gerarLinkDaEntidade,
  indicarPessoa,
  inscreverCrianca,
  registrarPagamento,
  retirarIndicado,
} from "@/lib/db/congressos-entidades"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"

/**
 * Congressos — ações das entidades e da cadeia de etapas (Fase 8A). Painel:
 * gestão (link, pagamento, creche) e relatoria (buscar da etapa anterior).
 * Link da entidade: indicar, retirar e assinar. Link pessoal: creche.
 */

type Resp = { erro?: string; ok?: string }

async function congresso(id: string): Promise<Congresso> {
  const c = await obterCongresso(id)
  if (!c) throw new Error("Congresso não encontrado.")
  return c
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")

// ── Painel ──────────────────────────────────────────────────────────────────

export async function gerarLinkEntidadeAction(congressoId: string, unidadeId: string): Promise<Resp & { link?: string }> {
  await requirePermissao("congressos_gestao")
  const c = await congresso(congressoId)
  const r = await gerarLinkDaEntidade(c, unidadeId)
  if (r.erro || !r.token) return { erro: r.erro }
  revalidar(congressoId)
  return { ok: "Link gerado. Envie à entidade: quem tiver o link indica e assina pela entidade. Gerar de novo invalida este.", link: `${await origemAtual()}/congresso/entidade/${r.token}` }
}

export async function registrarPagamentoAction(congressoId: string, unidadeId: string, d: { data: string | null; valor: number | null; obs: string | null }): Promise<Resp> {
  await requirePermissao("congressos_gestao")
  const c = await congresso(congressoId)
  const r = await registrarPagamento(c, unidadeId, d)
  revalidar(congressoId)
  return r.erro ? r : { ok: d.data ? "Pagamento registrado." : "Pagamento desfeito." }
}

export async function buscarEtapaAnteriorAction(congressoId: string): Promise<Resp> {
  const s = await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const c = await congresso(congressoId)
  if (!c.etapaAnteriorId) return { erro: "Cadastre o congresso da etapa anterior na Visão geral." }
  const anterior = await obterCongresso(c.etapaAnteriorId)
  if (!anterior) return { erro: "O congresso da etapa anterior não foi encontrado." }
  const r = await buscarDaEtapaAnterior(
    { c, tenantId: await tenantAtual(), autor: { nome: s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel", usuarioId: s.usuario.id } },
    anterior
  )
  revalidar(congressoId)
  if (r.erro && !r.trazidas) return { erro: r.erro }
  return { ok: `${r.trazidas} proposta(s) trazidas da etapa anterior.${r.abaixo ? ` ${r.abaixo} ficaram abaixo do mínimo da configuração.` : ""}` }
}

export async function situacaoCriancaAction(congressoId: string, id: string, situacao: "confirmada" | "inscrita" | "lista_espera"): Promise<Resp> {
  await requirePermissao("congressos_gestao")
  const c = await congresso(congressoId)
  const r = await confirmarCrianca(c, id, situacao)
  revalidar(congressoId)
  return r.erro ? r : { ok: "Atualizado." }
}

// ── Link da entidade ────────────────────────────────────────────────────────

async function daEntidade(token: string) {
  const tenantId = await tenantAtual()
  const acesso = await entidadePeloLink(token, tenantId)
  if (!acesso) return { erro: "Link da entidade inválido ou substituído." } as const
  const c = await obterCongresso(acesso.congressoId)
  if (!c) return { erro: "Congresso não encontrado." } as const
  return { acesso, c }
}

const revalidarEntidade = (token: string) => revalidatePath(`/congresso/entidade/${token}`)

export async function indicarAction(
  token: string,
  d: { nome: string; cpf: string | null; email: string | null; telefone: string | null; genero: string | null; papelId: string }
): Promise<Resp> {
  const e = await daEntidade(token)
  if ("erro" in e) return { erro: e.erro }
  const r = await indicarPessoa(e.acesso, e.c, d)
  revalidarEntidade(token)
  return r.erro ? r : { ok: `${d.nome.trim()} indicada(o).` }
}

export async function retirarIndicadoAction(token: string, participanteId: string): Promise<Resp> {
  const e = await daEntidade(token)
  if ("erro" in e) return { erro: e.erro }
  const r = await retirarIndicado(e.acesso, e.c, participanteId)
  revalidarEntidade(token)
  return r.erro ? r : { ok: "Retirada(o) da indicação." }
}

export async function assinarIndicacaoAction(token: string, d: { nome: string; cpf: string; cargo: string; aceite: boolean }): Promise<Resp> {
  if (!d.aceite) return { erro: "Confirme a declaração para assinar." }
  const e = await daEntidade(token)
  if ("erro" in e) return { erro: e.erro }
  const h = await headers()
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || null
  const r = await assinarIndicacao(e.acesso, e.c, { nome: d.nome, cpf: d.cpf, cargo: d.cargo, ip, navegador: h.get("user-agent") })
  revalidarEntidade(token)
  return r.erro ? r : { ok: "Indicação assinada. A ficha em PDF já pode ser baixada." }
}

// ── Link pessoal: creche ────────────────────────────────────────────────────

export async function inscreverCriancaAction(token: string, d: { nome: string; nascimento: string; cuidados: string | null; autorizados: string | null }): Promise<Resp> {
  const tenantId = await tenantAtual()
  const p = await participanteDoLink(token, tenantId)
  if (!p) return { erro: "Link inválido." }
  const c = await obterCongresso(p.congressoId)
  if (!c) return { erro: "Congresso não encontrado." }
  const r = await inscreverCrianca(c, tenantId, p.id, d)
  revalidatePath(`/congresso/eu/${token}`)
  return r
}

export async function cancelarCriancaAction(token: string, id: string): Promise<Resp> {
  const tenantId = await tenantAtual()
  const p = await participanteDoLink(token, tenantId)
  if (!p) return { erro: "Link inválido." }
  const c = await obterCongresso(p.congressoId)
  if (!c) return { erro: "Congresso não encontrado." }
  const r = await cancelarCrianca(c, tenantId, id, p.id)
  revalidatePath(`/congresso/eu/${token}`)
  return r.erro ? r : { ok: "Inscrição na creche cancelada." }
}
