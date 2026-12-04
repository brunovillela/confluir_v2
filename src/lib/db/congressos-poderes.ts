import "server-only"

/**
 * Congressos — verificação de poderes e mesa diretora (Fase 9).
 *
 * Casos da comissão (impugnação, recurso, pedido de exceção) com a decisão,
 * o efeito no participante e o recurso à plenária; o parecer que a comissão
 * lê antes de a plenária se instalar; e a mesa diretora do congresso ou de
 * cada sessão. Regras puras em src/lib/congressos/poderes.ts.
 */

import { valor } from "@/lib/congressos/config"
import { emExercicio } from "@/lib/congressos/credenciamento"
import {
  avisosDosCasos,
  cabeRecursoPlenaria,
  cargosDaMesa,
  decidirMesa,
  efeitoDoDeferimento,
  efeitoTirouCredencial,
  mesaDaSessao,
  casoQueLibera,
  pedidoPadrao,
  podeAbrirCaso,
  resultadoDoRecurso,
  reverterEfeito,
  ROTULO_PEDIDO,
  ROTULO_TIPO_CASO,
  votoSuspenso,
  type Efeito,
  type FormaMesa,
  type Mudanca,
  type PedidoCaso,
  type PlenariaCaso,
  type QuemJulga,
  type SituacaoCaso,
  type SituacaoMesa,
  type TipoCaso,
} from "@/lib/congressos/poderes"
import { normalizarDireitos } from "@/lib/congressos/regras"
import { registrarHistorico, type Congresso } from "@/lib/db/congressos"
import { dadosDoDia, type DadosDoDia } from "@/lib/db/congressos-dia"
import { hashToken } from "@/lib/db/congressos-inscricao"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { semAcento } from "@/lib/texto"

type Contexto = ContextoRelatoria
const agoraIso = () => new Date().toISOString()

export function regrasDePoderes(c: Congresso) {
  return {
    quemJulga: (valor<string>(c.config, "elegibilidade.recurso") ?? "comissao") as QuemJulga,
    recursoPlenaria: valor(c.config, "elegibilidade.recurso_plenaria") !== false,
    prazo: (valor<string | null>(c.config, "elegibilidade.recurso_prazo") ?? null) as string | null,
    pelaLink: valor(c.config, "elegibilidade.recurso_link") !== false,
    impugnado: (valor<string>(c.config, "elegibilidade.impugnado") === "suspende" ? "suspende" : "mantem") as "mantem" | "suspende",
  }
}

export type Caso = {
  id: string
  numero: number
  tipo: TipoCaso
  participanteId: string
  pessoa: string
  base: string | null
  papel: string | null
  pedido: PedidoCaso
  papelPedidoId: string | null
  papelPedido: string | null
  motivo: string
  autorNome: string | null
  canal: "mesa" | "link"
  registradoPor: string | null
  situacao: SituacaoCaso
  decisao: string | null
  decididoPor: string | null
  decididoEm: string | null
  efeito: Efeito | null
  plenaria: PlenariaCaso | null
  plenariaObs: string | null
  plenariaFavor: number | null
  plenariaContra: number | null
  plenariaAbstencoes: number | null
  plenariaEm: string | null
  createdAt: string
}

const CAMPOS_CASO =
  "id, numero, tipo, participante_id, pedido, papel_pedido_id, motivo, autor_nome, autor_participante_id, canal, registrado_por, situacao, decisao, decidido_por, decidido_em, efeito, plenaria, plenaria_obs, plenaria_favor, plenaria_contra, plenaria_abstencoes, plenaria_em, created_at"

function paraCaso(r: Record<string, unknown>, d: DadosDoDia): Caso {
  const p = d.participantes.find((x) => x.id === r.participante_id)
  const papel = p?.papelId ? d.papelPorId.get(p.papelId) : undefined
  const papelPedido = r.papel_pedido_id ? d.papelPorId.get(r.papel_pedido_id as string) : undefined
  return {
    id: r.id as string,
    numero: r.numero as number,
    tipo: r.tipo as TipoCaso,
    participanteId: r.participante_id as string,
    pessoa: p ? (p.nomeSocial ?? p.nome) : "—",
    base: p?.unidadeId ? (d.unidades.find((u) => u.id === p.unidadeId)?.nome ?? null) : null,
    papel: papel?.nome ?? null,
    pedido: r.pedido as PedidoCaso,
    papelPedidoId: (r.papel_pedido_id as string | null) ?? null,
    papelPedido: papelPedido?.nome ?? null,
    motivo: r.motivo as string,
    autorNome: (r.autor_nome as string | null) ?? (() => { const a = d.participantes.find((x) => x.id === r.autor_participante_id); return a ? (a.nomeSocial ?? a.nome) : null })(),
    canal: r.canal as "mesa" | "link",
    registradoPor: (r.registrado_por as string | null) ?? null,
    situacao: r.situacao as SituacaoCaso,
    decisao: (r.decisao as string | null) ?? null,
    decididoPor: (r.decidido_por as string | null) ?? null,
    decididoEm: (r.decidido_em as string | null) ?? null,
    efeito: (r.efeito as Efeito | null) ?? null,
    plenaria: (r.plenaria as PlenariaCaso | null) ?? null,
    plenariaObs: (r.plenaria_obs as string | null) ?? null,
    plenariaFavor: (r.plenaria_favor as number | null) ?? null,
    plenariaContra: (r.plenaria_contra as number | null) ?? null,
    plenariaAbstencoes: (r.plenaria_abstencoes as number | null) ?? null,
    plenariaEm: (r.plenaria_em as string | null) ?? null,
    createdAt: r.created_at as string,
  }
}

async function lerCasos(congressoId: string, tenantId: string, filtro?: { participanteId?: string; id?: string }) {
  const admin = await createAdminClient()
  let q = admin.from("congresso_poderes_casos").select(CAMPOS_CASO).eq("emp_proprietaria_id", tenantId).eq("congresso_id", congressoId)
  if (filtro?.participanteId) q = q.eq("participante_id", filtro.participanteId)
  if (filtro?.id) q = q.eq("id", filtro.id)
  const { data } = await q.order("numero")
  return (data ?? []) as Record<string, unknown>[]
}

export async function listarCasos(c: Congresso): Promise<Caso[]> {
  const tenantId = await tenantAtual()
  const [linhas, d] = await Promise.all([lerCasos(c.id, tenantId), dadosDoDia(c.id)])
  return linhas.map((r) => paraCaso(r, d))
}

/** Pessoas com o voto suspenso por impugnação aberta (quando a regra manda), com o motivo. */
export async function suspensosDoVoto(c: Congresso, tenantId: string): Promise<Map<string, string>> {
  const r = regrasDePoderes(c)
  if (r.impugnado !== "suspende" || r.quemJulga === "nao_ha") return new Map()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_poderes_casos")
    .select("participante_id, tipo, situacao, numero")
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", c.id)
    .eq("tipo", "impugnacao")
    .eq("situacao", "aberto")
  return votoSuspenso(
    (data ?? []).map((x) => ({ participanteId: x.participante_id as string, tipo: x.tipo as TipoCaso, situacao: x.situacao as SituacaoCaso, numero: x.numero as number })),
    r.impugnado
  )
}

type CasoDaPessoa = { numero: number; tipo: TipoCaso; pedido: PedidoCaso; situacao: SituacaoCaso; plenaria: PlenariaCaso | null }

/**
 * Os casos de cada pessoa e os casos cuja decisão tirou a credencial e foi
 * desfeita (marcados no histórico do participante, que só recebe inserções).
 * Fonte única do aviso da mesa e da liberação fora do prazo.
 */
async function casosDasPessoas(c: Congresso, ids: string[]): Promise<Map<string, { casos: CasoDaPessoa[]; desfeitas: number[] }>> {
  const m = new Map<string, { casos: CasoDaPessoa[]; desfeitas: number[] }>()
  if (!ids.length) return m
  const tenantId = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data }, { data: hist }] = await Promise.all([
    admin
      .from("congresso_poderes_casos")
      .select("participante_id, tipo, numero, situacao, pedido, plenaria")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", c.id)
      .in("participante_id", ids)
      .order("numero"),
    admin
      .from("congresso_participante_historico")
      .select("participante_id, detalhe")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", c.id)
      .eq("acao", "poderes_decisao_desfeita")
      .in("participante_id", ids),
  ])
  const de = (pid: string) => {
    const x = m.get(pid) ?? { casos: [], desfeitas: [] }
    m.set(pid, x)
    return x
  }
  for (const x of data ?? []) {
    de(x.participante_id as string).casos.push({
      numero: x.numero as number,
      tipo: x.tipo as TipoCaso,
      pedido: x.pedido as PedidoCaso,
      situacao: x.situacao as SituacaoCaso,
      plenaria: (x.plenaria as PlenariaCaso | null) ?? null,
    })
  }
  for (const h of hist ?? []) {
    const d = (h.detalhe as { numero?: number; liberaCredenciar?: boolean } | null) ?? {}
    if (d.liberaCredenciar && typeof d.numero === "number") de(h.participante_id as string).desfeitas.push(d.numero)
  }
  return m
}

/** Avisos para a mesa de credenciamento: casos em análise e o caso que libera, sobre as pessoas achadas. */
export async function avisosDaComissao(c: Congresso, ids: string[]): Promise<Map<string, string[]>> {
  const r = new Map<string, string[]>()
  for (const [pid, x] of await casosDasPessoas(c, ids)) {
    const avisos = avisosDosCasos(x.casos, x.desfeitas)
    if (avisos.length) r.set(pid, avisos)
  }
  return r
}

/** A comissão (ou a plenária) decidiu que esta pessoa entra: a mesa credencia mesmo fora do prazo. */
export async function liberadoPelaComissao(c: Congresso, participanteId: string): Promise<number | null> {
  const x = (await casosDasPessoas(c, [participanteId])).get(participanteId)
  return x ? casoQueLibera(x.casos, x.desfeitas) : null
}

// ── Abrir, julgar, recorrer ─────────────────────────────────────────────────

export type NovoCaso = {
  tipo: TipoCaso
  participanteId: string
  pedido: PedidoCaso | null
  papelPedidoId: string | null
  motivo: string
  autorNome: string | null
  autorParticipanteId: string | null
  canal: "mesa" | "link"
}

async function lerPoderesDoCongresso(tenantId: string, congressoId: string) {
  const admin = await createAdminClient()
  const { data } = await admin.from("congressos").select("poderes_comissao, poderes_parecer, poderes_lido_em, poderes_lido_por").eq("emp_proprietaria_id", tenantId).eq("id", congressoId).single()
  return {
    comissao: (data?.poderes_comissao as string | null) ?? null,
    parecer: (data?.poderes_parecer as string | null) ?? null,
    lidoEm: (data?.poderes_lido_em as string | null) ?? null,
    lidoPor: (data?.poderes_lido_por as string | null) ?? null,
  }
}

export async function abrirCaso(c: Congresso, tenantId: string, d: NovoCaso, registradoPor: string): Promise<{ erro?: string; numero?: number }> {
  const r = regrasDePoderes(c)
  const dia = await dadosDoDia(c.id)
  const p = dia.participantes.find((x) => x.id === d.participanteId)
  if (!p) return { erro: "Participante não encontrado." }
  const pessoa = { situacao: p.situacao, credenciado: !!p.credenciadoEm, papelId: p.papelId }
  const pedido = d.pedido ?? pedidoPadrao(d.tipo, pessoa)
  const poderes = await lerPoderesDoCongresso(tenantId, c.id)
  const problema = podeAbrirCaso({
    quemJulga: r.quemJulga,
    tipo: d.tipo,
    pedido,
    pessoa,
    prazo: r.prazo,
    parecerLidoEm: poderes.lidoEm,
    agora: new Date(),
    papelPedidoId: d.papelPedidoId,
    motivo: d.motivo,
  })
  if (problema) return { erro: problema }
  if (d.papelPedidoId && !dia.papelPorId.has(d.papelPedidoId)) return { erro: "Papel não encontrado." }
  const admin = await createAdminClient()
  // Número sequencial: tenta de novo se outro caso pegou o mesmo número.
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const { data: ult } = await admin
      .from("congresso_poderes_casos")
      .select("numero")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", c.id)
      .order("numero", { ascending: false })
      .limit(1)
    const numero = ((ult?.[0]?.numero as number | undefined) ?? 0) + 1
    const { error } = await admin.from("congresso_poderes_casos").insert({
      emp_proprietaria_id: tenantId,
      congresso_id: c.id,
      numero,
      tipo: d.tipo,
      participante_id: p.id,
      pedido,
      papel_pedido_id: pedido === "trocar_papel" ? d.papelPedidoId : null,
      motivo: d.motivo.trim(),
      autor_nome: d.autorNome?.trim() || null,
      autor_participante_id: d.autorParticipanteId,
      canal: d.canal,
      registrado_por: registradoPor,
    })
    if (!error) {
      await registrarHistorico(c.id, p.id, "poderes_caso", { numero, tipo: d.tipo, pedido, canal: d.canal }, null)
      return { numero }
    }
    if (error.code !== "23505") return { erro: mensagemErro(error) }
  }
  return { erro: "Não foi possível numerar o caso agora. Tente de novo." }
}

/**
 * Aplica uma mudança no participante (situação, papel, credencial). Tirar a
 * credencial também invalida o crachá ativo (é a rotina de descredenciar dos
 * casos: julgamento, desfazer e reforma pela plenária).
 */
async function aplicarMudanca(ctx: Contexto, participanteId: string, m: Mudanca, numero: number, quem = "Decisão da comissão de verificação de poderes"): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const upd: Record<string, unknown> = {}
  if (m.situacao !== undefined) upd.situacao = m.situacao
  if (m.papelId !== undefined) upd.papel_id = m.papelId
  if (m.credenciado === false) {
    upd.credenciado_em = null
    upd.credenciado_por = null
  }
  if (Object.keys(upd).length) {
    const { error } = await admin
      .from("congresso_participantes")
      .update({ ...upd, updated_at: agoraIso() })
      .eq("emp_proprietaria_id", ctx.tenantId)
      .eq("congresso_id", ctx.c.id)
      .eq("id", participanteId)
    if (error) return { erro: mensagemErro(error) }
  }
  if (m.credenciado === false) {
    await admin
      .from("congresso_crachas")
      .update({ ativo: false, invalidado_em: agoraIso(), motivo: `${quem} (caso ${numero})` })
      .eq("emp_proprietaria_id", ctx.tenantId)
      .eq("participante_id", participanteId)
      .eq("ativo", true)
  }
  return {}
}

async function obterCaso(ctx: Contexto, id: string): Promise<Caso | null> {
  const [linhas, d] = await Promise.all([lerCasos(ctx.c.id, ctx.tenantId, { id }), dadosDoDia(ctx.c.id)])
  return linhas[0] ? paraCaso(linhas[0], d) : null
}

/** A pessoa está credenciada agora? (para desfazer uma liberação já usada pela mesa) */
async function credenciadoAgora(ctx: Contexto, participanteId: string): Promise<boolean> {
  const d = await dadosDoDia(ctx.c.id)
  return !!d.participantes.find((x) => x.id === participanteId)?.credenciadoEm
}

async function efeitoDoCaso(ctx: Contexto, caso: Caso): Promise<Efeito | null> {
  const d = await dadosDoDia(ctx.c.id)
  const p = d.participantes.find((x) => x.id === caso.participanteId)
  if (!p) return null
  const papel = caso.papelPedidoId ? d.papelPorId.get(caso.papelPedidoId) : undefined
  return efeitoDoDeferimento(caso.pedido, { situacao: p.situacao, credenciado: !!p.credenciadoEm, papelId: p.papelId }, papel ? { id: papel.id, nome: papel.nome } : null)
}

export async function julgarCaso(ctx: Contexto, id: string, decisao: "deferido" | "indeferido", fundamentacao: string): Promise<{ erro?: string; efeito?: string }> {
  const caso = await obterCaso(ctx, id)
  if (!caso) return { erro: "Caso não encontrado." }
  if (caso.situacao !== "aberto") return { erro: "Este caso já foi julgado ou retirado." }
  if (fundamentacao.trim().length < 5) return { erro: "Escreva a fundamentação da decisão." }
  const efeito = decisao === "deferido" ? await efeitoDoCaso(ctx, caso) : null
  if (efeito) {
    const r = await aplicarMudanca(ctx, caso.participanteId, efeito.mudanca, caso.numero)
    if (r.erro) return r
  }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_poderes_casos")
    .update({ situacao: decisao, decisao: fundamentacao.trim(), decidido_por: ctx.autor.nome, decidido_em: agoraIso(), efeito, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", id)
    .eq("situacao", "aberto")
  if (error) return { erro: mensagemErro(error) }
  await registrarHistorico(ctx.c.id, caso.participanteId, "poderes_decisao", { numero: caso.numero, decisao, efeito: efeito?.descricao ?? null }, ctx.autor.usuarioId ?? null)
  return { efeito: efeito?.descricao }
}

/**
 * Desfaz a decisão (engano): volta o efeito e o caso fica aberto de novo.
 * Se a decisão liberou a pessoa e a mesa já a credenciou, a credencial cai.
 * Se a decisão tirou a credencial, ela não volta sozinha: o histórico marca o
 * caso, e a pessoa fica liberada para credenciar de novo mesmo fora do prazo.
 */
export async function desfazerDecisao(ctx: Contexto, id: string): Promise<{ erro?: string; credencialRetirada?: boolean; liberaCredenciar?: boolean }> {
  const caso = await obterCaso(ctx, id)
  if (!caso) return { erro: "Caso não encontrado." }
  if (caso.situacao !== "deferido" && caso.situacao !== "indeferido") return { erro: "Este caso não tem decisão para desfazer." }
  if (caso.plenaria && caso.plenaria !== "pendente") return { erro: "A plenária já deliberou sobre este caso." }
  const volta = caso.efeito ? reverterEfeito(caso.efeito, { credenciado: await credenciadoAgora(ctx, caso.participanteId) }) : null
  if (volta) {
    const r = await aplicarMudanca(ctx, caso.participanteId, volta, caso.numero, "Decisão da comissão desfeita")
    if (r.erro) return r
  }
  const credencialRetirada = volta?.credenciado === false
  const liberaCredenciar = !!caso.efeito && efeitoTirouCredencial(caso.efeito)
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_poderes_casos")
    .update({ situacao: "aberto", decisao: null, decidido_por: null, decidido_em: null, efeito: null, plenaria: null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", id)
  if (error) return { erro: mensagemErro(error) }
  // liberaCredenciar: lido por casosDasPessoas (a mesa credencia de novo, mesmo fora do prazo).
  await registrarHistorico(ctx.c.id, caso.participanteId, "poderes_decisao_desfeita", { numero: caso.numero, credencialRetirada, liberaCredenciar }, ctx.autor.usuarioId ?? null)
  return { credencialRetirada, liberaCredenciar }
}

export async function retirarCaso(ctx: Contexto, id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_poderes_casos")
    .update({ situacao: "retirado", decidido_por: ctx.autor.nome, decidido_em: agoraIso(), updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", id)
    .eq("situacao", "aberto")
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Só se retira um caso ainda não julgado." }
}

export async function recorrerAPlenaria(ctx: Contexto, id: string): Promise<{ erro?: string }> {
  const caso = await obterCaso(ctx, id)
  if (!caso) return { erro: "Caso não encontrado." }
  if (!cabeRecursoPlenaria(regrasDePoderes(ctx.c).recursoPlenaria, caso)) return { erro: "Não cabe recurso à plenária neste caso." }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_poderes_casos").update({ plenaria: "pendente", updated_at: agoraIso() }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", id)
  return error ? { erro: mensagemErro(error) } : {}
}

/**
 * A plenária vota o recurso: manter a decisão da comissão ou reformá-la.
 * Reformar um deferimento desfaz o efeito; reformar um indeferimento aplica
 * o que se pedia.
 */
export async function decidirRecursoPlenaria(
  ctx: Contexto,
  id: string,
  d: { manter: number; reformar: number; abstencoes: number; obs: string | null }
): Promise<{ erro?: string; resultado?: PlenariaCaso; efeito?: string }> {
  const caso = await obterCaso(ctx, id)
  if (!caso) return { erro: "Caso não encontrado." }
  if (caso.plenaria !== "pendente") return { erro: "O recurso não está aguardando a plenária." }
  if ([d.manter, d.reformar, d.abstencoes].some((n) => !Number.isInteger(n) || n < 0)) return { erro: "Lance a contagem com números inteiros." }
  const resultado = resultadoDoRecurso(d.manter, d.reformar)
  if (!resultado) return { erro: "Empate: o regimento decide (nova votação ou voto da mesa)." }
  let efeito: Efeito | null = caso.efeito
  let descricao: string | undefined
  let credencialRetirada = false
  if (resultado === "reformada") {
    if (caso.situacao === "deferido" && caso.efeito) {
      const volta = reverterEfeito(caso.efeito, { credenciado: await credenciadoAgora(ctx, caso.participanteId) })
      const r = await aplicarMudanca(ctx, caso.participanteId, volta, caso.numero, "Decisão reformada pela plenária")
      if (r.erro) return r
      credencialRetirada = volta.credenciado === false
      descricao =
        caso.efeito.mudanca.credenciado === false
          ? "A plenária reformou a decisão: a inscrição voltou. Credencie a pessoa de novo na mesa (o crachá antigo não vale mais); o prazo não a barra."
          : credencialRetirada
            ? "A plenária reformou a decisão: a liberação caiu e a credencial que a mesa deu foi retirada (o crachá deixa de valer)."
            : "A plenária reformou a decisão: o que a comissão mudou foi desfeito."
      efeito = null
    } else if (caso.situacao === "indeferido") {
      efeito = await efeitoDoCaso(ctx, caso)
      if (efeito) {
        const r = await aplicarMudanca(ctx, caso.participanteId, efeito.mudanca, caso.numero)
        if (r.erro) return r
      }
      descricao = efeito ? `A plenária deu provimento ao pedido: ${efeito.descricao}` : "A plenária deu provimento ao pedido."
    }
  }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_poderes_casos")
    .update({
      plenaria: resultado,
      plenaria_favor: d.manter,
      plenaria_contra: d.reformar,
      plenaria_abstencoes: d.abstencoes,
      plenaria_obs: d.obs?.trim() || null,
      plenaria_em: agoraIso(),
      efeito,
      updated_at: agoraIso(),
    })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", id)
  if (error) return { erro: mensagemErro(error) }
  await registrarHistorico(ctx.c.id, caso.participanteId, "poderes_plenaria", { numero: caso.numero, resultado, credencialRetirada }, ctx.autor.usuarioId ?? null)
  return { resultado, efeito: descricao }
}

// ── Comissão e parecer ──────────────────────────────────────────────────────

export async function salvarComissao(ctx: Contexto, membros: string, parecer: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congressos")
    .update({ poderes_comissao: membros.trim() || null, poderes_parecer: parecer.trim() || null })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", ctx.c.id)
  return error ? { erro: mensagemErro(error) } : {}
}

/** Registra (ou desfaz) a leitura do parecer na plenária: encerra o prazo, se não houver data. */
export async function registrarLeitura(ctx: Contexto, lido: boolean): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congressos")
    .update({ poderes_lido_em: lido ? agoraIso() : null, poderes_lido_por: lido ? ctx.autor.nome : null })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", ctx.c.id)
  return error ? { erro: mensagemErro(error) } : {}
}

export type LinhaParecer = { rotulo: string; presenciais: number; aDistancia: number; votam: number }

export type DadosParecer = {
  comissao: string[]
  parecer: string | null
  lidoEm: string | null
  lidoPor: string | null
  porPapel: LinhaParecer[]
  porBase: LinhaParecer[]
  credenciados: number
  votam: number
  confirmadosSemCredencial: number
  trocas: number
  casos: Caso[]
  abertos: number
  quemJulga: QuemJulga
}

/** Números do parecer: quem está credenciado, por papel e por base, e com voto; e os casos. */
export async function dadosDoParecer(c: Congresso): Promise<DadosParecer> {
  const tenantId = await tenantAtual()
  const [d, poderes, casos, suspensos] = await Promise.all([dadosDoDia(c.id), lerPoderesDoCongresso(tenantId, c.id), listarCasos(c), suspensosDoVoto(c, tenantId)])
  const papelDe = (pid: string | null) => (pid ? d.papelPorId.get(pid) : undefined)
  const direitos = (pid: string | null) => {
    const papel = papelDe(pid)
    return papel ? normalizarDireitos(papel.categoria, papel.direitos) : null
  }
  // Com direito a voto agora: em exercício e sem o voto suspenso por impugnação (a mesma regra do voto).
  const votam = emExercicio(
    d.participantes.map((p) => ({ id: p.id, credenciado: !!p.credenciadoEm, situacao: p.situacao, categoria: papelDe(p.papelId)?.categoria ?? null, direitos: direitos(p.papelId) })),
    d.trocas
  )
  for (const id of suspensos.keys()) votam.delete(id)
  const credenciados = d.participantes.filter((p) => p.credenciadoEm && (p.situacao === "confirmado" || p.situacao === "inscrito"))
  const somar = (chave: (p: (typeof credenciados)[number]) => string) => {
    const m = new Map<string, LinhaParecer>()
    for (const p of credenciados) {
      const k = chave(p)
      const l = m.get(k) ?? { rotulo: k, presenciais: 0, aDistancia: 0, votam: 0 }
      if (p.modalidade === "distancia") l.aDistancia++
      else l.presenciais++
      if (votam.has(p.id)) l.votam++
      m.set(k, l)
    }
    return [...m.values()].sort((a, b) => b.presenciais + b.aDistancia - (a.presenciais + a.aDistancia) || a.rotulo.localeCompare(b.rotulo, "pt-BR"))
  }
  return {
    comissao: (poderes.comissao ?? "").split("\n").map((x) => x.trim()).filter(Boolean),
    parecer: poderes.parecer,
    lidoEm: poderes.lidoEm,
    lidoPor: poderes.lidoPor,
    porPapel: somar((p) => (p.papelId ? (d.papelPorId.get(p.papelId)?.nome ?? "Sem papel") : "Sem papel")),
    porBase: somar((p) => (p.unidadeId ? (d.unidades.find((u) => u.id === p.unidadeId)?.nome ?? "Sem base") : "Sem base")),
    credenciados: credenciados.length,
    votam: votam.size,
    confirmadosSemCredencial: d.participantes.filter((p) => p.situacao === "confirmado" && !p.credenciadoEm).length,
    trocas: d.trocas.length,
    casos,
    abertos: casos.filter((x) => x.situacao === "aberto" || x.plenaria === "pendente").length,
    quemJulga: regrasDePoderes(c).quemJulga,
  }
}

// ── Pelo link pessoal ───────────────────────────────────────────────────────

/** Quem é o dono do link, em qualquer situação (o recusado também recorre). */
export async function donoDoLink(token: string, tenantId: string): Promise<{ id: string; congressoId: string; situacao: string; credenciado: boolean } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_participantes")
    .select("id, congresso_id, situacao, credenciado_em")
    .eq("emp_proprietaria_id", tenantId)
    .eq("token_hash", hashToken(token))
    .maybeSingle()
  return data ? { id: data.id as string, congressoId: data.congresso_id as string, situacao: data.situacao as string, credenciado: !!data.credenciado_em } : null
}

export type CasoNoLink = { numero: number; tipo: string; pedido: string; sobreMim: boolean; pessoa: string; situacao: SituacaoCaso; decisao: string | null; plenaria: PlenariaCaso | null }

/** Os casos sobre a pessoa e os que ela apresentou. */
export async function casosNoLink(c: Congresso, tenantId: string, participanteId: string): Promise<CasoNoLink[]> {
  const admin = await createAdminClient()
  const [{ data }, d] = await Promise.all([
    admin
      .from("congresso_poderes_casos")
      .select("numero, tipo, pedido, participante_id, autor_participante_id, situacao, decisao, plenaria")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", c.id)
      .or(`participante_id.eq.${participanteId},autor_participante_id.eq.${participanteId}`)
      .order("numero"),
    dadosDoDia(c.id),
  ])
  return (data ?? []).map((x) => {
    const p = d.participantes.find((y) => y.id === x.participante_id)
    return {
      numero: x.numero as number,
      tipo: ROTULO_TIPO_CASO[x.tipo as TipoCaso],
      pedido: ROTULO_PEDIDO[x.pedido as PedidoCaso],
      sobreMim: x.participante_id === participanteId,
      pessoa: p ? (p.nomeSocial ?? p.nome) : "—",
      situacao: x.situacao as SituacaoCaso,
      decisao: (x.decisao as string | null) ?? null,
      plenaria: (x.plenaria as PlenariaCaso | null) ?? null,
    }
  })
}

/** Busca para impugnar pelo link: só nome e base, de quem está inscrito ou confirmado. */
export async function buscarParaImpugnar(c: Congresso, termo: string, eu: string): Promise<{ id: string; nome: string; base: string | null }[]> {
  const t = semAcento(termo.trim())
  if (t.length < 3) return []
  const d = await dadosDoDia(c.id)
  return d.participantes
    .filter((p) => p.id !== eu && (p.situacao === "confirmado" || p.situacao === "inscrito") && semAcento(`${p.nome} ${p.nomeSocial ?? ""}`).includes(t))
    .slice(0, 6)
    .map((p) => ({ id: p.id, nome: p.nomeSocial ?? p.nome, base: p.unidadeId ? (d.unidades.find((u) => u.id === p.unidadeId)?.nome ?? null) : null }))
}

// ── Mesa diretora ───────────────────────────────────────────────────────────

export type MembroDaMesa = {
  id: string
  participanteId: string | null
  nome: string
  cargo: string
  ordem: number
  genero: string | null
  entrouEm: string
  saiuEm: string | null
  saidaMotivo: string | null
  substituiuId: string | null
}

export type Mesa = {
  id: string
  sessaoId: string | null
  sessao: string | null
  forma: FormaMesa
  situacao: SituacaoMesa
  indicadaPor: string | null
  favor: number | null
  contra: number | null
  abstencoes: number | null
  decididaEm: string | null
  obs: string | null
  membros: MembroDaMesa[]
}

export async function listarMesas(c: Congresso, tenantId?: string): Promise<Mesa[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const [{ data: ms }, { data: mb }, d] = await Promise.all([
    admin
      .from("congresso_mesas")
      .select("id, sessao_id, forma, situacao, indicada_por, favor, contra, abstencoes, decidida_em, obs, created_at")
      .eq("emp_proprietaria_id", emp)
      .eq("congresso_id", c.id)
      .order("created_at"),
    admin
      .from("congresso_mesa_membros")
      .select("id, mesa_id, participante_id, nome, cargo, ordem, entrou_em, saiu_em, saida_motivo, substituiu_id")
      .eq("emp_proprietaria_id", emp)
      .eq("congresso_id", c.id)
      .order("ordem")
      .order("entrou_em"),
    dadosDoDia(c.id),
  ])
  const genero = new Map(d.participantes.map((p) => [p.id, p.genero]))
  return (ms ?? []).map((m) => ({
    id: m.id as string,
    sessaoId: (m.sessao_id as string | null) ?? null,
    sessao: m.sessao_id ? (d.sessoes.find((s) => s.id === m.sessao_id)?.titulo ?? "Sessão") : null,
    forma: m.forma as FormaMesa,
    situacao: m.situacao as SituacaoMesa,
    indicadaPor: (m.indicada_por as string | null) ?? null,
    favor: (m.favor as number | null) ?? null,
    contra: (m.contra as number | null) ?? null,
    abstencoes: (m.abstencoes as number | null) ?? null,
    decididaEm: (m.decidida_em as string | null) ?? null,
    obs: (m.obs as string | null) ?? null,
    membros: (mb ?? [])
      .filter((x) => x.mesa_id === m.id)
      .map((x) => ({
        id: x.id as string,
        participanteId: (x.participante_id as string | null) ?? null,
        nome: x.nome as string,
        cargo: x.cargo as string,
        ordem: x.ordem as number,
        genero: x.participante_id ? (genero.get(x.participante_id as string) ?? null) : null,
        entrouEm: x.entrou_em as string,
        saiuEm: (x.saiu_em as string | null) ?? null,
        saidaMotivo: (x.saida_motivo as string | null) ?? null,
        substituiuId: (x.substituiu_id as string | null) ?? null,
      })),
  }))
}

/** A mesa que vale agora (da sessão em curso, senão a do congresso), para o telão. */
export async function mesaVigente(c: Congresso, tenantId: string, sessaoId: string | null): Promise<{ cargo: string; nome: string }[]> {
  const m = mesaDaSessao(await listarMesas(c, tenantId), sessaoId)
  return m ? m.membros.filter((x) => !x.saiuEm).map((x) => ({ cargo: x.cargo, nome: x.nome })) : []
}

export async function criarMesa(ctx: Contexto, sessaoId: string | null, indicadaPor: string | null): Promise<{ erro?: string; id?: string }> {
  if (sessaoId && valor(ctx.c.config, "plenaria.mesa_por_sessao") !== true) return { erro: "Pela configuração, a mesa é uma só para o congresso." }
  const admin = await createAdminClient()
  const regra = valor<string>(ctx.c.config, "plenaria.mesa") ?? "referendada"
  const { data, error } = await admin
    .from("congresso_mesas")
    .insert({ emp_proprietaria_id: ctx.tenantId, congresso_id: ctx.c.id, sessao_id: sessaoId, forma: regra === "indicada" ? "indicada" : regra, indicada_por: indicadaPor?.trim() || null })
    .select("id")
    .single()
  if (error?.code === "23505") return { erro: sessaoId ? "Esta sessão já tem uma mesa em vigor." : "O congresso já tem uma mesa em vigor." }
  return error ? { erro: mensagemErro(error) } : { id: data.id as string }
}

async function mesaDoCtx(ctx: Contexto, mesaId: string): Promise<Mesa | null> {
  return (await listarMesas(ctx.c, ctx.tenantId)).find((m) => m.id === mesaId) ?? null
}

async function nomeDoParticipante(ctx: Contexto, participanteId: string | null, nome: string | null): Promise<{ erro?: string; nome?: string }> {
  if (participanteId) {
    const d = await dadosDoDia(ctx.c.id)
    const p = d.participantes.find((x) => x.id === participanteId)
    if (!p) return { erro: "Participante não encontrado." }
    return { nome: p.nomeSocial ?? p.nome }
  }
  return nome?.trim() ? { nome: nome.trim() } : { erro: "Escolha um participante ou escreva o nome do convidado." }
}

export async function adicionarMembro(ctx: Contexto, mesaId: string, d: { participanteId: string | null; nome: string | null; cargo: string }): Promise<{ erro?: string }> {
  const mesa = await mesaDoCtx(ctx, mesaId)
  if (!mesa) return { erro: "Mesa não encontrada." }
  if (mesa.situacao !== "proposta") return { erro: "A mesa já foi instalada: use Substituir para trocar alguém." }
  if (!d.cargo.trim()) return { erro: "Escolha a função." }
  const n = await nomeDoParticipante(ctx, d.participanteId, d.nome)
  if (n.erro) return n
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_mesa_membros").insert({
    emp_proprietaria_id: ctx.tenantId,
    congresso_id: ctx.c.id,
    mesa_id: mesaId,
    participante_id: d.participanteId,
    nome: n.nome,
    cargo: d.cargo.trim(),
    ordem: mesa.membros.length + 1,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

export async function removerMembro(ctx: Contexto, membroId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: m } = await admin.from("congresso_mesa_membros").select("mesa_id").eq("emp_proprietaria_id", ctx.tenantId).eq("id", membroId).maybeSingle()
  if (!m) return { erro: "Membro não encontrado." }
  const mesa = await mesaDoCtx(ctx, m.mesa_id as string)
  if (mesa?.situacao !== "proposta") return { erro: "A mesa já foi instalada: registre a saída ou a substituição." }
  const { error } = await admin.from("congresso_mesa_membros").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("id", membroId)
  return error ? { erro: mensagemErro(error) } : {}
}

/** Na mesa instalada: alguém sai (motivo) e, se houver, outra pessoa entra na mesma função. */
export async function substituirMembro(
  ctx: Contexto,
  membroId: string,
  d: { motivo: string; participanteId: string | null; nome: string | null }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: m } = await admin
    .from("congresso_mesa_membros")
    .select("id, mesa_id, cargo, ordem, saiu_em")
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", membroId)
    .maybeSingle()
  if (!m) return { erro: "Membro não encontrado." }
  if (m.saiu_em) return { erro: "Esta pessoa já saiu da mesa." }
  if (!d.motivo.trim()) return { erro: "Registre por que a pessoa sai da mesa." }
  const entra = d.participanteId || d.nome?.trim() ? await nomeDoParticipante(ctx, d.participanteId, d.nome) : null
  if (entra?.erro) return entra
  const agora = agoraIso()
  const { error } = await admin.from("congresso_mesa_membros").update({ saiu_em: agora, saida_motivo: d.motivo.trim() }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", membroId)
  if (error) return { erro: mensagemErro(error) }
  if (entra?.nome) {
    const { error: e2 } = await admin.from("congresso_mesa_membros").insert({
      emp_proprietaria_id: ctx.tenantId,
      congresso_id: ctx.c.id,
      mesa_id: m.mesa_id,
      participante_id: d.participanteId,
      nome: entra.nome,
      cargo: m.cargo,
      ordem: m.ordem,
      entrou_em: agora,
      substituiu_id: membroId,
    })
    if (e2) return { erro: mensagemErro(e2) }
  }
  return {}
}

export async function decidirMesaNaPlenaria(
  ctx: Contexto,
  mesaId: string,
  d: { aclamada: boolean; favor: number | null; contra: number | null; abstencoes: number | null; obs: string | null }
): Promise<{ erro?: string; situacao?: SituacaoMesa; avisos?: string[] }> {
  const mesa = await mesaDoCtx(ctx, mesaId)
  if (!mesa) return { erro: "Mesa não encontrada." }
  if (mesa.situacao !== "proposta") return { erro: "A decisão sobre esta mesa já foi registrada." }
  if (!mesa.membros.length) return { erro: "Componha a mesa antes de levá-la à plenária." }
  const regra = (valor<string>(ctx.c.config, "plenaria.mesa") ?? "referendada") as "indicada" | "referendada" | "eleita"
  const r = decidirMesa(regra, d)
  if (r.erro) return { erro: r.erro }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_mesas")
    .update({
      situacao: r.situacao,
      forma: r.forma,
      favor: d.aclamada ? null : d.favor,
      contra: d.aclamada ? null : d.contra,
      abstencoes: d.aclamada ? null : d.abstencoes,
      obs: d.obs?.trim() || null,
      decidida_em: agoraIso(),
      updated_at: agoraIso(),
    })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", mesaId)
  if (error) return { erro: mensagemErro(error) }
  return { situacao: r.situacao }
}

export async function desfazerDecisaoMesa(ctx: Contexto, mesaId: string): Promise<{ erro?: string }> {
  const mesa = await mesaDoCtx(ctx, mesaId)
  if (!mesa) return { erro: "Mesa não encontrada." }
  if (mesa.situacao === "proposta") return { erro: "Não há decisão para desfazer." }
  if (mesa.membros.some((m) => m.saiuEm))
    return { erro: "Houve substituições depois da instalação: a decisão não se desfaz mais. Para trocar alguém, use Substituir na linha da pessoa." }
  const admin = await createAdminClient()
  const regra = valor<string>(ctx.c.config, "plenaria.mesa") ?? "referendada"
  const { error } = await admin
    .from("congresso_mesas")
    .update({ situacao: "proposta", forma: regra, favor: null, contra: null, abstencoes: null, decidida_em: null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", mesaId)
  if (error?.code === "23505") return { erro: "Já existe outra composição em vigor para esta sessão." }
  return error ? { erro: mensagemErro(error) } : {}
}

export async function excluirMesa(ctx: Contexto, mesaId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_mesas")
    .delete()
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", mesaId)
    .neq("situacao", "instalada")
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Mesa instalada não se exclui: desfaça a decisão antes." }
}

export function cargosConfigurados(c: Congresso): string[] {
  return cargosDaMesa(valor<string>(c.config, "plenaria.mesa_cargos"))
}

/** O que o link pessoal mostra da verificação de poderes: os casos e se dá para recorrer ou impugnar. */
export async function poderesNoLink(
  c: Congresso,
  tenantId: string,
  eu: { id: string; situacao: string; credenciado: boolean }
): Promise<{ casos: CasoNoLink[]; prazoAberto: boolean; podeRecorrer: boolean; podeImpugnar: boolean } | null> {
  const r = regrasDePoderes(c)
  if (r.quemJulga === "nao_ha") return null
  const [casos, poderes] = await Promise.all([casosNoLink(c, tenantId, eu.id), lerPoderesDoCongresso(tenantId, c.id)])
  const prazoAberto = r.prazo ? Date.now() <= new Date(r.prazo).getTime() : !poderes.lidoEm
  const abertoSobreMim = casos.some((x) => x.sobreMim && x.situacao === "aberto")
  const contraMim = casos.some((x) => x.sobreMim && x.situacao === "deferido" && x.tipo === ROTULO_TIPO_CASO.impugnacao)
  const deFora = eu.situacao === "recusado" || eu.situacao === "lista_espera" || eu.situacao === "inscrito" || (eu.situacao === "confirmado" && !eu.credenciado)
  const pode = r.pelaLink && prazoAberto && eu.situacao !== "cancelado"
  if (!casos.length && !pode) return null
  return {
    casos,
    prazoAberto,
    podeRecorrer: pode && !abertoSobreMim && (deFora || contraMim),
    podeImpugnar: pode && eu.credenciado && eu.situacao === "confirmado",
  }
}
