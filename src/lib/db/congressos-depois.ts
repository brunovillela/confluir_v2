import "server-only"

/**
 * Congressos — depois do congresso (Fase 11).
 *
 * Pesquisa de avaliação respondida pelo link pessoal (quem respondeu fica
 * separado da resposta, como no voto secreto) e a memória entre edições: o
 * que já foi deliberado em todos os congressos, com o acompanhamento.
 * Regras puras em src/lib/congressos/pesquisa.ts.
 */

import { valor } from "@/lib/congressos/config"
import {
  MINIMO_PARA_MOSTRAR,
  PERGUNTAS_PADRAO,
  chaveDaPergunta,
  comparacaoEntreEdicoes,
  conferirPergunta,
  edicoesAnteriores,
  perguntasTravadas,
  resultadoPodeAparecer,
  resultadoDaPesquisa,
  situacaoDaPesquisa,
  validarRespostas,
  type ItemMemoria,
  type ModoPesquisa,
  type Pergunta,
  type Respostas,
  type SituacaoPesquisa,
  type TipoPergunta,
} from "@/lib/congressos/pesquisa"
import { lerEmLotes } from "@/lib/db/comum"
import { obterCongresso, type Congresso } from "@/lib/db/congressos"
import { encerramento } from "@/lib/db/congressos-encerramento"
import { participantePeloLink } from "@/lib/db/congressos-mocoes"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Ctx = ContextoRelatoria
type Resp = { erro?: string; ok?: string }

const TIPOS: TipoPergunta[] = ["nota", "escolha", "sim_nao", "texto"]

function paraPergunta(r: Record<string, unknown>): Pergunta {
  return {
    id: r.id as string,
    ordem: Number(r.ordem ?? 0),
    texto: r.texto as string,
    tipo: (TIPOS.includes(r.tipo as TipoPergunta) ? r.tipo : "nota") as TipoPergunta,
    opcoes: Array.isArray(r.opcoes) ? (r.opcoes as string[]) : [],
    obrigatoria: r.obrigatoria === true,
  }
}

// ── Perguntas ──────────────────────────────────────────────────────────────

export async function listarPerguntas(congressoId: string, tenantId?: string): Promise<Pergunta[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_pesquisa_perguntas")
    .select("id, ordem, texto, tipo, opcoes, obrigatoria")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", congressoId)
    .order("ordem")
    .order("created_at")
  return (data ?? []).map(paraPergunta)
}

export async function contarRespostas(congressoId: string, tenantId?: string): Promise<number> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const { count } = await admin
    .from("congresso_pesquisa_participacoes")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", congressoId)
  return count ?? 0
}

async function travadas(ctx: Ctx): Promise<string | null> {
  return perguntasTravadas(await contarRespostas(ctx.c.id, ctx.tenantId))
}

async function inserirPerguntas(ctx: Ctx, ps: Omit<Pergunta, "id">[]): Promise<Resp> {
  const trava = await travadas(ctx)
  if (trava) return { erro: trava }
  const atuais = await listarPerguntas(ctx.c.id, ctx.tenantId)
  const jaTem = new Set(atuais.map((p) => chaveDaPergunta(p.texto)))
  const novas = ps.filter((p) => !jaTem.has(chaveDaPergunta(p.texto)))
  if (!novas.length) return { ok: "Essas perguntas já estão na pesquisa." }
  const base = atuais.reduce((m, p) => Math.max(m, p.ordem), 0)
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_pesquisa_perguntas").insert(
    novas.map((p, i) => ({
      emp_proprietaria_id: ctx.tenantId,
      congresso_id: ctx.c.id,
      ordem: base + i + 1,
      texto: p.texto.trim(),
      tipo: p.tipo,
      opcoes: p.tipo === "escolha" ? p.opcoes.map((o) => o.trim()).filter(Boolean) : [],
      obrigatoria: p.obrigatoria,
    }))
  )
  if (error) return { erro: mensagemErro(error) }
  return { ok: `${novas.length} pergunta(s) incluída(s).` }
}

export async function usarPerguntasPadrao(ctx: Ctx): Promise<Resp> {
  return inserirPerguntas(ctx, PERGUNTAS_PADRAO)
}

/** Outras edições que têm perguntas, para copiar (a mais recente primeiro). */
export async function edicoesComPesquisa(c: Congresso): Promise<{ id: string; nome: string; perguntas: number }[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_pesquisa_perguntas")
    .select("congresso_id, congresso:congressos!inner(nome, created_at, ensaio)")
    .eq("emp_proprietaria_id", emp)
    .neq("congresso_id", c.id)
    // Ensaio não é edição (Fase 14).
    .eq("congresso.ensaio", false)
    .limit(5000)
  const por = new Map<string, { id: string; nome: string; quando: string; perguntas: number }>()
  for (const r of data ?? []) {
    const cg = (Array.isArray(r.congresso) ? r.congresso[0] : r.congresso) as { nome: string; created_at: string } | null
    const id = r.congresso_id as string
    const atual = por.get(id) ?? { id, nome: cg?.nome ?? "Congresso", quando: cg?.created_at ?? "", perguntas: 0 }
    atual.perguntas++
    por.set(id, atual)
  }
  return [...por.values()].sort((a, b) => b.quando.localeCompare(a.quando)).map(({ id, nome, perguntas }) => ({ id, nome, perguntas }))
}

export async function copiarPerguntas(ctx: Ctx, origemId: string): Promise<Resp> {
  const origem = await obterCongresso(origemId)
  if (!origem) return { erro: "Edição de origem não encontrada." }
  const ps = await listarPerguntas(origemId, ctx.tenantId)
  if (!ps.length) return { erro: "A edição escolhida não tem perguntas." }
  const r = await inserirPerguntas(ctx, ps)
  return r.ok && !r.ok.startsWith("Essas") ? { ok: `${r.ok.replace(" incluída(s).", "")} copiada(s) do ${origem.nome}: as médias poderão ser comparadas.` } : r
}

export async function salvarPergunta(
  ctx: Ctx,
  d: { id: string | null; texto: string; tipo: string; opcoes: string[]; obrigatoria: boolean }
): Promise<Resp> {
  const trava = await travadas(ctx)
  if (trava) return { erro: trava }
  const tipo = (TIPOS.includes(d.tipo as TipoPergunta) ? d.tipo : "nota") as TipoPergunta
  const opcoes = tipo === "escolha" ? d.opcoes.map((o) => o.trim()).filter(Boolean) : []
  const problema = conferirPergunta({ texto: d.texto, tipo, opcoes })
  if (problema) return { erro: problema }
  if (!d.id) return inserirPerguntas(ctx, [{ ordem: 0, texto: d.texto, tipo, opcoes, obrigatoria: d.obrigatoria }])
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_pesquisa_perguntas")
    .update({ texto: d.texto.trim(), tipo, opcoes, obrigatoria: d.obrigatoria })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", d.id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: "Pergunta salva." }
}

export async function excluirPergunta(ctx: Ctx, id: string): Promise<Resp> {
  const trava = await travadas(ctx)
  if (trava) return { erro: trava }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_pesquisa_perguntas").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).eq("id", id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: "Pergunta excluída." }
}

/** Sobe ou desce uma pergunta (troca a ordem com a vizinha). Não muda respostas: pode mesmo depois de travada. */
export async function moverPergunta(ctx: Ctx, id: string, direcao: "subir" | "descer"): Promise<Resp> {
  const ps = await listarPerguntas(ctx.c.id, ctx.tenantId)
  const i = ps.findIndex((p) => p.id === id)
  const j = direcao === "subir" ? i - 1 : i + 1
  if (i < 0 || j < 0 || j >= ps.length) return {}
  const ordem = ps.map((p, k) => ({ id: p.id, ordem: k + 1 }))
  ;[ordem[i].ordem, ordem[j].ordem] = [ordem[j].ordem, ordem[i].ordem]
  const admin = await createAdminClient()
  for (const o of [ordem[i], ordem[j]]) {
    const { error } = await admin.from("congresso_pesquisa_perguntas").update({ ordem: o.ordem }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", o.id)
    if (error) return { erro: mensagemErro(error) }
  }
  // As demais também ficam numeradas em sequência (podiam ter ordens repetidas).
  for (const o of ordem) {
    if (o.id === ordem[i].id || o.id === ordem[j].id) continue
    const atual = ps.find((p) => p.id === o.id)
    if (atual && atual.ordem !== o.ordem) await admin.from("congresso_pesquisa_perguntas").update({ ordem: o.ordem }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", o.id)
  }
  return {}
}

// ── Situação e resposta pelo link ──────────────────────────────────────────

export function regrasDaPesquisa(c: Congresso): { modo: ModoPesquisa; dias: number } {
  const modo = valor<string>(c.config, "encerramento.pesquisa")
  return {
    modo: (modo === "durante" || modo === "nao" ? modo : "ao_encerrar") as ModoPesquisa,
    dias: Number(valor(c.config, "encerramento.pesquisa_dias") ?? 15) || 15,
  }
}

export async function situacaoDaPesquisaDo(c: Congresso, tenantId?: string, perguntas?: number): Promise<SituacaoPesquisa> {
  const emp = tenantId ?? (await tenantAtual())
  const [fim, n] = await Promise.all([encerramento(c.id, emp), perguntas ?? listarPerguntas(c.id, emp).then((p) => p.length)])
  return situacaoDaPesquisa({ ...regrasDaPesquisa(c), encerradoEm: fim.encerradoEm, perguntas: n, agora: new Date() })
}

export type PesquisaNoLink = { situacao: SituacaoPesquisa; perguntas: Pergunta[]; jaRespondeu: boolean }

/** O que o link pessoal mostra: só para quem foi credenciado. Nulo quando não há nada a mostrar. */
export async function pesquisaNoLink(c: Congresso, tenantId: string, participanteId: string, credenciado: boolean): Promise<PesquisaNoLink | null> {
  if (!credenciado || regrasDaPesquisa(c).modo === "nao") return null
  const perguntas = await listarPerguntas(c.id, tenantId)
  const situacao = await situacaoDaPesquisaDo(c, tenantId, perguntas.length)
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_pesquisa_participacoes")
    .select("id")
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", c.id)
    .eq("participante_id", participanteId)
    .maybeSingle()
  const jaRespondeu = !!data
  if (!situacao.aberta && !jaRespondeu) return null
  return { situacao, perguntas, jaRespondeu }
}

export async function responderPesquisa(token: string, tenantId: string, bruto: Record<string, unknown>): Promise<Resp> {
  const eu = await participantePeloLink(token, tenantId)
  if (!eu) return { erro: "Link inválido ou expirado." }
  if (!eu.credenciado) return { erro: "A avaliação é para quem foi credenciado no congresso." }
  const c = await obterCongresso(eu.congressoId)
  if (!c) return { erro: "Congresso não encontrado." }
  const perguntas = await listarPerguntas(c.id, tenantId)
  const s = await situacaoDaPesquisaDo(c, tenantId, perguntas.length)
  if (!s.aberta) return { erro: s.motivo }
  const v = validarRespostas(perguntas, bruto)
  if ("erro" in v) return { erro: v.erro }
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("congresso_responder_pesquisa", {
    p_emp: tenantId,
    p_congresso: c.id,
    p_participante: eu.id,
    p_respostas: v.respostas,
  })
  if (error) return { erro: mensagemErro(error) }
  if (data === "ja_respondeu") return { erro: "Sua avaliação já tinha sido registrada. Obrigado!" }
  if (data !== "ok") return { erro: "Não foi possível registrar a avaliação." }
  return { ok: "Avaliação registrada. Obrigado! Ela é anônima: a comissão vê só o conjunto das respostas." }
}

// ── Resultado ──────────────────────────────────────────────────────────────

async function respostasDe(congressoId: string, emp: string): Promise<Respostas[]> {
  const admin = await createAdminClient()
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin.from("congresso_pesquisa_respostas").select("respostas").eq("emp_proprietaria_id", emp).eq("congresso_id", congressoId).range(de, ate)
  )
  return linhas.map((l) => (l.respostas && typeof l.respostas === "object" ? (l.respostas as Respostas) : {}))
}

export type ResultadoDoCongresso = {
  perguntas: Pergunta[]
  resultado: ReturnType<typeof resultadoDaPesquisa>
  /** Com a pesquisa aberta ou abaixo do mínimo, só o total aparece (anonimato). */
  mostrar: boolean
  situacao: SituacaoPesquisa
  /** Mesma pergunta (pelo texto) na edição anterior mais próxima (pela data do congresso) com a pesquisa fechada e respostas suficientes. */
  outra: { nome: string; medias: Map<string, number> } | null
}

export async function resultadoDoCongresso(c: Congresso): Promise<ResultadoDoCongresso> {
  const emp = await tenantAtual()
  const [perguntas, respostas] = await Promise.all([listarPerguntas(c.id, emp), respostasDe(c.id, emp)])
  const resultado = resultadoDaPesquisa(perguntas, respostas)
  const situacao = await situacaoDaPesquisaDo(c, emp, perguntas.length)
  let outra: ResultadoDoCongresso["outra"] = null
  const chaves = new Set(perguntas.filter((p) => p.tipo === "nota").map((p) => chaveDaPergunta(p.texto)))
  if (chaves.size) {
    // A edição anterior pela data do congresso (não pela do cadastro), e só com
    // a pesquisa dela já fechada e respostas suficientes: a mesma regra de
    // anonimato da edição atual.
    const candidatas = (await Promise.all((await edicoesComPesquisa(c)).map((ed) => obterCongresso(ed.id)))).filter((x): x is Congresso => !!x)
    for (const ed of edicoesAnteriores(c, candidatas)) {
      const ps = await listarPerguntas(ed.id, emp)
      if (!ps.some((p) => p.tipo === "nota" && chaves.has(chaveDaPergunta(p.texto)))) continue
      const rs = await respostasDe(ed.id, emp)
      if (rs.length < MINIMO_PARA_MOSTRAR) continue
      if (!resultadoPodeAparecer(rs.length, await situacaoDaPesquisaDo(ed, emp, ps.length))) continue
      const medias = comparacaoEntreEdicoes(resultado.perguntas, resultadoDaPesquisa(ps, rs).perguntas)
      if (medias.size) {
        outra = { nome: ed.nome, medias }
        break
      }
    }
  }
  return { perguntas, resultado, mostrar: resultadoPodeAparecer(resultado.total, situacao), situacao, outra }
}

// ── Memória entre edições ──────────────────────────────────────────────────

/** Todas as resoluções de todas as edições, com o acompanhamento. */
export async function itensDaMemoria(): Promise<{ itens: ItemMemoria[]; edicoes: { id: string; nome: string }[] }> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin
      .from("congresso_resolucoes")
      .select("id, congresso_id, numero, titulo, texto, situacao, reservada, congresso:congressos!inner(nome, encerrado_em, created_at, ensaio)")
      .eq("emp_proprietaria_id", emp)
      // O que se decidiu no ensaio não é memória (Fase 14).
      .eq("congresso.ensaio", false)
      .order("congresso_id")
      .order("numero")
      .range(de, ate)
  )
  const edicoes = new Map<string, { id: string; nome: string; quando: string }>()
  const itens: ItemMemoria[] = linhas.map((r) => {
    const cg = (Array.isArray(r.congresso) ? r.congresso[0] : r.congresso) as { nome: string; encerrado_em: string | null; created_at: string } | null
    const quando = cg?.encerrado_em ?? cg?.created_at ?? ""
    const id = r.congresso_id as string
    if (!edicoes.has(id)) edicoes.set(id, { id, nome: cg?.nome ?? "Congresso", quando })
    return {
      id: r.id as string,
      congressoId: id,
      congresso: cg?.nome ?? "Congresso",
      quando,
      numero: Number(r.numero),
      titulo: (r.titulo as string | null) ?? null,
      texto: r.texto as string,
      situacao: r.situacao as string,
      reservada: r.reservada === true,
    }
  })
  return { itens, edicoes: [...edicoes.values()].sort((a, b) => b.quando.localeCompare(a.quando)).map(({ id, nome }) => ({ id, nome })) }
}
