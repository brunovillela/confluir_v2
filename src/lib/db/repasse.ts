import "server-only"

import { esquemaAusente, hojeSP, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { listarFontesPagadoras, type FontePagadora } from "@/lib/db/fontes"
import { listarGrupos } from "@/lib/db/grupos-empresariais"
import { listarRemessas } from "@/lib/db/receitas"
import {
  cobrancaAutomaticaEsgotada,
  competenciaAplica,
  dentroDoPeriodo,
  competenciaDoDia,
  competenciaValida,
  janelaCompetencias,
  PREFIXO_COBRANCA_AUTOMATICA,
  prazoDaCompetencia,
  quedaNaRelacao,
  regraEfetiva,
  situacaoEnvio,
  SITUACOES_COBRAR,
  somarMeses,
  TIPOS_CONTRIBUICAO,
  type RegraEfetiva,
  type RegraRepasse,
  type SituacaoEnvio,
  type TipoContribuicao,
} from "@/lib/repasse"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"
import { leituraProtegida } from "@/lib/leitura-protegida"

/**
 * Controle de envio das relações de desconto (08/11/2026). O dado das
 * relações e dos depósitos continua em Receitas (filiacao_recebe e
 * filiacao_recebe_comprovacao); aqui entram o prazo de cada empresa
 * (filiacao_repasse_regras), a trilha de cobranças (filiacao_repasse_eventos)
 * e as inclusões/exclusões de desconto comunicadas às empresas
 * (filiacao_desconto_comunicacoes). Migração 20261108183536.
 */

export const AVISO_SQL_REPASSE =
  "O controle de envio ainda não está no banco desta instalação (migração 20261108183536_controle_repasse_empregadores)."

type LinhaRegra = {
  id: string
  empresa_id: string | null
  tipo: string
  controla: boolean | null
  meses: number[] | null
  dia_envio: number | null
  dia_deposito: number | null
  observacao: string | null
}

const paraRegra = (l: LinhaRegra): RegraRepasse => ({
  controla: l.controla,
  meses: l.meses,
  diaEnvio: l.dia_envio,
  diaDeposito: l.dia_deposito,
  observacao: l.observacao,
})

export type RegrasRepasse = {
  disponivel: boolean
  /** Competência (AAAAMM) de início do controle; null = não ativado. */
  desde: number | null
  /** Criar sozinho a remessa das competências (migração 20261115153331). */
  remessaAutomatica: boolean
  geral: Partial<Record<TipoContribuicao, RegraRepasse>>
  porEmpresa: Map<string, Partial<Record<TipoContribuicao, RegraRepasse>>>
}

export async function regrasRepasse(): Promise<RegrasRepasse> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data, error }, { data: org, error: erroOrg }] = await Promise.all([
    admin
      .from("filiacao_repasse_regras")
      .select("id, empresa_id, tipo, controla, meses, dia_envio, dia_deposito, observacao")
      .eq("emp_proprietaria_id", emp),
    admin.from("empresa").select("filiacao_repasse_desde, filiacao_remessa_automatica").eq("id", emp).maybeSingle(),
  ])
  const vazio: RegrasRepasse = { disponivel: false, desde: null, remessaAutomatica: false, geral: {}, porEmpresa: new Map() }
  if (error) {
    if (esquemaAusente(error)) return vazio
    throw new Error(`Falha ao ler as regras do controle de envio: ${mensagemErro(error)}`)
  }
  // Sem isto, a falha parecia "controle não ativado".
  if (erroOrg && !esquemaAusente(erroOrg)) {
    throw new Error(`Falha ao ler o início do controle de envio: ${mensagemErro(erroOrg)}`)
  }
  const geral: RegrasRepasse["geral"] = {}
  const porEmpresa: RegrasRepasse["porEmpresa"] = new Map()
  for (const l of (data ?? []) as LinhaRegra[]) {
    const tipo = l.tipo as TipoContribuicao
    if (!l.empresa_id) geral[tipo] = paraRegra(l)
    else porEmpresa.set(l.empresa_id, { ...(porEmpresa.get(l.empresa_id) ?? {}), [tipo]: paraRegra(l) })
  }
  const desde = (org as { filiacao_repasse_desde?: number | null } | null)?.filiacao_repasse_desde ?? null
  const remessaAutomatica = (org as { filiacao_remessa_automatica?: boolean | null } | null)?.filiacao_remessa_automatica !== false
  return { disponivel: true, desde, remessaAutomatica, geral, porEmpresa }
}

/** Grava (ou apaga, com `regra` null) a regra geral ou a exceção de uma empresa. */
export async function salvarRegraRepasse(
  empresaId: string | null,
  tipo: TipoContribuicao,
  regra: RegraRepasse | null,
  usuarioNome: string | null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  if (empresaId) {
    const { data: dono } = await admin.from("empresa").select("id").eq("id", empresaId).maybeSingle()
    if (!dono) return { erro: "Empresa não encontrada." }
  }
  let q = admin.from("filiacao_repasse_regras").select("id").eq("emp_proprietaria_id", emp).eq("tipo", tipo)
  q = empresaId ? q.eq("empresa_id", empresaId) : q.is("empresa_id", null)
  const { data: atual, error: erroLer } = await q.maybeSingle()
  if (erroLer) return { erro: esquemaAusente(erroLer) ? AVISO_SQL_REPASSE : mensagemErro(erroLer) }
  if (!regra) {
    if (atual) {
      const { error } = await admin.from("filiacao_repasse_regras").delete().eq("id", atual.id)
      if (error) return { erro: `Não foi possível remover a regra: ${mensagemErro(error)}` }
    }
    return {}
  }
  const linha = {
    controla: regra.controla,
    meses: regra.meses,
    dia_envio: regra.diaEnvio,
    dia_deposito: regra.diaDeposito,
    observacao: regra.observacao ?? null,
    atualizado_em: new Date().toISOString(),
    atualizado_por: usuarioNome,
  }
  const { error } = atual
    ? await admin.from("filiacao_repasse_regras").update(linha).eq("id", atual.id)
    : await admin
        .from("filiacao_repasse_regras")
        .insert({ ...linha, empresa_id: empresaId, tipo, emp_proprietaria_id: emp })
  if (error) return { erro: `Não foi possível salvar a regra: ${mensagemErro(error)}` }
  return {}
}

export async function salvarInicioControle(desde: number | null): Promise<{ erro?: string }> {
  if (desde !== null && !competenciaValida(desde)) return { erro: "Competência inválida." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin
    .from("empresa")
    .update({ filiacao_repasse_desde: desde, updated_at: new Date().toISOString() })
    .eq("id", emp)
  if (error) return { erro: esquemaAusente(error) ? AVISO_SQL_REPASSE : mensagemErro(error) }
  return {}
}

// ── Unidades: quem manda a relação ──────────────────────────────────────────

export type UnidadeRepasse = {
  /** A empresa que manda a relação (no grupo centralizado, a pagadora). */
  id: string
  nome: string
  /** As fontes cujos lançamentos contam para esta unidade. */
  fontes: string[]
  grupo: { id: string; nome: string } | null
  filiadosAtivos: number
}

const nomeFonte = (f: FontePagadora) => f.nome_fantasia ?? f.nome_razao ?? "(sem nome)"

/**
 * As empresas que mandam relação: fontes pagadoras ativas; as de um grupo com
 * contribuição centralizada viram uma unidade só, na empresa pagadora.
 */
async function unidadesDeRepasse(): Promise<{ unidades: UnidadeRepasse[]; unidadeDaFonte: Map<string, string> }> {
  const [fontes, { grupos }] = await Promise.all([listarFontesPagadoras(), listarGrupos()])
  const porId = new Map(fontes.map((f) => [f.id, f]))
  const unidadeDaFonte = new Map<string, string>()
  const unidades: UnidadeRepasse[] = []
  for (const g of grupos) {
    if (!g.contribuicaoCentralizada) continue
    const ids = g.membros.flatMap((m) => (m.empresaId ? [m.empresaId] : []))
    if (ids.length === 0) continue
    const pagadora = g.empresaPagadoraId && ids.includes(g.empresaPagadoraId) ? g.empresaPagadoraId : ids[0]
    if (unidadeDaFonte.has(pagadora)) continue
    for (const id of ids) unidadeDaFonte.set(id, pagadora)
    const f = porId.get(pagadora)
    unidades.push({
      id: pagadora,
      nome: f ? nomeFonte(f) : g.nome,
      fontes: ids,
      grupo: { id: g.id, nome: g.nome },
      filiadosAtivos: ids.reduce((s, id) => s + (porId.get(id)?.filiadosAtivos ?? 0), 0),
    })
  }
  for (const f of fontes) {
    if (unidadeDaFonte.has(f.id)) continue
    unidadeDaFonte.set(f.id, f.id)
    unidades.push({ id: f.id, nome: nomeFonte(f), fontes: [f.id], grupo: null, filiadosAtivos: f.filiadosAtivos })
  }
  const inativas = new Set(fontes.filter((f) => f.inativa === true).map((f) => f.id))
  return { unidades: unidades.filter((u) => !inativas.has(u.id) || u.fontes.some((id) => !inativas.has(id))), unidadeDaFonte }
}

// ── Quadro ──────────────────────────────────────────────────────────────────

export type CelulaRepasse = {
  competencia: number
  situacao: SituacaoEnvio
  lancamentos: number
  valor: number
  deposito: number | null
  prazoEnvio: string
  prazoDeposito: string
  /** Remessa da competência × tipo, se já criada (para abrir a fonte em Receitas). */
  remessaId: string | null
  ultimoEvento: { evento: string; data: string } | null
  /** Cobranças automáticas já mandadas nesta competência. */
  automaticas: number
  /** Dia da última cobrança ou contato (de qualquer origem). */
  ultimaCobranca: string | null
  /** A relação lançada veio bem menor que as anteriores (lib/repasse.ts quedaNaRelacao). */
  alerta: string | null
  /** O envio mais recente do RH pelo link (não arquivado), se houver. */
  envioRh: { id: string; enviadoEm: string; enviadoPor: string; semDesconto: boolean; nomeArquivo: string | null } | null
}

export type LinhaQuadro = UnidadeRepasse & {
  regra: RegraEfetiva
  celulas: CelulaRepasse[]
  /** Período "sem valores a repassar" em aberto, se houver. */
  semValores: PeriodoSemValores | null
}

export type QuadroRepasse = {
  disponivel: boolean
  tipo: TipoContribuicao
  competencias: number[]
  desde: number | null
  hoje: string
  linhas: LinhaQuadro[]
  /** Remessas da janela (competência → id) para "criar remessa" quando faltar. */
  remessas: Map<number, string>
}

type ResumoRpc = { ordem: number; tipo: string; remessa_id: string; fonte_id: string; lancamentos: number; valor: number | string }

type EnvioBruto = {
  id: string
  empresa_id: string
  competencia: number
  sem_desconto: boolean
  nome_arquivo: string | null
  enviado_por: string
  enviado_em: string
}

type EventoBruto = {
  id: string
  empresa_id: string
  competencia: number
  tipo: string
  evento: string
  meio: string | null
  data: string
  observacao: string | null
  usuario_nome: string | null
  created_at: string
}

/** A competência mais recente que já deveria estar no quadro: o mês anterior. */
export function competenciaCorrente(hoje = hojeSP()): number {
  return somarMeses(competenciaDoDia(hoje), -1)
}

export async function quadroRepasse(opcoes: {
  tipo: TipoContribuicao
  ate?: number
  meses?: number
  empresaId?: string
}): Promise<QuadroRepasse> {
  const hoje = hojeSP()
  const ate = opcoes.ate ?? competenciaCorrente(hoje)
  const competencias = janelaCompetencias(ate, opcoes.meses ?? 12)
  const de = competencias[0]
  const regras = await regrasRepasse()
  const base: QuadroRepasse = {
    disponivel: regras.disponivel,
    tipo: opcoes.tipo,
    competencias,
    desde: regras.desde,
    hoje,
    linhas: [],
    remessas: new Map(),
  }
  if (!regras.disponivel) return base

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ unidades, unidadeDaFonte }, resumo, remessasTodas, eventos, periodos, envios] = await Promise.all([
    unidadesDeRepasse(),
    lerEmLotes<ResumoRpc>((a, b) =>
      admin
        .rpc("filiacao_repasse_resumo", { p_emp: emp, p_de: de, p_ate: ate })
        .order("ordem")
        .order("remessa_id")
        .order("fonte_id")
        .range(a, b)
    ),
    listarRemessas(),
    lerEmLotes<EventoBruto>((a, b) =>
      admin
        .from("filiacao_repasse_eventos")
        .select("id, empresa_id, competencia, tipo, evento, meio, data, observacao, usuario_nome, created_at")
        .eq("emp_proprietaria_id", emp)
        .eq("tipo", opcoes.tipo)
        .gte("competencia", de)
        .lte("competencia", ate)
        .order("created_at")
        .order("id")
        .range(a, b)
    ),
    periodosSemValores(opcoes.empresaId),
    lerEmLotes<EnvioBruto>((a, b) =>
      admin
        .from("filiacao_repasse_envios")
        .select("id, empresa_id, competencia, sem_desconto, nome_arquivo, enviado_por, enviado_em")
        .eq("emp_proprietaria_id", emp)
        .eq("tipo", opcoes.tipo)
        .is("arquivado_em", null)
        .gte("competencia", de)
        .lte("competencia", ate)
        .order("enviado_em")
        .order("id")
        .range(a, b)
    ).catch((e: { code?: string }) => {
      if (esquemaAusente(e)) return [] as EnvioBruto[]
      throw e
    }),
  ])
  const enviosPor = new Map<string, EnvioBruto>()
  for (const e of envios) enviosPor.set(`${e.empresa_id}|${e.competencia}`, e)

  const remessasDaJanela = remessasTodas.filter(
    (r) => (r.tipo ?? "Associativa") === opcoes.tipo && r.ordem !== null && r.ordem >= de && r.ordem <= ate
  )
  for (const r of remessasDaJanela) if (!base.remessas.has(r.ordem!)) base.remessas.set(r.ordem!, r.id)

  // Depósitos das remessas da janela, somados por remessa × fonte.
  const depositos = new Map<string, number>()
  if (remessasDaJanela.length) {
    const linhas = await lerEmLotesPorIds<{ id: string; remessa_id: string; fonte_pg_id: string | null; valor: number | null }>(
      remessasDaJanela.map((r) => r.id),
      (fatia, a, b) =>
        admin
          .from("filiacao_recebe_comprovacao")
          .select("id, remessa_id, fonte_pg_id, valor")
          .eq("emp_proprietaria_id", emp)
          .in("remessa_id", fatia)
          .order("remessa_id")
          .order("id")
          .range(a, b)
    )
    const ordemDaRemessa = new Map(remessasDaJanela.map((r) => [r.id, r.ordem!]))
    for (const c of linhas) {
      const unidade = c.fonte_pg_id ? unidadeDaFonte.get(c.fonte_pg_id) : undefined
      const ordem = ordemDaRemessa.get(c.remessa_id)
      if (!unidade || !ordem) continue
      const chave = `${unidade}|${ordem}`
      depositos.set(chave, (depositos.get(chave) ?? 0) + Number(c.valor ?? 0))
    }
  }

  const lancados = new Map<string, { lancamentos: number; valor: number }>()
  for (const r of resumo) {
    if ((r.tipo ?? "Associativa") !== opcoes.tipo) continue
    const unidade = unidadeDaFonte.get(r.fonte_id) ?? r.fonte_id
    const chave = `${unidade}|${r.ordem}`
    const atual = lancados.get(chave) ?? { lancamentos: 0, valor: 0 }
    atual.lancamentos += r.lancamentos
    atual.valor += Number(r.valor)
    lancados.set(chave, atual)
  }

  const eventosPor = new Map<string, EventoBruto[]>()
  for (const e of eventos) {
    const chave = `${e.empresa_id}|${e.competencia}`
    eventosPor.set(chave, [...(eventosPor.get(chave) ?? []), e])
  }

  const desde = regras.desde
  const linhas: LinhaQuadro[] = []
  for (const u of unidades) {
    if (opcoes.empresaId && u.id !== opcoes.empresaId) continue
    const regra = regraEfetiva(opcoes.tipo, regras.geral[opcoes.tipo], regras.porEmpresa.get(u.id)?.[opcoes.tipo])
    const temLancamento = competencias.some((c) => lancados.has(`${u.id}|${c}`) || depositos.has(`${u.id}|${c}`))
    // Sem filiados ativos e sem nada lançado na janela: não há o que cobrar.
    if (!opcoes.empresaId && !temLancamento && (u.filiadosAtivos === 0 || !regra.controla)) continue
    const celulas = competencias.map((c): CelulaRepasse => {
      const l = lancados.get(`${u.id}|${c}`)
      const evs = eventosPor.get(`${u.id}|${c}`) ?? []
      const prazoEnvio = prazoDaCompetencia(c, regra.diaEnvio)
      const prazoDeposito = prazoDaCompetencia(c, regra.diaDeposito)
      const ultimo = evs.at(-1)
      const cobrancas = evs.filter((e) => e.evento === "cobranca" || e.evento === "contato")
      const envio = enviosPor.get(`${u.id}|${c}`)
      return {
        competencia: c,
        situacao: situacaoEnvio({
          aplica: competenciaAplica(regra, c),
          antesDoControle: desde === null || c < desde,
          lancamentos: l?.lancamentos ?? 0,
          valor: l?.valor ?? 0,
          deposito: depositos.has(`${u.id}|${c}`) ? depositos.get(`${u.id}|${c}`)! : null,
          recebidaFora: evs.some((e) => e.evento === "relacao_recebida") || (!!envio && !envio.sem_desconto),
          semDesconto: evs.some((e) => e.evento === "sem_desconto") || !!envio?.sem_desconto,
          semRepasse: dentroDoPeriodo(c, periodos.get(u.id) ?? []),
          hoje,
          prazoEnvio,
          prazoDeposito,
        }),
        lancamentos: l?.lancamentos ?? 0,
        valor: l?.valor ?? 0,
        deposito: depositos.get(`${u.id}|${c}`) ?? null,
        prazoEnvio,
        prazoDeposito,
        remessaId: base.remessas.get(c) ?? null,
        ultimoEvento: ultimo ? { evento: ultimo.evento, data: ultimo.data } : null,
        automaticas: cobrancas.filter((e) => e.observacao?.startsWith(PREFIXO_COBRANCA_AUTOMATICA)).length,
        ultimaCobranca: cobrancas.reduce<string | null>((m, e) => (m === null || e.data > m ? e.data : m), null),
        alerta: null,
        envioRh: envio
          ? { id: envio.id, enviadoEm: envio.enviado_em, enviadoPor: envio.enviado_por, semDesconto: envio.sem_desconto, nomeArquivo: envio.nome_arquivo }
          : null,
      }
    })
    for (let i = 0; i < celulas.length; i++) {
      if (celulas[i].lancamentos > 0) celulas[i].alerta = quedaNaRelacao(celulas[i], celulas.slice(0, i))
    }
    linhas.push({ ...u, regra, celulas, semValores: (periodos.get(u.id) ?? []).find((p) => p.ate === null) ?? null })
  }
  linhas.sort((a, b) => b.filiadosAtivos - a.filiadosAtivos || a.nome.localeCompare(b.nome, "pt-BR"))
  return { ...base, linhas }
}

/** Tipos que a entidade controla (para as abas do quadro). */
export function tiposControlados(regras: RegrasRepasse): TipoContribuicao[] {
  return TIPOS_CONTRIBUICAO.filter((t) => {
    if (regraEfetiva(t, regras.geral[t]).controla) return true
    return [...regras.porEmpresa.values()].some((r) => r[t]?.controla === true)
  })
}

// ── Trilha ──────────────────────────────────────────────────────────────────

export type EventoRepasse = {
  id: string
  competencia: number
  tipo: TipoContribuicao
  evento: string
  meio: string | null
  data: string
  observacao: string | null
  usuarioNome: string | null
  criadoEm: string
}

export async function eventosDaEmpresa(empresaId: string, limite = 200): Promise<EventoRepasse[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacao_repasse_eventos")
    .select("id, empresa_id, competencia, tipo, evento, meio, data, observacao, usuario_nome, created_at")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("empresa_id", empresaId)
    .order("created_at", { ascending: false })
    .limit(limite)
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao ler a trilha: ${mensagemErro(error)}`)
  }
  return ((data ?? []) as EventoBruto[]).map((e) => ({
    id: e.id,
    competencia: e.competencia,
    tipo: e.tipo as TipoContribuicao,
    evento: e.evento,
    meio: e.meio,
    data: e.data,
    observacao: e.observacao,
    usuarioNome: e.usuario_nome,
    criadoEm: e.created_at,
  }))
}

export async function registrarEventoRepasse(dados: {
  empresaId: string
  competencia: number
  tipo: TipoContribuicao
  evento: "relacao_recebida" | "sem_desconto" | "cobranca" | "contato" | "lembrete"
  meio: string | null
  data: string
  observacao: string | null
  usuarioId: string | null
  usuarioNome: string | null
}): Promise<{ erro?: string }> {
  if (!competenciaValida(dados.competencia)) return { erro: "Competência inválida." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: dono } = await admin.from("empresa").select("id").eq("id", dados.empresaId).maybeSingle()
  if (!dono) return { erro: "Empresa não encontrada." }
  const { error } = await admin.from("filiacao_repasse_eventos").insert({
    emp_proprietaria_id: emp,
    empresa_id: dados.empresaId,
    competencia: dados.competencia,
    tipo: dados.tipo,
    evento: dados.evento,
    meio: dados.meio,
    data: dados.data,
    observacao: dados.observacao,
    usuario_id: dados.usuarioId,
    usuario_nome: dados.usuarioNome,
  })
  if (error) return { erro: esquemaAusente(error) ? AVISO_SQL_REPASSE : `Não foi possível registrar: ${mensagemErro(error)}` }
  return {}
}

/** Desfaz um registro (ex.: "relação recebida" marcada por engano). */
export async function excluirEventoRepasse(id: string, empresaId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("filiacao_repasse_eventos")
    .delete()
    .eq("id", id)
    .eq("empresa_id", empresaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível desfazer: ${mensagemErro(error)}` }
  return {}
}

// ── Contatos da folha ───────────────────────────────────────────────────────

export type ContatoFolha = {
  id: string
  nome: string
  cargo: string | null
  telefone: string | null
  email: string | null
  observacao: string | null
}

export async function contatosDaFolha(empresaId: string): Promise<ContatoFolha[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa_contatos")
    .select("id, nome, cargo, telefone, email, observacao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("empresa_id", empresaId)
    .eq("contato_folha", true)
    .order("nome")
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao ler os contatos da folha: ${mensagemErro(error)}`)
  }
  return (data ?? []) as ContatoFolha[]
}

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function salvarContatoFolha(
  empresaId: string,
  dados: Omit<ContatoFolha, "id">,
  contatoId?: string
): Promise<{ erro?: string }> {
  if (!dados.nome.trim()) return { erro: "Informe o nome do contato." }
  if (!dados.telefone?.trim() && !dados.email?.trim()) return { erro: "Informe o telefone ou o e-mail." }
  if (dados.email && !EMAIL_VALIDO.test(dados.email.trim())) return { erro: "E-mail inválido." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: dono } = await admin.from("empresa").select("id").eq("id", empresaId).maybeSingle()
  if (!dono) return { erro: "Empresa não encontrada." }
  const linha = {
    nome: dados.nome.trim(),
    cargo: dados.cargo?.trim() || null,
    telefone: dados.telefone?.trim() || null,
    email: dados.email?.trim().toLowerCase() || null,
    observacao: dados.observacao?.trim() || null,
    contato_folha: true,
    updated_at: new Date().toISOString(),
  }
  const { error } = contatoId
    ? await admin.from("empresa_contatos").update(linha).eq("id", contatoId).eq("empresa_id", empresaId)
    : await admin.from("empresa_contatos").insert({ ...linha, empresa_id: empresaId, emp_proprietaria_id: emp })
  if (error) return { erro: `Não foi possível salvar o contato: ${mensagemErro(error)}` }
  return {}
}

/** Tira a marca de contato da folha (o contato continua, se servir a outra coisa). */
export async function removerContatoFolha(empresaId: string, contatoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa_contatos")
    .select("principal, recebe_ordem_compra")
    .eq("id", contatoId)
    .eq("empresa_id", empresaId)
    .maybeSingle()
  if (!data) return { erro: "Contato não encontrado." }
  const usadoEmOutroLugar = data.principal === true || data.recebe_ordem_compra === true
  const { error } = usadoEmOutroLugar
    ? await admin.from("empresa_contatos").update({ contato_folha: false }).eq("id", contatoId).eq("empresa_id", empresaId)
    : await admin.from("empresa_contatos").delete().eq("id", contatoId).eq("empresa_id", empresaId)
  if (error) return { erro: `Não foi possível remover: ${mensagemErro(error)}` }
  return {}
}

// ── Nome e situação de uma empresa ──────────────────────────────────────────

export async function unidadeRepasse(empresaId: string): Promise<UnidadeRepasse | null> {
  const { unidades, unidadeDaFonte } = await unidadesDeRepasse()
  const id = unidadeDaFonte.get(empresaId) ?? empresaId
  return unidades.find((u) => u.id === id) ?? null
}

export { unidadesDeRepasse }

// ── Avisos (pendências do painel) ───────────────────────────────────────────

/** Dias que um contato/cobrança registrado tira a empresa dos avisos. */
export const DIAS_SILENCIO_COBRANCA = 3

/** Empresa com competência em atraso e se a cobrança automática dela já se esgotou em alguma. */
export type EmpresaEmAtraso = { id: string; nome: string; esgotadas: { competencia: number; tipo: TipoContribuicao }[] }

type AvisosRepasse = { atrasadas: number; doRh: number; emAtraso: EmpresaEmAtraso[] }
// Leitura única + pausa após falha: os contadores do painel chamam isto a
// cada 60 s em cada aba, e cada cálculo lê o quadro de 12 meses (ver
// lib/leitura-protegida.ts, quedas do banco de 10–11/12/2026).
const avisosProtegidos = leituraProtegida<AvisosRepasse | null>({ nome: "repasse/avisos", validadeMs: 10 * 60_000 })

/**
 * Empresas com relação ou depósito atrasado nas 3 últimas competências da
 * Associativa (e dos tipos controlados), sem cobrança/contato registrado nos
 * últimos DIAS_SILENCIO_COBRANCA dias. Cache de 10 minutos por entidade: o
 * painel chama isto a cada carga. null = controle não ativado/indisponível.
 */
export async function empresasParaCobrar(): Promise<number | null> {
  return (await avisosRepasse())?.atrasadas ?? null
}

/** Relações mandadas pelo RH pelo link e ainda não lançadas em Receitas (12 meses). */
export async function relacoesDoRhALancar(): Promise<number | null> {
  return (await avisosRepasse())?.doRh ?? null
}

/** Empresas com algo em atraso nos 12 meses (para a cobrança automática que parou). */
export async function empresasEmAtraso(): Promise<EmpresaEmAtraso[]> {
  return (await avisosRepasse())?.emAtraso ?? []
}

async function avisosRepasse(): Promise<AvisosRepasse | null> {
  const emp = await tenantAtual()
  return avisosProtegidos.ler(emp, calcularAvisosRepasse)
}

async function calcularAvisosRepasse(): Promise<AvisosRepasse | null> {
  // O painel é a primeira tela do dia: a remessa do mês nasce aqui se faltar.
  await garantirRemessas().catch(() => 0)
  const regras = await regrasRepasse()
  if (!regras.disponivel) return null
  const limite = new Date(Date.now() - DIAS_SILENCIO_COBRANCA * 86_400_000).toISOString().slice(0, 10)
  const empresas = new Set<string>()
  const emAtraso = new Map<string, EmpresaEmAtraso>()
  let doRh = 0
  for (const tipo of tiposControlados(regras)) {
    const q = await quadroRepasse({ tipo, meses: 12 })
    for (const l of q.linhas) {
      doRh += l.celulas.filter((cel) => cel.envioRh && !cel.envioRh.semDesconto && cel.lancamentos === 0).length
      if (regras.desde === null) continue
      const cobrar = l.celulas.slice(-3).some(
        (cel) =>
          SITUACOES_COBRAR.includes(cel.situacao) &&
          !(cel.ultimoEvento && (cel.ultimoEvento.evento === "cobranca" || cel.ultimoEvento.evento === "contato") && cel.ultimoEvento.data >= limite)
      )
      if (cobrar) empresas.add(l.id)
      for (const cel of l.celulas) {
        if (cel.competencia < regras.desde || !SITUACOES_COBRAR.includes(cel.situacao)) continue
        const e = emAtraso.get(l.id) ?? { id: l.id, nome: l.nome, esgotadas: [] }
        if (cobrancaAutomaticaEsgotada({ ...cel, hoje: q.hoje })) e.esgotadas.push({ competencia: cel.competencia, tipo })
        emAtraso.set(l.id, e)
      }
    }
  }
  return { atrasadas: regras.desde === null ? 0 : empresas.size, doRh, emAtraso: [...emAtraso.values()] }
}

export function invalidarAvisosRepasse() {
  avisosProtegidos.invalidar()
}

// ── Sem valores a repassar ──────────────────────────────────────────────────

export type PeriodoSemValores = {
  id: string
  desde: number
  ate: number | null
  motivo: string
  registradoEm: string
  registradoPor: string | null
  encerradoEm: string | null
  encerradoPor: string | null
}

type LinhaPeriodo = {
  id: string
  empresa_id: string
  desde: number
  ate: number | null
  motivo: string
  registrado_em: string
  registrado_por: string | null
  encerrado_em: string | null
  encerrado_por: string | null
}

/** Períodos sem valores a repassar, por empresa (do mais recente ao mais antigo). */
export async function periodosSemValores(empresaId?: string): Promise<Map<string, PeriodoSemValores[]>> {
  const admin = await createAdminClient()
  let q = admin
    .from("filiacao_repasse_sem_valores")
    .select("id, empresa_id, desde, ate, motivo, registrado_em, registrado_por, encerrado_em, encerrado_por")
    .eq("emp_proprietaria_id", await tenantAtual())
  if (empresaId) q = q.eq("empresa_id", empresaId)
  const { data, error } = await q.order("desde", { ascending: false })
  const mapa = new Map<string, PeriodoSemValores[]>()
  if (error) {
    if (esquemaAusente(error)) return mapa
    throw new Error(`Falha ao ler os períodos sem valores: ${mensagemErro(error)}`)
  }
  for (const l of (data ?? []) as LinhaPeriodo[]) {
    const p: PeriodoSemValores = {
      id: l.id,
      desde: l.desde,
      ate: l.ate,
      motivo: l.motivo,
      registradoEm: l.registrado_em,
      registradoPor: l.registrado_por,
      encerradoEm: l.encerrado_em,
      encerradoPor: l.encerrado_por,
    }
    mapa.set(l.empresa_id, [...(mapa.get(l.empresa_id) ?? []), p])
  }
  return mapa
}

export async function registrarSemValores(dados: {
  empresaId: string
  desde: number
  motivo: string
  usuarioId: string | null
  usuarioNome: string | null
}): Promise<{ erro?: string }> {
  if (!competenciaValida(dados.desde)) return { erro: "Competência inválida." }
  if (!dados.motivo.trim()) return { erro: "Informe o motivo." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: dono } = await admin.from("empresa").select("id").eq("id", dados.empresaId).maybeSingle()
  if (!dono) return { erro: "Empresa não encontrada." }
  const periodos = (await periodosSemValores(dados.empresaId)).get(dados.empresaId) ?? []
  if (periodos.some((p) => p.ate === null)) return { erro: "Esta empresa já está registrada como sem valores a repassar." }
  if (periodos.some((p) => p.ate !== null && p.ate >= dados.desde)) {
    return { erro: "Já existe um período sem valores que cobre esta competência. Escolha uma competência posterior." }
  }
  const { error } = await admin.from("filiacao_repasse_sem_valores").insert({
    emp_proprietaria_id: emp,
    empresa_id: dados.empresaId,
    desde: dados.desde,
    motivo: dados.motivo.trim(),
    registrado_por_id: dados.usuarioId,
    registrado_por: dados.usuarioNome,
  })
  if (error) return { erro: esquemaAusente(error) ? AVISO_SQL_REPASSE : `Não foi possível registrar: ${mensagemErro(error)}` }
  return {}
}

/**
 * A empresa voltou a ter desconto a partir de `retomada`: o período em aberto
 * termina na competência anterior. Retomar na mesma competência em que o
 * período começou apaga o registro (foi engano).
 */
export async function encerrarSemValores(dados: {
  empresaId: string
  retomada: number
  usuarioNome: string | null
}): Promise<{ erro?: string }> {
  if (!competenciaValida(dados.retomada)) return { erro: "Competência inválida." }
  const admin = await createAdminClient()
  const aberto = ((await periodosSemValores(dados.empresaId)).get(dados.empresaId) ?? []).find((p) => p.ate === null)
  if (!aberto) return { erro: "Não há período sem valores em aberto para esta empresa." }
  if (dados.retomada < aberto.desde) return { erro: "A retomada não pode ser antes do início do período." }
  const { error } =
    dados.retomada === aberto.desde
      ? await admin.from("filiacao_repasse_sem_valores").delete().eq("id", aberto.id)
      : await admin
          .from("filiacao_repasse_sem_valores")
          .update({ ate: somarMeses(dados.retomada, -1), encerrado_em: new Date().toISOString(), encerrado_por: dados.usuarioNome })
          .eq("id", aberto.id)
  if (error) return { erro: `Não foi possível encerrar: ${mensagemErro(error)}` }
  return {}
}

// ── Remessa do mês criada sozinha ───────────────────────────────────────────

const NOMES_MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"]
/** Quantas competências para trás a criação automática olha (além do início do controle). */
const MESES_AUTOMATICOS = 3
const ultimaGarantia = new Map<string, number>()

/**
 * Cria as remessas que já deveriam existir: para cada tipo controlado, as
 * competências até a corrente (o mês anterior), desde o início do controle e
 * no máximo MESES_AUTOMATICOS para trás, em que a regra geral ou a de alguma
 * empresa prevê desconto. Roda ao abrir Receitas, o controle de envio ou o
 * painel, além da tarefa diária (/api/repasse/tick): nas telas, no máximo uma
 * vez a cada 10 minutos por entidade. O índice único (migração 20261115153331) impede
 * duplicar se duas telas rodarem ao mesmo tempo. Devolve quantas criou.
 */
export async function garantirRemessas(forcar = false): Promise<number> {
  const emp = await tenantAtual()
  const ultima = ultimaGarantia.get(emp)
  if (!forcar && ultima && Date.now() - ultima < 10 * 60_000) return 0
  ultimaGarantia.set(emp, Date.now())
  const regras = await regrasRepasse()
  if (!regras.disponivel || regras.desde === null || !regras.remessaAutomatica) return 0
  const corrente = competenciaCorrente()
  const inicio = Math.max(regras.desde, somarMeses(corrente, -(MESES_AUTOMATICOS - 1)))
  if (inicio > corrente) return 0
  const existentes = new Set((await listarRemessas()).map((r) => `${r.ordem}|${r.tipo ?? "Associativa"}`))
  const admin = await createAdminClient()
  let criadas = 0
  for (const tipo of tiposControlados(regras)) {
    for (let c = inicio; c <= corrente; c = somarMeses(c, 1)) {
      if (existentes.has(`${c}|${tipo}`)) continue
      const geral = regraEfetiva(tipo, regras.geral[tipo])
      const algumaAplica =
        competenciaAplica(geral, c) ||
        [...regras.porEmpresa.values()].some((r) => r[tipo] && competenciaAplica(regraEfetiva(tipo, regras.geral[tipo], r[tipo]), c))
      if (!algumaAplica) continue
      const { error } = await admin.from("filiacao_recebe_remessa").insert({
        emp_proprietaria_id: emp,
        ano: String(Math.floor(c / 100)),
        mes: NOMES_MESES[(c % 100) - 1],
        tipo,
        aberto: true,
        ordem: c,
        criada_automaticamente: true,
      })
      if (!error) criadas++
      else if (error.code !== "23505") console.error(`[repasse] remessa automática ${tipo} ${c}: ${error.message}`)
    }
  }
  if (criadas) invalidarAvisosRepasse()
  return criadas
}

export async function salvarRemessaAutomatica(ligada: boolean): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin
    .from("empresa")
    .update({ filiacao_remessa_automatica: ligada, updated_at: new Date().toISOString() })
    .eq("id", emp)
  if (error) return { erro: esquemaAusente(error) ? AVISO_SQL_REPASSE : mensagemErro(error) }
  ultimaGarantia.delete(emp)
  return {}
}
