import "server-only"

/**
 * Congressos — preparação (Fase 10).
 *
 * O regimento em versões (proposta da comissão, destaques votados na plenária,
 * versão aprovada e alterações), o cronograma da comissão organizadora (um
 * projeto de Ferramentas → Projetos, com tarefas e marcos que acompanham as
 * datas do congresso) e a cópia do programa e do regimento para a edição
 * seguinte. Regras puras em src/lib/congressos/preparacao.ts.
 */

import { valor } from "@/lib/congressos/config"
import { recusaNoEnsaio } from "@/lib/congressos/ensaio"
import {
  bloqueioDaAprovacao,
  diaDe,
  estadoDoRegimento,
  maioriaDoRegimento,
  marcosDoCongresso,
  sincronizarMarcos,
  situacaoDoCronograma,
  tarefasCopiadas,
  tarefasPadrao,
  deslocarDataHora,
  type OrigemVersaoRegimento,
  type SituacaoDestaque,
  type TipoVersaoRegimento,
} from "@/lib/congressos/preparacao"
import { resultadoPlenaria, type FormaVotacao, type ResultadoPlenaria } from "@/lib/congressos/relatoria"
import { obterCongresso, type Congresso } from "@/lib/db/congressos"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Ctx = ContextoRelatoria
const agora = () => new Date().toISOString()
const t = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null)
const n = (v: unknown): number | null => (v === null || v === undefined || v === "" ? null : Number(v))

// ── Regimento ────────────────────────────────────────────────────────────────

export type Destaque = {
  id: string
  numero: number
  artigo: string | null
  texto: string
  autor: string | null
  situacao: SituacaoDestaque
  forma: FormaVotacao | null
  favor: number | null
  contra: number | null
  abstencoes: number | null
  explicacao: string | null
  decididoEm: string | null
}

export type VersaoRegimento = {
  id: string
  numero: number
  tipo: TipoVersaoRegimento
  origem: OrigemVersaoRegimento
  texto: string | null
  arquivoNome: string | null
  configVersao: number | null
  forma: FormaVotacao | null
  favor: number | null
  contra: number | null
  abstencoes: number | null
  explicacao: string | null
  deliberacao: string | null
  obs: string | null
  decididoEm: string | null
  registradoPor: string | null
  createdAt: string
  destaques: Destaque[]
}

export async function listarVersoesRegimento(c: Congresso): Promise<VersaoRegimento[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [v, d] = await Promise.all([
    admin.from("congresso_regimento_versoes").select("*").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("numero"),
    admin.from("congresso_regimento_destaques").select("*").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("numero"),
  ])
  const porVersao = new Map<string, Destaque[]>()
  for (const x of d.data ?? []) {
    const lista = porVersao.get(x.versao_id as string) ?? []
    lista.push({
      id: x.id as string,
      numero: Number(x.numero),
      artigo: t(x.artigo),
      texto: x.texto_proposto as string,
      autor: t(x.autor),
      situacao: x.situacao as SituacaoDestaque,
      forma: (t(x.forma) as FormaVotacao | null) ?? null,
      favor: n(x.favor),
      contra: n(x.contra),
      abstencoes: n(x.abstencoes),
      explicacao: t(x.explicacao),
      decididoEm: t(x.decidido_em),
    })
    porVersao.set(x.versao_id as string, lista)
  }
  return (v.data ?? []).map((x) => ({
    id: x.id as string,
    numero: Number(x.numero),
    tipo: x.tipo as TipoVersaoRegimento,
    origem: x.origem as OrigemVersaoRegimento,
    texto: t(x.texto),
    arquivoNome: t(x.arquivo_nome),
    configVersao: n(x.config_versao),
    forma: (t(x.forma) as FormaVotacao | null) ?? null,
    favor: n(x.favor),
    contra: n(x.contra),
    abstencoes: n(x.abstencoes),
    explicacao: t(x.explicacao),
    deliberacao: t(x.deliberacao),
    obs: t(x.obs),
    decididoEm: t(x.decidido_em),
    registradoPor: t(x.registrado_por),
    createdAt: x.created_at as string,
    destaques: porVersao.get(x.id as string) ?? [],
  }))
}

/** Insere uma versão com o próximo número (tenta de novo se outra pessoa pegou o mesmo). */
async function inserirVersao(c: Congresso, tenantId: string, dados: Record<string, unknown>): Promise<{ erro?: string; id?: string; numero?: number }> {
  const admin = await createAdminClient()
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const { data: ult } = await admin
      .from("congresso_regimento_versoes")
      .select("numero")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", c.id)
      .order("numero", { ascending: false })
      .limit(1)
      .maybeSingle()
    const numero = Number(ult?.numero ?? 0) + 1
    const { data, error } = await admin
      .from("congresso_regimento_versoes")
      .insert({ ...dados, emp_proprietaria_id: tenantId, congresso_id: c.id, numero })
      .select("id")
      .single()
    if (!error && data) return { id: data.id as string, numero }
    if (error?.code !== "23505") return { erro: mensagemErro(error) }
  }
  return { erro: "Não foi possível numerar a versão agora. Tente de novo." }
}

export async function registrarProposta(ctx: Ctx, d: { texto: string; arquivoNome: string | null; obs: string | null }): Promise<{ erro?: string; ok?: string }> {
  const texto = d.texto.trim()
  if (texto.length < 20) return { erro: "Cole o texto do regimento ou escolha o arquivo." }
  const r = await inserirVersao(ctx.c, ctx.tenantId, {
    tipo: "proposta",
    origem: "comissao",
    texto,
    arquivo_nome: d.arquivoNome,
    config_versao: ctx.c.configVersao,
    obs: d.obs,
    registrado_por: ctx.autor.nome,
  })
  if (r.erro) return { erro: r.erro }
  const jaAprovado = !!ctx.c.regimentoAprovadoEm
  return { ok: `Versão ${r.numero} registrada como proposta${jaAprovado ? " de alteração" : ""}. Os destaques da plenária entram nela.` }
}

async function versaoEmApreciacao(c: Congresso): Promise<{ versoes: VersaoRegimento[]; emApreciacao: VersaoRegimento | null; vigente: VersaoRegimento | null }> {
  const versoes = await listarVersoesRegimento(c)
  const e = estadoDoRegimento(versoes)
  return { versoes, emApreciacao: e.emApreciacao, vigente: e.vigente }
}

export async function registrarDestaque(ctx: Ctx, d: { artigo: string | null; texto: string; autor: string | null }): Promise<{ erro?: string; ok?: string }> {
  if (!d.texto.trim()) return { erro: "Escreva a redação proposta pelo destaque (ou \"suprimir\")." }
  const { emApreciacao } = await versaoEmApreciacao(ctx.c)
  if (!emApreciacao) return { erro: "Não há proposta de regimento em apreciação." }
  const admin = await createAdminClient()
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const numero = Math.max(0, ...emApreciacao.destaques.map((x) => x.numero)) + 1 + tentativa
    const { error } = await admin.from("congresso_regimento_destaques").insert({
      emp_proprietaria_id: ctx.tenantId,
      congresso_id: ctx.c.id,
      versao_id: emApreciacao.id,
      numero,
      artigo: d.artigo?.trim() || null,
      texto_proposto: d.texto.trim(),
      autor: d.autor?.trim() || null,
      registrado_por: ctx.autor.nome,
    })
    if (!error) return { ok: `Destaque ${numero} registrado.` }
    if (error.code !== "23505") return { erro: mensagemErro(error) }
  }
  return { erro: "Não foi possível numerar o destaque agora. Tente de novo." }
}

export type Votacao = { forma: FormaVotacao; favor: number | null; contra: number | null; abstencoes: number | null; declarado: ResultadoPlenaria | null }

/** Base da maioria absoluta: quem está credenciado e em exercício do voto agora. */
async function credenciadosComVoto(c: Congresso, v: Votacao): Promise<number | undefined> {
  if (v.forma !== "contagem" && v.forma !== "urna") return undefined
  const { painelDoDia } = await import("@/lib/db/congressos-dia")
  const dia = await painelDoDia(c).catch(() => null)
  return dia?.emExercicio
}

async function apurar(c: Congresso, jaAprovado: boolean, v: Votacao) {
  return resultadoPlenaria({
    forma: v.forma,
    maioria: maioriaDoRegimento(c.config, jaAprovado),
    aFavor: v.favor,
    contra: v.contra,
    abstencao: v.abstencoes,
    credenciadosComVoto: await credenciadosComVoto(c, v),
    declarado: v.declarado,
  })
}

async function destaqueDoCongresso(ctx: Ctx, id: string) {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_regimento_destaques")
    .select("id, numero, situacao, versao_id")
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", id)
    .maybeSingle()
  return data
}

export async function votarDestaque(ctx: Ctx, id: string, v: Votacao): Promise<{ erro?: string; ok?: string }> {
  const d = await destaqueDoCongresso(ctx, id)
  if (!d) return { erro: "Destaque não encontrado." }
  if (d.situacao !== "pendente") return { erro: "Este destaque já foi decidido." }
  const { emApreciacao, vigente } = await versaoEmApreciacao(ctx.c)
  if (emApreciacao?.id !== d.versao_id) return { erro: "Este destaque é de uma proposta que já saiu de apreciação." }
  const r = await apurar(ctx.c, !!vigente, v)
  if (r.erro || !r.resultado) return { erro: r.erro ?? "Resultado indefinido." }
  if (r.resultado === "empate") return { erro: r.explicacao ?? "Empate: repita a votação." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_regimento_destaques")
    .update({
      situacao: r.resultado === "aprovada" ? "aprovado" : "rejeitado",
      forma: v.forma,
      favor: v.favor,
      contra: v.contra,
      abstencoes: v.abstencoes,
      explicacao: r.explicacao ?? null,
      decidido_em: agora(),
      registrado_por: ctx.autor.nome,
    })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", id)
    .eq("situacao", "pendente")
  if (error) return { erro: mensagemErro(error) }
  return { ok: `Destaque ${d.numero} ${r.resultado === "aprovada" ? "aprovado" : "rejeitado"}. ${r.explicacao ?? ""}`.trim() }
}

export async function retirarOuReabrirDestaque(ctx: Ctx, id: string, acao: "retirar" | "reabrir"): Promise<{ erro?: string; ok?: string }> {
  const d = await destaqueDoCongresso(ctx, id)
  if (!d) return { erro: "Destaque não encontrado." }
  const { emApreciacao } = await versaoEmApreciacao(ctx.c)
  if (emApreciacao?.id !== d.versao_id) return { erro: "A proposta deste destaque já saiu de apreciação." }
  if (acao === "retirar" && d.situacao !== "pendente") return { erro: "Só se retira destaque pendente." }
  if (acao === "reabrir" && d.situacao === "pendente") return { erro: "O destaque já está pendente." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_regimento_destaques")
    .update(
      acao === "retirar"
        ? { situacao: "retirado", decidido_em: agora(), registrado_por: ctx.autor.nome }
        : { situacao: "pendente", forma: null, favor: null, contra: null, abstencoes: null, explicacao: null, decidido_em: null, registrado_por: ctx.autor.nome }
    )
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: acao === "retirar" ? `Destaque ${d.numero} retirado.` : `Destaque ${d.numero} voltou a pendente.` }
}

/**
 * Aprova a proposta em apreciação: grava a versão aprovada (ou a alteração) com
 * o texto final, a contagem, a deliberação e a versão da configuração em vigor,
 * e marca o regimento como aprovado (a trava da configuração passa a valer).
 */
export async function aprovarRegimento(
  ctx: Ctx,
  d: { texto: string; votacao: Votacao | null; deliberacao: string | null; obs: string | null }
): Promise<{ erro?: string; ok?: string }> {
  const { emApreciacao, vigente } = await versaoEmApreciacao(ctx.c)
  const texto = d.texto.trim()
  const pendentes = emApreciacao ? emApreciacao.destaques.filter((x) => x.situacao === "pendente").length : 0
  const bloqueio = bloqueioDaAprovacao({ temProposta: !!emApreciacao, textoVazio: texto.length < 20, destaquesPendentes: pendentes })
  if (bloqueio) return { erro: bloqueio }
  const porOrgao = !vigente && valor<string>(ctx.c.config, "regimento.aprovacao") === "orgao_externo"
  if (vigente && !d.deliberacao?.trim()) return { erro: "Alterar o regimento aprovado exige registrar a deliberação (ata, resolução)." }
  if (porOrgao && !d.deliberacao?.trim()) return { erro: "Informe o órgão e a deliberação que aprovou o regimento." }
  let explicacao: string | null = null
  if (!porOrgao) {
    if (!d.votacao) return { erro: "Registre como a plenária votou." }
    const r = await apurar(ctx.c, !!vigente, d.votacao)
    if (r.erro || !r.resultado) return { erro: r.erro ?? "Resultado indefinido." }
    if (r.resultado !== "aprovada") {
      return { erro: `${r.explicacao ?? "Não aprovado."} Nada foi gravado: a proposta continua em apreciação.` }
    }
    explicacao = r.explicacao ?? null
  }
  const v = d.votacao
  const ins = await inserirVersao(ctx.c, ctx.tenantId, {
    tipo: vigente ? "alteracao" : "aprovada",
    origem: porOrgao ? "orgao" : "plenaria",
    texto,
    config_versao: ctx.c.configVersao,
    forma: porOrgao ? null : v?.forma,
    favor: porOrgao ? null : v?.favor,
    contra: porOrgao ? null : v?.contra,
    abstencoes: porOrgao ? null : v?.abstencoes,
    explicacao,
    deliberacao: d.deliberacao?.trim() || null,
    obs: d.obs,
    decidido_em: agora(),
    registrado_por: ctx.autor.nome,
  })
  if (ins.erro) return { erro: ins.erro }
  if (!ctx.c.regimentoAprovadoEm) {
    const admin = await createAdminClient()
    await admin.from("congressos").update({ regimento_aprovado_em: agora(), updated_at: agora() }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", ctx.c.id)
  }
  const trava = valor(ctx.c.config, "regimento.trava") === "trava"
  return {
    ok: `${vigente ? "Alteração aprovada" : "Regimento aprovado"} (versão ${ins.numero}).${explicacao ? ` ${explicacao}` : ""}${
      !vigente && trava ? " A configuração agora só muda com deliberação registrada." : ""
    }`,
  }
}

/** Desfaz a última aprovação registrada por engano (a versão sai; sem nenhuma aprovada, o regimento volta a "não aprovado"). */
export async function desfazerAprovacao(ctx: Ctx, versaoId: string): Promise<{ erro?: string; ok?: string }> {
  const versoes = await listarVersoesRegimento(ctx.c)
  const ultima = versoes[versoes.length - 1]
  if (!ultima || ultima.id !== versaoId) return { erro: "Só a última versão registrada pode ser desfeita." }
  if (ultima.tipo === "proposta") return { erro: "Esta versão é uma proposta, não uma aprovação." }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_regimento_versoes").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("id", versaoId)
  if (error) return { erro: mensagemErro(error) }
  const restaAprovada = versoes.slice(0, -1).some((x) => x.tipo !== "proposta")
  if (!restaAprovada) {
    await admin.from("congressos").update({ regimento_aprovado_em: null, updated_at: agora() }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", ctx.c.id)
  }
  return { ok: `Versão ${ultima.numero} desfeita.${restaAprovada ? "" : " O regimento volta a constar como não aprovado."}` }
}

/** Exclui uma proposta que ninguém apreciou ainda (sem destaques decididos). */
export async function excluirProposta(ctx: Ctx, versaoId: string): Promise<{ erro?: string; ok?: string }> {
  const { emApreciacao } = await versaoEmApreciacao(ctx.c)
  if (!emApreciacao || emApreciacao.id !== versaoId) return { erro: "Só a proposta em apreciação pode ser excluída." }
  if (emApreciacao.destaques.some((x) => x.situacao === "aprovado" || x.situacao === "rejeitado")) {
    return { erro: "A plenária já votou destaques desta proposta: ela fica no histórico." }
  }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_regimento_versoes").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("id", versaoId)
  if (error) return { erro: mensagemErro(error) }
  return { ok: `Proposta (versão ${emApreciacao.numero}) excluída.` }
}

/** Configuração gravada numa versão (para comparar o que a aprovação congelou com a de agora). */
export async function configDaVersao(c: Congresso, versao: number) {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_config_versoes")
    .select("config")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("congresso_id", c.id)
    .eq("versao", versao)
    .maybeSingle()
  return data?.config ?? null
}

/** Regimento em vigor (ou a proposta) para o participante ler pelo link pessoal. */
export async function regimentoParaLeitura(c: Congresso): Promise<{ texto: string; tipo: "aprovado" | "proposta"; numero: number; data: string } | null> {
  const versoes = await listarVersoesRegimento(c)
  const e = estadoDoRegimento(versoes)
  const v = e.vigente ?? e.emApreciacao
  if (!v?.texto) return null
  return { texto: v.texto, tipo: e.vigente ? "aprovado" : "proposta", numero: v.numero, data: v.decididoEm ?? v.createdAt }
}

// ── Cronograma ───────────────────────────────────────────────────────────────

export type TarefaCronograma = { id: string; titulo: string; prazo: string | null; concluida: boolean; responsavel: string | null; prioridade: string | null }
export type MarcoCronograma = { id: string; titulo: string; data: string | null; concluido: boolean; automatico: boolean }

export type Cronograma = {
  projeto: { id: string; titulo: string; finalizado: boolean } | null
  tarefas: TarefaCronograma[]
  marcos: MarcoCronograma[]
  situacao: ReturnType<typeof situacaoDoCronograma>
}

async function tarefasDoProjeto(projetoId: string, tenantId: string): Promise<TarefaCronograma[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("demandas_check_tarefas")
    .select("id, titulo, data_prazo_entrega, concluido, demandado_id, prioridade")
    .eq("emp_proprietaria_id", tenantId)
    .eq("projeto_id", projetoId)
    .order("data_prazo_entrega", { nullsFirst: false })
    .limit(500)
  const nomes = await nomesDosUsuarios((data ?? []).map((x) => x.demandado_id as string).filter(Boolean), "guerra")
  return (data ?? []).map((x) => ({
    id: x.id as string,
    titulo: t(x.titulo) ?? "(sem título)",
    prazo: t(x.data_prazo_entrega),
    concluida: x.concluido === true,
    responsavel: x.demandado_id ? (nomes.get(x.demandado_id as string) ?? null) : null,
    prioridade: t(x.prioridade),
  }))
}

export async function cronogramaDoCongresso(c: Congresso): Promise<Cronograma> {
  const vazio: Cronograma = { projeto: null, tarefas: [], marcos: [], situacao: situacaoDoCronograma([], hojeSP()) }
  if (!c.cronogramaProjetoId) return vazio
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [p, m, auto, tarefas] = await Promise.all([
    admin.from("projeto").select("id, descricao_sumaria, finalizado").eq("emp_proprietaria_id", emp).eq("id", c.cronogramaProjetoId).maybeSingle(),
    admin.from("projeto_marcos").select("id, titulo, data_prevista, concluido_em").eq("emp_proprietaria_id", emp).eq("projeto_id", c.cronogramaProjetoId).order("data_prevista"),
    admin.from("congresso_cronograma_marcos").select("marco_id").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id),
    tarefasDoProjeto(c.cronogramaProjetoId, emp),
  ])
  if (!p.data) return vazio
  const automaticos = new Set((auto.data ?? []).map((x) => x.marco_id as string))
  return {
    projeto: { id: p.data.id as string, titulo: t(p.data.descricao_sumaria) ?? "(sem título)", finalizado: p.data.finalizado === true },
    tarefas,
    marcos: (m.data ?? []).map((x) => ({
      id: x.id as string,
      titulo: t(x.titulo) ?? "",
      data: t(x.data_prevista),
      concluido: !!x.concluido_em,
      automatico: automaticos.has(x.id as string),
    })),
    situacao: situacaoDoCronograma(
      tarefas.map((x) => ({ prazo: x.prazo, concluida: x.concluida })),
      hojeSP()
    ),
  }
}

/**
 * Mantém os marcos do cronograma em dia com as datas do congresso: cria o que
 * falta, ajusta data e nome do que mudou e tira o que saiu da configuração
 * (salvo o já cumprido). Não faz nada sem cronograma.
 */
export async function sincronizarMarcosDoCongresso(congressoId: string): Promise<{ criados: number; atualizados: number; removidos: number }> {
  const nada = { criados: 0, atualizados: 0, removidos: 0 }
  const c = await obterCongresso(congressoId)
  if (!c?.cronogramaProjetoId) return nada
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: ligados } = await admin
    .from("congresso_cronograma_marcos")
    .select("chave, marco_id, projeto_marcos(titulo, data_prevista, concluido_em)")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
  const existentes = (ligados ?? []).map((x) => {
    const m = (Array.isArray(x.projeto_marcos) ? x.projeto_marcos[0] : x.projeto_marcos) as { titulo?: string; data_prevista?: string; concluido_em?: string | null } | null
    return { chave: x.chave as string, marcoId: x.marco_id as string, titulo: m?.titulo ?? "", data: m?.data_prevista ?? null, concluido: !!m?.concluido_em }
  })
  const plano = sincronizarMarcos(marcosDoCongresso(c.config, { inicio: c.inicio, termino: c.termino }), existentes)
  for (const m of plano.criar) {
    const { data: novo, error } = await admin
      .from("projeto_marcos")
      .insert({ emp_proprietaria_id: emp, projeto_id: c.cronogramaProjetoId, titulo: m.titulo, data_prevista: m.data })
      .select("id")
      .single()
    if (error || !novo) {
      console.error("cronograma: marco", m.chave, error)
      continue
    }
    const { error: e2 } = await admin.from("congresso_cronograma_marcos").insert({ emp_proprietaria_id: emp, congresso_id: c.id, chave: m.chave, marco_id: novo.id })
    // Outra gravação criou o mesmo marco ao mesmo tempo: fica a dela.
    if (e2) await admin.from("projeto_marcos").delete().eq("emp_proprietaria_id", emp).eq("id", novo.id)
  }
  for (const m of plano.atualizar) {
    await admin.from("projeto_marcos").update({ titulo: m.titulo, data_prevista: m.data, updated_at: agora() }).eq("emp_proprietaria_id", emp).eq("id", m.marcoId)
  }
  if (plano.remover.length) await admin.from("projeto_marcos").delete().eq("emp_proprietaria_id", emp).in("id", plano.remover)
  return { criados: plano.criar.length, atualizados: plano.atualizar.length, removidos: plano.remover.length }
}

/** Sincroniza os marcos sem deixar a falha atrapalhar quem salvou a configuração. */
export async function sincronizarMarcosSemFalhar(congressoId: string): Promise<void> {
  await sincronizarMarcosDoCongresso(congressoId).catch((e) => console.error("cronograma: sincronizar marcos", e))
}

/** Congressos com cronograma (para copiar as tarefas de outra edição). */
export async function congressosComCronograma(excetoId: string): Promise<{ id: string; nome: string }[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congressos")
    .select("id, nome, edicao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("cronograma_projeto_id", "is", null)
    .neq("id", excetoId)
    .order("created_at", { ascending: false })
  return (data ?? []).map((c) => ({ id: c.id as string, nome: `${c.nome}${c.edicao ? ` (${c.edicao}ª)` : ""}` }))
}

/**
 * Cria o cronograma da comissão organizadora: um projeto (o do evento, se ele
 * já tiver um; senão, um novo, ligado ao evento), as tarefas (a lista padrão
 * ou as da edição escolhida, com os prazos andando junto com a abertura) e os
 * marcos das datas do congresso.
 */
export async function criarCronograma(ctx: Ctx, d: { copiarDe: string | null }): Promise<{ erro?: string; ok?: string; projetoId?: string }> {
  const c = ctx.c
  const noEnsaio = recusaNoEnsaio(c, "o cronograma em Projetos")
  if (noEnsaio) return { erro: noEnsaio }
  if (c.cronogramaProjetoId) return { erro: "O congresso já tem cronograma." }
  const usuarioId = ctx.autor.usuarioId ?? null
  if (!usuarioId) return { erro: "Entre com o seu usuário para criar o cronograma." }
  const admin = await createAdminClient()
  const emp = ctx.tenantId

  // Tarefas a criar: de outra edição ou a lista padrão.
  let lista: { titulo: string; prazo: string | null; prioridade: "alta" | "media" | "baixa" }[]
  let fonte = "a lista padrão"
  if (d.copiarDe) {
    const origem = await obterCongresso(d.copiarDe)
    if (!origem?.cronogramaProjetoId) return { erro: "A edição escolhida não tem cronograma." }
    const anteriores = await tarefasDoProjeto(origem.cronogramaProjetoId, emp)
    lista = tarefasCopiadas(
      anteriores.map((x) => ({ titulo: x.titulo, prazo: x.prazo, prioridade: (x.prioridade as "alta" | "media" | "baixa" | null) ?? null })),
      origem.inicio,
      c.inicio
    )
    fonte = `o cronograma de ${origem.nome}`
  } else lista = tarefasPadrao(c.config, c.inicio)

  // O projeto: o do evento, se houver; senão, um novo.
  let projetoId: string | null = null
  let reaproveitado = false
  if (c.eventoId) {
    const { data: ev } = await admin.from("eventos").select("projeto_id").eq("emp_proprietaria_id", emp).eq("id", c.eventoId).maybeSingle()
    projetoId = t(ev?.projeto_id)
    reaproveitado = !!projetoId
  }
  if (!projetoId) {
    const { data: p, error } = await admin
      .from("projeto")
      .insert({
        emp_proprietaria_id: emp,
        descricao_sumaria: `Cronograma — ${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        detalhamento: "Preparação do congresso pela comissão organizadora. Os marcos com as datas do congresso se atualizam sozinhos quando a configuração muda.",
        inicio: hojeSP(),
        termino_previsao: diaDe(c.termino) ?? diaDe(c.inicio),
        finalizado: false,
        estrategico: false,
      })
      .select("id")
      .single()
    if (error || !p) return { erro: `Não foi possível criar o projeto: ${mensagemErro(error)}` }
    projetoId = p.id as string
    if (c.eventoId) await admin.from("eventos").update({ projeto_id: projetoId }).eq("emp_proprietaria_id", emp).eq("id", c.eventoId).is("projeto_id", null)
  }

  // Liga ao congresso só se ninguém ligou outro ao mesmo tempo.
  const { data: ligou, error: eLiga } = await admin
    .from("congressos")
    .update({ cronograma_projeto_id: projetoId, updated_at: agora() })
    .eq("emp_proprietaria_id", emp)
    .eq("id", c.id)
    .is("cronograma_projeto_id", null)
    .select("id")
  if (eLiga) return { erro: mensagemErro(eLiga) }
  if (!ligou?.length) return { erro: "Outra pessoa criou o cronograma agora há pouco. Recarregue a página." }

  // Projeto do evento que já tinha tarefas: não duplica a lista.
  const jaTem = reaproveitado ? (await tarefasDoProjeto(projetoId, emp)).length : 0
  let criadas = 0
  if (!jaTem && lista.length) {
    const { garantirDemandaDoProjeto } = await import("@/lib/db/nucleo")
    const demanda = await garantirDemandaDoProjeto(projetoId, usuarioId)
    if (demanda.erro || !demanda.id) return { erro: demanda.erro ?? "Não foi possível preparar as tarefas do projeto." }
    const { error } = await admin.from("demandas_check_tarefas").insert(
      lista.map((x) => ({
        emp_proprietaria_id: emp,
        titulo: x.titulo,
        tipo: null,
        data_prazo_entrega: x.prazo,
        demandante_id: usuarioId,
        demandado_id: usuarioId,
        prioridade: x.prioridade,
        demanda_id: demanda.id,
        projeto_id: projetoId,
        concluido: false,
      }))
    )
    if (error) return { erro: `O projeto foi criado, mas as tarefas não: ${mensagemErro(error)}`, projetoId }
    criadas = lista.length
    const { sincronizarSituacaoDaDemanda } = await import("@/lib/db/demanda-situacao")
    await sincronizarSituacaoDaDemanda(demanda.id, usuarioId)
  }
  const marcos = await sincronizarMarcosDoCongresso(c.id)
  const hoje = hojeSP()
  const vencidas = criadas ? lista.filter((x) => x.prazo && x.prazo < hoje).length : 0
  const partes = [
    reaproveitado ? "Cronograma ligado ao projeto do evento" : "Cronograma criado",
    criadas ? `${criadas} tarefa(s) a partir de ${fonte}, em seu nome (troque o responsável no projeto)` : jaTem ? `o projeto já tinha ${jaTem} tarefa(s)` : null,
    marcos.criados ? `${marcos.criados} marco(s) das datas do congresso` : null,
    vencidas ? `${vencidas} tarefa(s) já nasceram com o prazo vencido: conclua o que já foi feito e ajuste o resto` : null,
  ].filter(Boolean)
  return { ok: `${partes.join("; ")}.${c.inicio ? "" : " O congresso não tem evento com data: as tarefas ficaram sem prazo."}`, projetoId }
}

/** Desliga o cronograma do congresso (o projeto continua em Ferramentas → Projetos). */
export async function desligarCronograma(ctx: Ctx): Promise<{ erro?: string; ok?: string }> {
  const admin = await createAdminClient()
  await admin.from("congresso_cronograma_marcos").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id)
  const { error } = await admin.from("congressos").update({ cronograma_projeto_id: null, updated_at: agora() }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", ctx.c.id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: "Cronograma desligado do congresso. O projeto, as tarefas e os marcos continuam em Ferramentas → Projetos." }
}

// ── Nova edição a partir da anterior ─────────────────────────────────────────

/**
 * Leva para a nova edição os grupos e as sessões (com as datas deslocadas pela
 * diferença entre as aberturas) e o regimento em vigor da anterior, como
 * proposta inicial. Chamado logo depois de criar o congresso por cópia.
 */
export async function copiarProgramaERegimento(
  novoId: string,
  origem: Congresso,
  deslocamento: number | null,
  autorNome: string
): Promise<{ grupos: number; sessoes: number; regimento: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { listarPrograma } = await import("@/lib/db/congressos")
  const [prog, novosEixos] = await Promise.all([
    listarPrograma(origem.id),
    admin.from("congresso_eixos").select("id, nome").eq("emp_proprietaria_id", emp).eq("congresso_id", novoId),
  ])
  const eixoNome = new Map(prog.eixos.map((e) => [e.id, e.nome]))
  const eixoNovo = new Map((novosEixos.data ?? []).map((e) => [e.nome as string, e.id as string]))
  const mapaEixo = (id: string | null) => (id ? (eixoNovo.get(eixoNome.get(id) ?? "") ?? null) : null)

  const grupoNovo = new Map<string, string>()
  for (const g of prog.grupos) {
    const { data } = await admin
      .from("congresso_grupos")
      .insert({ emp_proprietaria_id: emp, congresso_id: novoId, nome: g.nome, eixo_id: mapaEixo(g.eixoId), sala: g.sala, vagas: g.vagas, ordem: g.ordem })
      .select("id")
      .single()
    if (data) grupoNovo.set(g.id, data.id as string)
  }
  const mover = (v: string | null) => (v && deslocamento !== null ? deslocarDataHora(v, deslocamento) : null)
  let sessoes = 0
  if (prog.sessoes.length) {
    const { error } = await admin.from("congresso_sessoes").insert(
      prog.sessoes.map((s) => ({
        emp_proprietaria_id: emp,
        congresso_id: novoId,
        tipo: s.tipo,
        titulo: s.titulo,
        inicio: mover(s.inicio),
        fim: mover(s.fim),
        grupo_id: s.grupoId ? (grupoNovo.get(s.grupoId) ?? null) : null,
        eixo_id: mapaEixo(s.eixoId),
        local: s.local,
      }))
    )
    if (error) console.error("nova edição: sessões", error)
    else sessoes = prog.sessoes.length
  }

  const versoes = await listarVersoesRegimento(origem)
  const e = estadoDoRegimento(versoes)
  const base = e.vigente ?? e.emApreciacao
  let regimento = false
  if (base?.texto) {
    const { error } = await admin.from("congresso_regimento_versoes").insert({
      emp_proprietaria_id: emp,
      congresso_id: novoId,
      numero: 1,
      tipo: "proposta",
      origem: "edicao_anterior",
      texto: base.texto,
      config_versao: 1,
      obs: `Regimento ${e.vigente ? "aprovado" : "proposto"} em ${origem.nome}${origem.edicao ? ` (${origem.edicao}ª)` : ""}, versão ${base.numero}. Revise antes de levar à plenária.`,
      registrado_por: autorNome,
    })
    regimento = !error
  }
  return { grupos: grupoNovo.size, sessoes, regimento }
}
