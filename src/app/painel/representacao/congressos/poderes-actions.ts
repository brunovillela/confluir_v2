"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { quemJulgaTexto, type PedidoCaso, type TipoCaso } from "@/lib/congressos/poderes"
import { obterCongresso } from "@/lib/db/congressos"
import { buscarNaMesa } from "@/lib/db/congressos-dia"
import {
  abrirCaso,
  adicionarMembro,
  buscarParaImpugnar,
  criarMesa,
  decidirMesaNaPlenaria,
  decidirRecursoPlenaria,
  desfazerDecisao,
  desfazerDecisaoMesa,
  donoDoLink,
  excluirMesa,
  julgarCaso,
  recorrerAPlenaria,
  registrarLeitura,
  regrasDePoderes,
  removerMembro,
  retirarCaso,
  salvarComissao,
  substituirMembro,
} from "@/lib/db/congressos-poderes"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { tenantAtual } from "@/lib/tenant"

/**
 * Congressos — ações da verificação de poderes e da mesa diretora (Fase 9).
 * Registrar um caso: quem opera o credenciamento, a relatoria ou a gestão.
 * Julgar, levar à plenária e o parecer: a gestão (a comissão). Mesa diretora:
 * relatoria ou gestão. Impugnar e recorrer pelo link pessoal, se a
 * configuração permitir.
 */

type Resp = { erro?: string; ok?: string }
type Nivel = "registro" | "comissao" | "mesa"

async function contexto(congressoId: string, nivel: Nivel): Promise<ContextoRelatoria> {
  const s =
    nivel === "comissao"
      ? await requirePermissao("congressos_gestao")
      : nivel === "registro"
        ? await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
        : await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, tenantId: await tenantAtual(), autor: { nome, usuarioId: s.usuario.id } }
}

const revalidar = (id: string) => revalidatePath(`/painel/representacao/congressos/${id}`, "layout")
const resp = (r: { erro?: string }, ok: string): Resp => (r.erro ? { erro: r.erro } : { ok })

export type PessoaBuscada = { id: string; nome: string; base: string | null; papel: string | null; situacao: string; credenciado: boolean; avisos: string[] }

/** Busca de participante para os formulários da comissão e da mesa. */
export async function buscarParticipanteAction(congressoId: string, termo: string): Promise<PessoaBuscada[]> {
  const ctx = await contexto(congressoId, "registro")
  const r = await buscarNaMesa(ctx.c, termo)
  return r.pessoas.slice(0, 8).map((p) => ({ id: p.id, nome: p.nome, base: p.base, papel: p.papel, situacao: p.situacao, credenciado: !!p.credenciadoEm, avisos: p.avisos }))
}

// ── Casos ───────────────────────────────────────────────────────────────────

export async function abrirCasoAction(
  congressoId: string,
  d: { tipo: TipoCaso; participanteId: string; pedido: PedidoCaso; papelPedidoId: string | null; motivo: string; autorNome: string | null }
): Promise<Resp> {
  const ctx = await contexto(congressoId, "registro")
  const r = await abrirCaso(ctx.c, ctx.tenantId, { ...d, autorParticipanteId: null, canal: "mesa" }, ctx.autor.nome)
  revalidar(congressoId)
  return r.erro ? { erro: r.erro } : { ok: `Caso ${r.numero} registrado. Vai para o julgamento d${quemJulgaTexto(regrasDePoderes(ctx.c).quemJulga)}.` }
}

export async function julgarCasoAction(congressoId: string, id: string, decisao: "deferido" | "indeferido", fundamentacao: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await julgarCaso(ctx, id, decisao, fundamentacao)
  revalidar(congressoId)
  if (r.erro) return { erro: r.erro }
  return { ok: decisao === "deferido" ? `Deferido.${r.efeito ? ` ${r.efeito}` : ""}` : "Indeferido." }
}

export async function desfazerDecisaoAction(congressoId: string, id: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await desfazerDecisao(ctx, id)
  revalidar(congressoId)
  if (r.erro) return { erro: r.erro }
  const extra = r.credencialRetirada
    ? " A credencial que a mesa deu com base na decisão foi retirada (o crachá deixa de valer)."
    : r.liberaCredenciar
      ? " A credencial não volta sozinha: credencie a pessoa de novo na mesa; o prazo não a barra."
      : ""
  return { ok: `Decisão desfeita: o caso voltou a aguardar julgamento.${extra}` }
}

export async function retirarCasoAction(congressoId: string, id: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "registro")
  const r = await retirarCaso(ctx, id)
  revalidar(congressoId)
  return resp(r, "Caso retirado.")
}

export async function recorrerAPlenariaAction(congressoId: string, id: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await recorrerAPlenaria(ctx, id)
  revalidar(congressoId)
  return resp(r, "Recurso registrado: vai à plenária.")
}

export async function decidirRecursoPlenariaAction(
  congressoId: string,
  id: string,
  d: { manter: number; reformar: number; abstencoes: number; obs: string | null }
): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await decidirRecursoPlenaria(ctx, id, d)
  revalidar(congressoId)
  if (r.erro) return { erro: r.erro }
  return { ok: r.resultado === "mantida" ? "A plenária manteve a decisão da comissão." : (r.efeito ?? "A plenária reformou a decisão.") }
}

export async function salvarComissaoAction(congressoId: string, membros: string, parecer: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await salvarComissao(ctx, membros, parecer)
  revalidar(congressoId)
  return resp(r, "Comissão e parecer gravados.")
}

export async function registrarLeituraAction(congressoId: string, lido: boolean): Promise<Resp> {
  const ctx = await contexto(congressoId, "comissao")
  const r = await registrarLeitura(ctx, lido)
  revalidar(congressoId)
  return resp(r, lido ? "Leitura do parecer registrada." : "Leitura desfeita.")
}

// ── Mesa diretora ───────────────────────────────────────────────────────────

export async function criarMesaAction(congressoId: string, sessaoId: string | null, indicadaPor: string | null): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await criarMesa(ctx, sessaoId, indicadaPor)
  revalidar(congressoId)
  return resp(r, "Composição criada: inclua as pessoas e as funções.")
}

export async function adicionarMembroAction(congressoId: string, mesaId: string, d: { participanteId: string | null; nome: string | null; cargo: string }): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await adicionarMembro(ctx, mesaId, d)
  revalidar(congressoId)
  return resp(r, "Incluído na mesa.")
}

export async function removerMembroAction(congressoId: string, membroId: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await removerMembro(ctx, membroId)
  revalidar(congressoId)
  return resp(r, "Retirado da composição.")
}

export async function substituirMembroAction(congressoId: string, membroId: string, d: { motivo: string; participanteId: string | null; nome: string | null }): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await substituirMembro(ctx, membroId, d)
  revalidar(congressoId)
  return resp(r, d.participanteId || d.nome ? "Substituição registrada." : "Saída registrada.")
}

export async function decidirMesaAction(
  congressoId: string,
  mesaId: string,
  d: { aclamada: boolean; favor: number | null; contra: number | null; abstencoes: number | null; obs: string | null }
): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await decidirMesaNaPlenaria(ctx, mesaId, d)
  revalidar(congressoId)
  if (r.erro) return { erro: r.erro }
  return { ok: r.situacao === "instalada" ? "Mesa instalada." : "A plenária rejeitou a composição: monte outra." }
}

export async function desfazerDecisaoMesaAction(congressoId: string, mesaId: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await desfazerDecisaoMesa(ctx, mesaId)
  revalidar(congressoId)
  return resp(r, "Decisão desfeita: a composição voltou a ser proposta.")
}

export async function excluirMesaAction(congressoId: string, mesaId: string): Promise<Resp> {
  const ctx = await contexto(congressoId, "mesa")
  const r = await excluirMesa(ctx, mesaId)
  revalidar(congressoId)
  return resp(r, "Composição excluída.")
}

// ── Pelo link pessoal ───────────────────────────────────────────────────────

async function doLink(token: string) {
  const tenantId = await tenantAtual()
  const eu = await donoDoLink(token, tenantId)
  if (!eu) return null
  const c = await obterCongresso(eu.congressoId)
  if (!c) return null
  const r = regrasDePoderes(c)
  if (r.quemJulga === "nao_ha" || !r.pelaLink) return null
  return { eu, c, tenantId }
}

export async function buscarParaImpugnarAction(token: string, termo: string): Promise<{ id: string; nome: string; base: string | null }[]> {
  const l = await doLink(token)
  if (!l || !l.eu.credenciado) return []
  return buscarParaImpugnar(l.c, termo, l.eu.id)
}

/** Pelo link: recorrer do próprio caso, ou (credenciado) impugnar a credencial de alguém. */
export async function abrirCasoPeloLinkAction(token: string, d: { tipo: "recurso" | "impugnacao"; participanteId: string | null; motivo: string }): Promise<Resp> {
  const l = await doLink(token)
  if (!l) return { erro: "Este congresso não aceita impugnação nem recurso pelo link." }
  if (d.tipo === "impugnacao") {
    if (!l.eu.credenciado) return { erro: "Só quem está credenciado impugna a credencial de outra pessoa." }
    if (!d.participanteId) return { erro: "Escolha a pessoa." }
  }
  const alvo = d.tipo === "recurso" ? l.eu.id : (d.participanteId as string)
  const r = await abrirCaso(l.c, l.tenantId, { tipo: d.tipo, participanteId: alvo, pedido: null, papelPedidoId: null, motivo: d.motivo, autorNome: null, autorParticipanteId: l.eu.id, canal: "link" }, "Link pessoal")
  revalidatePath(`/congresso/eu/${token}`)
  return r.erro ? { erro: r.erro } : { ok: `Caso ${r.numero} registrado. Vai para o julgamento d${quemJulgaTexto(regrasDePoderes(l.c).quemJulga)}; a decisão aparece aqui.` }
}
