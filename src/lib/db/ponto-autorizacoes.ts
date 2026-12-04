import "server-only"

import { randomUUID } from "node:crypto"

import type { SessaoPainel } from "@/lib/auth"
import { esquemaAusente, hojeSP, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { coordenaFuncionario, departamentosCoordenados, membrosDoDepartamento } from "@/lib/db/coordenador"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { podeAcessar } from "@/lib/permissoes"
import {
  LIMITES_PADRAO,
  periodoAutorizacao,
  textoMinutosHE,
  validarAutorizacao,
  type AutorizacaoHE,
  type DadosAutorizacao,
  type LimitesJornada,
  type PapelAutorizacao,
} from "@/lib/ponto-autorizacoes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * AUTORIZAÇÃO PRÉVIA DE HORA EXTRA (Onda A — 29/11/2026): leitura e gravação.
 * A regra (cobertura do dia, condições inaceitáveis) é de lib/ponto-autorizacoes.
 *
 * Quem autoriza: a gestão do Pessoal (qualquer funcionário) ou o coordenador
 * do departamento (só a equipe dele, nunca a si mesmo). A pessoa autorizada é
 * avisada no sino e no Telegram (sem dado sensível: período e limite).
 */

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

// ── Limites da entidade ─────────────────────────────────────────────────────

export async function limitesJornada(): Promise<LimitesJornada & { disponivel: boolean }> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_folha_config")
    .select("ponto_he_limite_diario_min, ponto_intervalo_min, ponto_interjornada_min, ponto_jornada_max_min, ponto_prazo_justificativa_dias")
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) return { ...LIMITES_PADRAO, disponivel: false }
  const n = (v: unknown, padrao: number) => (Number.isFinite(Number(v)) && v !== null ? Number(v) : padrao)
  return {
    disponivel: true,
    heDiarioMin: n(data?.ponto_he_limite_diario_min, LIMITES_PADRAO.heDiarioMin),
    intervaloMin: n(data?.ponto_intervalo_min, LIMITES_PADRAO.intervaloMin),
    interjornadaMin: n(data?.ponto_interjornada_min, LIMITES_PADRAO.interjornadaMin),
    jornadaMaxMin: n(data?.ponto_jornada_max_min, LIMITES_PADRAO.jornadaMaxMin),
    prazoJustificativaDias: n(data?.ponto_prazo_justificativa_dias, LIMITES_PADRAO.prazoJustificativaDias),
  }
}

export async function salvarLimitesJornada(l: LimitesJornada): Promise<{ erro?: string }> {
  const { admin, emp } = await ctx()
  const { error } = await admin.from("pessoal_folha_config").upsert(
    {
      emp_proprietaria_id: emp,
      ponto_he_limite_diario_min: l.heDiarioMin,
      ponto_intervalo_min: l.intervaloMin,
      ponto_interjornada_min: l.interjornadaMin,
      ponto_jornada_max_min: l.jornadaMaxMin,
      ponto_prazo_justificativa_dias: l.prazoJustificativaDias,
    },
    { onConflict: "emp_proprietaria_id" }
  )
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

// ── Quem pode autorizar quem ────────────────────────────────────────────────

export type PessoaAutorizavel = { usuarioId: string; nome: string; departamento: string }

/**
 * As pessoas que a sessão pode autorizar e com que papel: a gestão do Pessoal,
 * todos os funcionários ativos menos ela mesma; o coordenador, os funcionários ativos dos
 * departamentos que coordena (menos ele). Sem nenhum dos dois, null.
 */
export async function quemPodeAutorizar(sessao: SessaoPainel): Promise<{ papel: PapelAutorizacao; pessoas: PessoaAutorizavel[] } | null> {
  const uid = String(sessao.usuario.id)
  const ativos = (await funcionariosDaArea()).filter((f) => f.ativo)
  const pessoa = (f: (typeof ativos)[number]) => ({ usuarioId: f.usuarioId, nome: f.nome, departamento: f.departamento ?? "Sem departamento" })
  if (podeAcessar(sessao.permissoes, "pessoal_gestao")) {
    // Nem a gestão autoriza a própria hora extra (30/11/2026).
    return { papel: "pessoal", pessoas: ativos.filter((f) => f.usuarioId !== uid).map(pessoa).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }
  }
  const deptos = await departamentosCoordenados(uid)
  if (!deptos.length) return null
  const equipe = new Set<string>()
  for (const d of deptos) for (const id of (await membrosDoDepartamento(d.id)).ids) equipe.add(id)
  equipe.delete(uid)
  const pessoas = ativos.filter((f) => equipe.has(f.usuarioId)).map(pessoa)
  return { papel: "coordenador", pessoas: pessoas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export type AutorizacaoLista = AutorizacaoHE & { nome: string; autorizadoPorNome: string | null }

function daLinha(l: Record<string, unknown>): AutorizacaoHE {
  return {
    id: String(l.id),
    loteId: String(l.lote_id),
    funcionarioId: String(l.funcionario_id),
    inicio: String(l.inicio),
    fim: String(l.fim),
    limiteDiarioMin: l.limite_diario_min === null || l.limite_diario_min === undefined ? null : Number(l.limite_diario_min),
    dsrFeriado: l.dsr_feriado === true,
    motivo: texto(l.motivo) ?? "",
    autorizadoPor: texto(l.autorizado_por),
    papel: l.papel === "coordenador" ? "coordenador" : "pessoal",
    criadaEm: String(l.created_at),
    canceladaEm: texto(l.cancelada_em),
    motivoCancelamento: texto(l.motivo_cancelamento),
  }
}

const COLUNAS = "id, lote_id, funcionario_id, inicio, fim, limite_diario_min, dsr_feriado, motivo, autorizado_por, papel, created_at, cancelada_em, motivo_cancelamento"

/**
 * Autorizações (das pessoas dadas, ou todas), das mais recentes às mais
 * antigas. `desde` corta as que terminaram antes da data.
 */
export async function listarAutorizacoes(opcoes: { funcionarioIds?: string[]; desde?: string } = {}): Promise<{ disponivel: boolean; autorizacoes: AutorizacaoLista[] }> {
  const { admin, emp } = await ctx()
  if (opcoes.funcionarioIds && !opcoes.funcionarioIds.length) return { disponivel: true, autorizacoes: [] }
  let q = admin.from("pessoal_ponto_autorizacoes_he").select(COLUNAS).eq("emp_proprietaria_id", emp)
  if (opcoes.funcionarioIds) q = q.in("funcionario_id", opcoes.funcionarioIds)
  if (opcoes.desde) q = q.gte("fim", opcoes.desde)
  const { data, error } = await q.order("inicio", { ascending: false }).limit(1000)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, autorizacoes: [] }
    throw new Error(`Falha ao ler as autorizações de hora extra: ${mensagemErro(error)}`)
  }
  const lista = ((data ?? []) as Record<string, unknown>[]).map(daLinha)
  const nomes = await nomesDosUsuarios([...new Set(lista.flatMap((a) => [a.funcionarioId, a.autorizadoPor].filter((x): x is string => Boolean(x))))])
  return {
    disponivel: true,
    autorizacoes: lista.map((a) => ({
      ...a,
      nome: nomes.get(a.funcionarioId) ?? "(sem nome)",
      autorizadoPorNome: a.autorizadoPor ? (nomes.get(a.autorizadoPor) ?? null) : null,
    })),
  }
}

// ── Gravação ────────────────────────────────────────────────────────────────

export async function criarAutorizacoes(
  sessao: SessaoPainel,
  dados: DadosAutorizacao
): Promise<{ erro?: string; campo?: string; criadas?: number; loteId?: string }> {
  const permitido = await quemPodeAutorizar(sessao)
  if (!permitido) return { erro: "Você não autoriza hora extra: é preciso cuidar do Pessoal ou coordenar o departamento da pessoa." }
  const pode = new Set(permitido.pessoas.map((p) => p.usuarioId))
  const fora = dados.funcionarios.filter((f) => !pode.has(f))
  if (fora.length) return { erro: "Há pessoas fora da sua equipe na seleção.", campo: "funcionario" }
  const limites = await limitesJornada()
  if (!limites.disponivel) return { erro: "A autorização de hora extra ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados)." }
  const invalido = validarAutorizacao(dados, limites, hojeSP())
  if (invalido) return invalido

  const { admin, emp } = await ctx()
  const loteId = randomUUID()
  const uid = String(sessao.usuario.id)
  const { error } = await admin.from("pessoal_ponto_autorizacoes_he").insert(
    dados.funcionarios.map((f) => ({
      emp_proprietaria_id: emp,
      lote_id: loteId,
      funcionario_id: f,
      inicio: dados.inicio,
      fim: dados.fim,
      limite_diario_min: dados.limiteDiarioMin,
      dsr_feriado: dados.dsrFeriado,
      motivo: dados.motivo.trim(),
      autorizado_por: uid,
      papel: permitido.papel,
    }))
  )
  if (error) return { erro: esquemaAusente(error) ? "A autorização de hora extra ainda não está ligada nesta entidade." : `Não foi possível gravar: ${mensagemErro(error)}` }

  const limite = textoMinutosHE(dados.limiteDiarioMin ?? limites.heDiarioMin)
  const periodo = periodoAutorizacao(dados)
  const mensagem = `Hora extra autorizada para você: ${periodo}, até ${limite} por dia${dados.dsrFeriado ? " (vale também em domingo, folga e feriado)" : ""}. Motivo: ${dados.motivo.trim().slice(0, 120)}. Veja em Meu perfil → Ponto.`
  for (const f of dados.funcionarios) {
    try {
      await criarNotificacao({ usuarioId: f, texto: mensagem, link: "/painel/perfil/ponto#horas-extras-autorizadas" })
    } catch (e) {
      console.error("Falha ao avisar a autorização de hora extra:", e)
    }
    // Sem o motivo (texto livre) no Telegram (Onda 3, 04/12/2026).
    const curta = `Hora extra autorizada para você: ${periodo}, até ${limite} por dia${dados.dsrFeriado ? " (vale também em domingo, folga e feriado)" : ""}. Veja o motivo em Meu perfil → Ponto.`
    await enviarPushTelegram(f, curta, "ponto_autorizacao_he", undefined, undefined, "/painel/perfil/ponto#horas-extras-autorizadas").catch(() => undefined)
  }
  return { criadas: dados.funcionarios.length, loteId }
}

/**
 * Cancela uma autorização (ou todas as do lote, ainda não canceladas). Quem
 * pode: a gestão do Pessoal, ou o coordenador da pessoa. A pessoa é avisada.
 */
export async function cancelarAutorizacao(
  sessao: SessaoPainel,
  id: string,
  motivo: string,
  todoLote: boolean
): Promise<{ erro?: string; canceladas?: number }> {
  if (!motivo.trim()) return { erro: "Diga por que a autorização foi cancelada." }
  const { admin, emp } = await ctx()
  const { data: a } = await admin.from("pessoal_ponto_autorizacoes_he").select(COLUNAS).eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!a) return { erro: "Autorização não encontrada." }
  const alvo = daLinha(a as Record<string, unknown>)
  if (alvo.canceladaEm) return { erro: "Esta autorização já estava cancelada." }
  let ids = [alvo.id]
  if (todoLote) {
    const { data: lote } = await admin
      .from("pessoal_ponto_autorizacoes_he")
      .select(COLUNAS)
      .eq("emp_proprietaria_id", emp)
      .eq("lote_id", alvo.loteId)
      .is("cancelada_em", null)
    ids = ((lote ?? []) as Record<string, unknown>[]).map((l) => String(l.id))
  }
  const { data: linhas } = await admin.from("pessoal_ponto_autorizacoes_he").select("id, funcionario_id").in("id", ids)
  const gestao = podeAcessar(sessao.permissoes, "pessoal_gestao")
  const uid = String(sessao.usuario.id)
  for (const l of linhas ?? []) {
    if (!gestao && !(await coordenaFuncionario(uid, String(l.funcionario_id)))) {
      return { erro: "Só a gestão do Pessoal ou o coordenador da pessoa cancela a autorização." }
    }
  }
  const { error } = await admin
    .from("pessoal_ponto_autorizacoes_he")
    .update({ cancelada_em: new Date().toISOString(), cancelada_por: uid, motivo_cancelamento: motivo.trim() })
    .in("id", ids)
    .is("cancelada_em", null)
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  // Cancelada depois de começar (Onda 3, 04/12/2026): os dias já trabalhados
  // passam a pedir justificativa, com prazo contado de agora — e a pessoa sabe.
  const jaComecou = alvo.inicio <= hojeSP()
  const efeito = jaComecou ? " Os dias já trabalhados com hora extra nesse período passam a pedir justificativa em Meu perfil → Ponto, com prazo contado de hoje." : ""
  const mensagem = `A autorização de hora extra de ${periodoAutorizacao(alvo)} foi cancelada. Motivo: ${motivo.trim().slice(0, 120)}.${efeito}`
  for (const l of linhas ?? []) {
    const f = String(l.funcionario_id)
    try {
      await criarNotificacao({ usuarioId: f, texto: mensagem, link: "/painel/perfil/ponto#horas-extras-autorizadas" })
    } catch {
      /* best-effort */
    }
    // Sem o motivo (texto livre) no Telegram, com o link (Onda 3, 04/12/2026).
    await enviarPushTelegram(f, `A autorização de hora extra de ${periodoAutorizacao(alvo)} foi cancelada.${efeito} Veja o motivo em Meu perfil → Ponto.`, "ponto_autorizacao_he", undefined, undefined, "/painel/perfil/ponto#horas-extras-autorizadas").catch(() => undefined)
  }
  return { canceladas: ids.length }
}
