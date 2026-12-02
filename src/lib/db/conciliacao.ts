import "server-only"

import { createHash } from "node:crypto"

import { esquemaAusente, hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { registrarEvento } from "@/lib/db/ordens-ciclo"
import { favorecidosDasOrdens } from "@/lib/db/ordens-favorecido"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { invalidarCacheRemessa, listarRemessas } from "@/lib/db/receitas"
import { invalidarCacheInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { lerExtratoCsv } from "@/lib/extrato-csv"
import { baixarCobranca, cobrancasCandidatas, type Cobranca } from "@/lib/db/cobrancas"
import { lerOfx, type ExtratoLido } from "@/lib/ofx"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * CONCILIAÇÃO BANCÁRIA POR ARQUIVO (onda 5, A1). O extrato (OFX/CSV) entra
 * em `banco_extratos` + `banco_lancamentos`; cada lançamento é casado com
 * uma ordem PAGA (débito: mesmo valor, pagamento até 3 dias de distância)
 * ou com um depósito de fonte (`filiacao_recebe_comprovacao`, crédito: mesmo
 * valor, até 5 dias). Um único candidato = casa sozinho; vários ou nenhum =
 * fica pendente para a tela decidir. Conciliar nunca altera a ordem nem a
 * comprovação: o vínculo mora no lançamento (e vira evento na ordem).
 * Tabelas em supabase/banco-conciliacao.sql; sem elas, `disponivel: false`.
 */

const TOLERANCIA_ORDEM_DIAS = 3
const TOLERANCIA_DEPOSITO_DIAS = 5
const MAX_LINHAS = 20_000

export type Lancamento = {
  id: string
  extratoId: string
  data: string
  valor: number
  descricao: string | null
  documento: string | null
  tipo: string | null
  situacao: "pendente" | "conciliado" | "ignorado"
  ordemId: string | null
  comprovacaoId: string | null
  cobrancaId: string | null
  automatico: boolean
  observacao: string | null
  conciliadoEm: string | null
}

export type Extrato = {
  id: string
  nomeArquivo: string | null
  origem: string
  contaRotulo: string | null
  banco: string | null
  agencia: string | null
  conta: string | null
  periodoDe: string | null
  periodoAte: string | null
  saldoFinal: number | null
  totalLancamentos: number
  novosLancamentos: number
  criadoEm: string
}

export type CandidataOrdem = { id: string; codigo: string | null; descricao: string | null; favorecido: string | null; valorPago: number; dataPagamento: string | null; forma: string | null }
export type CandidataComprovacao = { id: string; remessaRotulo: string; fonte: string; data: string | null; valor: number }

export type LancamentoComCandidatas = Lancamento & {
  ordens: CandidataOrdem[]
  comprovacoes: CandidataComprovacao[]
  /** Cobranças Pix da contribuição em aberto que casam (txid no histórico ou valor perto do vencimento). */
  cobrancas: { porTxid: boolean; lista: Cobranca[] }
  /** Nome do que já foi conciliado (ordem ou comprovação). */
  vinculo: string | null
}

export type ResumoConciliacao = {
  disponivel: boolean
  pendentes: number
  pendentesCreditos: number
  pendentesDebitos: number
  conciliados: number
  ignorados: number
  ultimoExtrato: Extrato | null
  /** Ordens pagas nos últimos 90 dias sem lançamento no extrato. */
  ordensSemExtrato: number
}

export function montarLancamento(l: Record<string, unknown>): Lancamento {
  return {
    id: String(l.id),
    extratoId: String(l.extrato_id),
    data: String(l.data).slice(0, 10),
    valor: Number(l.valor),
    descricao: texto(l.descricao),
    documento: texto(l.documento),
    tipo: texto(l.tipo),
    situacao: (l.situacao as Lancamento["situacao"]) ?? "pendente",
    ordemId: texto(l.ordem_id),
    comprovacaoId: texto(l.comprovacao_id),
    cobrancaId: texto(l.cobranca_id),
    automatico: l.automatico === true,
    observacao: texto(l.observacao),
    conciliadoEm: texto(l.conciliado_em),
  }
}

function montarExtrato(e: Record<string, unknown>): Extrato {
  return {
    id: String(e.id),
    nomeArquivo: texto(e.nome_arquivo),
    origem: String(e.origem),
    contaRotulo: texto(e.conta_rotulo),
    banco: texto(e.banco),
    agencia: texto(e.agencia),
    conta: texto(e.conta),
    periodoDe: texto(e.periodo_de)?.slice(0, 10) ?? null,
    periodoAte: texto(e.periodo_ate)?.slice(0, 10) ?? null,
    saldoFinal: e.saldo_final === null || e.saldo_final === undefined ? null : Number(e.saldo_final),
    totalLancamentos: Number(e.total_lancamentos ?? 0),
    novosLancamentos: Number(e.novos_lancamentos ?? 0),
    criadoEm: String(e.created_at),
  }
}

/** Divide uma lista grande de ids para `.in()` (a URL do PostgREST tem teto). */
function emFatias<T>(lista: T[], tam = 200): T[][] {
  const saida: T[][] = []
  for (let i = 0; i < lista.length; i += tam) saida.push(lista.slice(i, i + tam))
  return saida
}

/** Ids (da coluna `coluna`) já conciliados entre os informados — em fatias de 200. */
async function idsJaConciliados(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  emp: string,
  coluna: "ordem_id" | "comprovacao_id",
  ids: string[]
): Promise<Set<string>> {
  const set = new Set<string>()
  for (const fatia of emFatias(ids)) {
    const { data } = await admin.from("banco_lancamentos").select(coluna).eq("emp_proprietaria_id", emp).eq("situacao", "conciliado").in(coluna, fatia)
    for (const u of (data ?? []) as Record<string, unknown>[]) set.add(String(u[coluna]))
  }
  return set
}

function somarDias(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

function chaveDe(l: { data: string; valor: number; descricao: string | null; documento: string | null }, conta: string | null): string {
  if (l.documento) return `doc:${conta ?? ""}:${l.documento}`
  return "h:" + createHash("sha256").update(`${conta ?? ""}|${l.data}|${l.valor.toFixed(2)}|${(l.descricao ?? "").trim().toLowerCase()}`).digest("hex").slice(0, 32)
}

// ── Importação ───────────────────────────────────────────────────────────────

export async function importarExtrato(p: {
  arquivo: File
  contaRotulo: string | null
  usuarioId: string
}): Promise<{ extratoId?: string; novos?: number; repetidos?: number; conciliados?: number; erro?: string }> {
  if (p.arquivo.size === 0) return { erro: "Escolha o arquivo do extrato." }
  if (p.arquivo.size > 8 * 1024 * 1024) return { erro: "O extrato deve ter no máximo 8 MB." }
  const bytes = new Uint8Array(await p.arquivo.arrayBuffer())
  const nome = p.arquivo.name
  const ext = nome.toLowerCase().split(".").pop() ?? ""
  const comeco = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 600)).toUpperCase()
  let lido: ExtratoLido
  let origem: "ofx" | "csv"
  if (ext === "ofx" || comeco.includes("OFXHEADER") || comeco.includes("<OFX>")) {
    lido = lerOfx(bytes)
    origem = "ofx"
  } else if (ext === "csv" || ext === "txt") {
    lido = lerExtratoCsv(bytes)
    origem = "csv"
  } else {
    return { erro: "Formato não reconhecido. Exporte o extrato em OFX (preferido) ou CSV." }
  }
  if (lido.lancamentos.length === 0) return { erro: "Nenhum lançamento encontrado no arquivo. Confira se é um extrato e se tem data e valor por linha." }
  if (lido.lancamentos.length > MAX_LINHAS) return { erro: `O arquivo tem mais de ${MAX_LINHAS.toLocaleString("pt-BR")} lançamentos; divida por período.` }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const conta = lido.conta ?? p.contaRotulo
  const { data: extrato, error } = await admin
    .from("banco_extratos")
    .insert({
      emp_proprietaria_id: emp,
      nome_arquivo: nome.slice(0, 160),
      origem,
      conta_rotulo: p.contaRotulo,
      banco: lido.banco,
      agencia: lido.agencia,
      conta: lido.conta,
      periodo_de: lido.periodoDe,
      periodo_ate: lido.periodoAte,
      saldo_final: lido.saldoFinal,
      total_lancamentos: lido.lancamentos.length,
      importado_por: p.usuarioId,
    })
    .select("id")
    .single()
  if (error || !extrato) {
    // SQL: supabase/banco-conciliacao.sql.
    if (error && esquemaAusente(error)) return { erro: "A conciliação bancária ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    return { erro: `Não foi possível registrar o extrato: ${mensagemErro(error)}` }
  }
  const extratoId = String(extrato.id)

  // Linhas novas (a chave única barra as repetidas de um extrato já importado).
  const linhas = lido.lancamentos.map((l) => ({
    emp_proprietaria_id: emp,
    extrato_id: extratoId,
    data: l.data,
    valor: l.valor,
    descricao: l.descricao?.slice(0, 300) ?? null,
    documento: l.documento?.slice(0, 120) ?? null,
    tipo: l.tipo?.slice(0, 40) ?? null,
    chave: chaveDe(l, conta),
  }))
  const chaves = linhas.map((l) => l.chave)
  const existentes = new Set<string>()
  for (let i = 0; i < chaves.length; i += 500) {
    const { data } = await admin.from("banco_lancamentos").select("chave").eq("emp_proprietaria_id", emp).in("chave", chaves.slice(i, i + 500))
    for (const d of data ?? []) existentes.add(String(d.chave))
  }
  const novas = linhas.filter((l, i) => !existentes.has(l.chave) && chaves.indexOf(l.chave) === i)
  for (let i = 0; i < novas.length; i += 500) {
    const { error: e } = await admin.from("banco_lancamentos").insert(novas.slice(i, i + 500))
    if (e) return { erro: `Falha ao gravar os lançamentos: ${mensagemErro(e)}` }
  }
  await admin.from("banco_extratos").update({ novos_lancamentos: novas.length }).eq("id", extratoId)

  const conciliados = await casarAutomaticamente(extratoId, p.usuarioId)
  return { extratoId, novos: novas.length, repetidos: linhas.length - novas.length, conciliados }
}

// ── Candidatas ───────────────────────────────────────────────────────────────

export async function ordensCandidatas(lancs: Lancamento[]): Promise<Map<string, CandidataOrdem[]>> {
  const saida = new Map<string, CandidataOrdem[]>()
  const debitos = lancs.filter((l) => l.valor < 0)
  if (debitos.length === 0) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const datas = debitos.map((l) => l.data).sort()
  const de = somarDias(datas[0], -TOLERANCIA_ORDEM_DIAS)
  const ate = somarDias(datas[datas.length - 1], TOLERANCIA_ORDEM_DIAS)
  // PostgREST corta em 1.000 linhas (o .limit(5000) não passava disso): lê em lotes.
  type OrdemLida = {
    id: string
    codigo: string | null
    descricao: string | null
    valor_pago: number | null
    valor_inicial_cobranca: number | null
    data_pagamento: string | null
    forma_pagamento: string | null
    fornecedor_id: string | null
    beneficiario_fornecedor_id: string | null
    beneficiario_usuario_id: string | null
    beneficiario_nome_avulso: string | null
    beneficiario_doc_avulso: string | null
    custeio_id: string | null
  }
  const lista = await lerEmLotes<OrdemLida>((a, b) =>
    admin
      .from("ordens_pagamento")
      .select("id, codigo, descricao, valor_pago, valor_inicial_cobranca, data_pagamento, forma_pagamento, fornecedor_id, beneficiario_fornecedor_id, beneficiario_usuario_id, beneficiario_nome_avulso, beneficiario_doc_avulso, custeio_id")
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "Paga")
      .not("excluido", "is", true)
      .gte("data_pagamento", de)
      .lte("data_pagamento", ate)
      .order("id")
      .range(a, b)
  ).catch(() => [] as OrdemLida[])
  if (lista.length === 0) return saida
  // Ordens já conciliadas ficam fora.
  const jaUsadas = await idsJaConciliados(admin, emp, "ordem_id", lista.map((o) => String(o.id)))
  // Quem recebe: regra única (lib/favorecido.ts).
  const livres = lista.filter((o) => !jaUsadas.has(String(o.id)))
  const favorecidos = await favorecidosDasOrdens(livres)
  const candidatas: CandidataOrdem[] = livres
    .map((o) => ({
      id: String(o.id),
      codigo: texto(o.codigo),
      descricao: texto(o.descricao),
      favorecido: favorecidos.get(String(o.id))?.nome ?? null,
      valorPago: Number(o.valor_pago ?? o.valor_inicial_cobranca ?? 0),
      dataPagamento: texto(o.data_pagamento)?.slice(0, 10) ?? null,
      forma: texto(o.forma_pagamento),
    }))
  for (const l of debitos) {
    const alvo = Math.abs(l.valor)
    const minimo = somarDias(l.data, -TOLERANCIA_ORDEM_DIAS)
    const maximo = somarDias(l.data, TOLERANCIA_ORDEM_DIAS)
    const porCodigo = l.documento || l.descricao ? candidatas.filter((c) => c.codigo && ((l.documento ?? "").includes(c.codigo) || (l.descricao ?? "").includes(c.codigo))) : []
    const porValor = candidatas.filter((c) => Math.abs(c.valorPago - alvo) < 0.005 && c.dataPagamento && c.dataPagamento >= minimo && c.dataPagamento <= maximo)
    const lista2 = [...porCodigo, ...porValor.filter((c) => !porCodigo.includes(c))]
    if (lista2.length) saida.set(l.id, lista2.slice(0, 6))
  }
  return saida
}

async function comprovacoesCandidatas(lancs: Lancamento[]): Promise<Map<string, CandidataComprovacao[]>> {
  const saida = new Map<string, CandidataComprovacao[]>()
  const creditos = lancs.filter((l) => l.valor > 0)
  if (creditos.length === 0) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const datas = creditos.map((l) => l.data).sort()
  // PostgREST corta em 1.000 linhas: lê em lotes.
  type CompLida = { id: string; remessa_id: string | null; fonte_pg_id: string | null; data: string | null; valor: number | null }
  const lista = await lerEmLotes<CompLida>((a, b) =>
    admin
      .from("filiacao_recebe_comprovacao")
      .select("id, remessa_id, fonte_pg_id, data, valor")
      .eq("emp_proprietaria_id", emp)
      .gte("data", somarDias(datas[0], -TOLERANCIA_DEPOSITO_DIAS))
      .lte("data", somarDias(datas[datas.length - 1], TOLERANCIA_DEPOSITO_DIAS))
      .order("id")
      .range(a, b)
  ).catch(() => [] as CompLida[])
  if (lista.length === 0) return saida
  const jaUsadas = await idsJaConciliados(admin, emp, "comprovacao_id", lista.map((c) => String(c.id)))
  const [remessas, fontes] = await Promise.all([listarRemessas().catch(() => []), listarFontesPagadoras().catch(() => [])])
  const rotuloRemessa = new Map(remessas.map((r) => [r.id, `${r.tipo ?? "Remessa"} ${r.rotulo}`]))
  const nomeFonte = new Map(fontes.map((f) => [f.id, f.nome_fantasia ?? f.nome_razao ?? "(fonte)"]))
  const candidatas: CandidataComprovacao[] = lista
    .filter((c) => !jaUsadas.has(String(c.id)))
    .map((c) => ({
      id: String(c.id),
      remessaRotulo: rotuloRemessa.get(String(c.remessa_id)) ?? "Remessa",
      fonte: nomeFonte.get(String(c.fonte_pg_id)) ?? "(fonte)",
      data: texto(c.data)?.slice(0, 10) ?? null,
      valor: Number(c.valor ?? 0),
    }))
  for (const l of creditos) {
    const minimo = somarDias(l.data, -TOLERANCIA_DEPOSITO_DIAS)
    const maximo = somarDias(l.data, TOLERANCIA_DEPOSITO_DIAS)
    const lista2 = candidatas.filter((c) => Math.abs(c.valor - l.valor) < 0.005 && c.data && c.data >= minimo && c.data <= maximo)
    if (lista2.length) saida.set(l.id, lista2.slice(0, 6))
  }
  return saida
}

/** Casa sozinho o que tem exatamente um candidato. Devolve quantos casou. */
async function casarAutomaticamente(extratoId: string, usuarioId: string): Promise<number> {
  const admin = await createAdminClient()
  // PostgREST corta em 1.000 linhas e o extrato pode ter até MAX_LINHAS: lê em lotes.
  const data = await lerEmLotes<Record<string, unknown>>((a, b) =>
    admin.from("banco_lancamentos").select("*").eq("extrato_id", extratoId).eq("situacao", "pendente").order("id").range(a, b)
  ).catch(() => [] as Record<string, unknown>[])
  const lancs = data.map((l) => montarLancamento(l))
  if (lancs.length === 0) return 0
  const [ordens, comps, cobs] = await Promise.all([ordensCandidatas(lancs), comprovacoesCandidatas(lancs), cobrancasCandidatas(lancs.filter((l) => l.valor > 0)).catch(() => new Map())])
  // Uma ordem não pode casar com dois lançamentos no mesmo lote.
  const ordensUsadas = new Set<string>()
  const compsUsadas = new Set<string>()
  const cobsUsadas = new Set<string>()
  let n = 0
  for (const l of lancs) {
    const o = ordens.get(l.id)
    const c = comps.get(l.id)
    const cb = cobs.get(l.id)
    // Cobrança Pix identificada pelo txid: baixa na hora.
    if (cb && cb.porTxid && cb.cobrancas.length === 1 && !cobsUsadas.has(cb.cobrancas[0].id)) {
      cobsUsadas.add(cb.cobrancas[0].id)
      const r = await conciliarComCobranca(l.id, cb.cobrancas[0].id, usuarioId, true)
      if (!r.erro) n++
      continue
    }
    if (o && o.length === 1 && !ordensUsadas.has(o[0].id)) {
      ordensUsadas.add(o[0].id)
      const r = await conciliarComOrdem(l.id, o[0].id, usuarioId, true)
      if (!r.erro) n++
    } else if (c && c.length === 1 && !compsUsadas.has(c[0].id)) {
      compsUsadas.add(c[0].id)
      const r = await conciliarComComprovacao(l.id, c[0].id, usuarioId, true)
      if (!r.erro) n++
    }
  }
  return n
}

// ── Leitura ──────────────────────────────────────────────────────────────────

export async function resumoConciliacao(): Promise<ResumoConciliacao> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const vazio: ResumoConciliacao = { disponivel: false, pendentes: 0, pendentesCreditos: 0, pendentesDebitos: 0, conciliados: 0, ignorados: 0, ultimoExtrato: null, ordensSemExtrato: 0 }
  // PostgREST corta em 1.000 linhas: os pendentes (quantidade e somas) são
  // lidos em lotes. É também a leitura que detecta a tabela ausente — um
  // count com head:true não traz o código do erro (404 sem corpo vira sucesso).
  type Pend = { valor: number | string | null }
  let pendentes: Pend[]
  try {
    pendentes = await lerEmLotes<Pend>((a, b) =>
      admin.from("banco_lancamentos").select("id, valor").eq("emp_proprietaria_id", emp).eq("situacao", "pendente").order("id").range(a, b)
    )
  } catch (e) {
    return esquemaAusente(e as { code?: string }) ? vazio : { ...vazio, disponivel: true }
  }
  const contar = async (situacao: string) => {
    const { count } = await admin.from("banco_lancamentos").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("situacao", situacao)
    return count ?? 0
  }
  const [conciliados, ignorados, ultimo] = await Promise.all([
    contar("conciliado"),
    contar("ignorado"),
    admin.from("banco_extratos").select("*").eq("emp_proprietaria_id", emp).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ])
  // Ordens pagas nos últimos 90 dias que nenhum lançamento aponta.
  const pagas = await lerEmLotes<{ id: string }>((a, b) =>
    admin
      .from("ordens_pagamento")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "Paga")
      .not("excluido", "is", true)
      .gte("data_pagamento", somarDias(hojeSP(), -90))
      .order("id")
      .range(a, b)
  ).catch(() => [] as { id: string }[])
  let semExtrato = 0
  if (pagas.length) {
    const ids = pagas.map((p) => String(p.id))
    const set = await idsJaConciliados(admin, emp, "ordem_id", ids)
    semExtrato = ids.filter((id) => !set.has(id)).length
  }
  return {
    disponivel: true,
    pendentes: pendentes.length,
    pendentesCreditos: pendentes.filter((p) => Number(p.valor) > 0).reduce((s, p) => s + Number(p.valor), 0),
    pendentesDebitos: pendentes.filter((p) => Number(p.valor) < 0).reduce((s, p) => s + Math.abs(Number(p.valor)), 0),
    conciliados,
    ignorados,
    ultimoExtrato: ultimo.data ? montarExtrato(ultimo.data as Record<string, unknown>) : null,
    ordensSemExtrato: semExtrato,
  }
}

export async function listarExtratos(limite = 20): Promise<Extrato[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin.from("banco_extratos").select("*").eq("emp_proprietaria_id", await tenantAtual()).order("created_at", { ascending: false }).limit(limite)
  if (error) return []
  return (data ?? []).map((e) => montarExtrato(e as Record<string, unknown>))
}

export async function listarLancamentos(filtro: {
  situacao: Lancamento["situacao"]
  extratoId?: string
  limite?: number
  /** Só os lançamentos de um mês (AAAA-MM-DD, primeiro e último dia). */
  de?: string
  ate?: string
}): Promise<LancamentoComCandidatas[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin.from("banco_lancamentos").select("*").eq("emp_proprietaria_id", emp).eq("situacao", filtro.situacao)
  if (filtro.extratoId) q = q.eq("extrato_id", filtro.extratoId)
  if (filtro.de) q = q.gte("data", filtro.de)
  if (filtro.ate) q = q.lte("data", filtro.ate)
  const { data, error } = await q.order("data", { ascending: false }).order("created_at", { ascending: false }).limit(filtro.limite ?? 300)
  if (error) return []
  const lancs = (data ?? []).map((l) => montarLancamento(l as Record<string, unknown>))
  if (lancs.length === 0) return []

  if (filtro.situacao !== "pendente") {
    // Só o nome do vínculo.
    const ordemIds = lancs.map((l) => l.ordemId).filter((v): v is string => !!v)
    const compIds = lancs.map((l) => l.comprovacaoId).filter((v): v is string => !!v)
    const nomes = new Map<string, string>()
    if (ordemIds.length) {
      const { data: os } = await admin.from("ordens_pagamento").select("id, codigo, descricao").in("id", ordemIds)
      for (const o of os ?? []) nomes.set(String(o.id), `Ordem ${texto(o.codigo) ?? ""} — ${(texto(o.descricao) ?? "").slice(0, 80)}`)
    }
    if (compIds.length) {
      const { data: cs } = await admin.from("filiacao_recebe_comprovacao").select("id, remessa_id, fonte_pg_id").in("id", compIds)
      const [remessas, fontes] = await Promise.all([listarRemessas().catch(() => []), listarFontesPagadoras().catch(() => [])])
      const rr = new Map(remessas.map((r) => [r.id, `${r.tipo ?? "Remessa"} ${r.rotulo}`]))
      const ff = new Map(fontes.map((f) => [f.id, f.nome_fantasia ?? f.nome_razao ?? "(fonte)"]))
      for (const c of cs ?? []) nomes.set(String(c.id), `Depósito ${rr.get(String(c.remessa_id)) ?? ""} — ${ff.get(String(c.fonte_pg_id)) ?? ""}`)
    }
    const cobIds = lancs.map((l) => l.cobrancaId).filter((v): v is string => !!v)
    if (cobIds.length) {
      const { data: cs } = await admin.from("filiacao_cobrancas").select("id, competencia, filiacao:filiacao_id (nome_completo)").in("id", cobIds)
      for (const c of cs ?? []) {
        const f = (Array.isArray(c.filiacao) ? c.filiacao[0] : c.filiacao) as { nome_completo?: string | null } | null
        nomes.set(String(c.id), `Contribuição ${String(c.competencia).slice(5, 7)}/${String(c.competencia).slice(0, 4)} — ${f?.nome_completo ?? ""}`)
      }
    }
    return lancs.map((l) => ({ ...l, ordens: [], comprovacoes: [], cobrancas: { porTxid: false, lista: [] }, vinculo: (l.ordemId && nomes.get(l.ordemId)) || (l.comprovacaoId && nomes.get(l.comprovacaoId)) || (l.cobrancaId && nomes.get(l.cobrancaId)) || null }))
  }
  const [ordens, comps, cobs] = await Promise.all([ordensCandidatas(lancs), comprovacoesCandidatas(lancs), cobrancasCandidatas(lancs.filter((l) => l.valor > 0)).catch(() => new Map())])
  return lancs.map((l) => ({ ...l, ordens: ordens.get(l.id) ?? [], comprovacoes: comps.get(l.id) ?? [], cobrancas: { porTxid: cobs.get(l.id)?.porTxid ?? false, lista: cobs.get(l.id)?.cobrancas ?? [] }, vinculo: null }))
}

/** Remessas e fontes para criar uma comprovação de depósito a partir do extrato. */
export async function opcoesParaComprovacao(): Promise<{ remessas: { id: string; rotulo: string }[]; fontes: { id: string; nome: string }[] }> {
  const [remessas, fontes] = await Promise.all([listarRemessas().catch(() => []), listarFontesPagadoras().catch(() => [])])
  return {
    remessas: remessas.slice(0, 36).map((r) => ({ id: r.id, rotulo: `${r.tipo ?? "Remessa"} ${r.rotulo}` })),
    fontes: fontes.filter((f) => f.inativa !== true).map((f) => ({ id: f.id, nome: f.nome_fantasia ?? f.nome_razao ?? "(fonte)" })),
  }
}

// ── Escrita ──────────────────────────────────────────────────────────────────

async function lancamentoPendente(id: string): Promise<Lancamento | null> {
  const admin = await createAdminClient()
  const { data } = await admin.from("banco_lancamentos").select("*").eq("id", id).eq("emp_proprietaria_id", await tenantAtual()).maybeSingle()
  return data ? montarLancamento(data as Record<string, unknown>) : null
}

export async function conciliarComOrdem(lancamentoId: string, ordemId: string, usuarioId: string, automatico = false): Promise<{ erro?: string }> {
  const l = await lancamentoPendente(lancamentoId)
  if (!l) return { erro: "Lançamento não encontrado." }
  if (l.situacao !== "pendente") return { erro: "Este lançamento já foi tratado." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: ordem } = await admin.from("ordens_pagamento").select("id, situacao, valor_pago, valor_inicial_cobranca").eq("id", ordemId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!ordem) return { erro: "Ordem não encontrada." }
  if (ordem.situacao !== "Paga") return { erro: "Só uma ordem PAGA pode ser conciliada com o extrato." }
  const { data: usada } = await admin.from("banco_lancamentos").select("id").eq("ordem_id", ordemId).eq("situacao", "conciliado").limit(1)
  if (usada?.length) return { erro: "Esta ordem já está conciliada com outro lançamento." }
  const valorOrdem = Number(ordem.valor_pago ?? ordem.valor_inicial_cobranca ?? 0)
  const diferenca = Math.abs(Math.abs(l.valor) - valorOrdem)
  const { error } = await admin
    .from("banco_lancamentos")
    .update({
      situacao: "conciliado",
      ordem_id: ordemId,
      comprovacao_id: null,
      automatico,
      conciliado_em: new Date().toISOString(),
      conciliado_por: usuarioId,
      observacao: diferenca >= 0.005 ? `Valor do extrato difere da ordem em ${diferenca.toFixed(2)}.` : null,
    })
    .eq("id", lancamentoId)
    .eq("situacao", "pendente")
  if (error) return { erro: mensagemErro(error) }
  await registrarEvento(ordemId, "conciliada", automatico ? null : usuarioId, `Conciliada com o extrato bancário (${l.data}, ${l.valor.toFixed(2)}${automatico ? ", automático" : ""}).`, { lancamento_id: lancamentoId, automatico }).catch(() => undefined)
  return {}
}

export async function conciliarComComprovacao(lancamentoId: string, comprovacaoId: string, usuarioId: string, automatico = false): Promise<{ erro?: string }> {
  const l = await lancamentoPendente(lancamentoId)
  if (!l) return { erro: "Lançamento não encontrado." }
  if (l.situacao !== "pendente") return { erro: "Este lançamento já foi tratado." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: comp } = await admin.from("filiacao_recebe_comprovacao").select("id").eq("id", comprovacaoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!comp) return { erro: "Comprovação não encontrada." }
  const { data: usada } = await admin.from("banco_lancamentos").select("id").eq("comprovacao_id", comprovacaoId).eq("situacao", "conciliado").limit(1)
  if (usada?.length) return { erro: "Esta comprovação já está conciliada com outro lançamento." }
  const { error } = await admin
    .from("banco_lancamentos")
    .update({ situacao: "conciliado", comprovacao_id: comprovacaoId, ordem_id: null, automatico, conciliado_em: new Date().toISOString(), conciliado_por: usuarioId })
    .eq("id", lancamentoId)
    .eq("situacao", "pendente")
  return error ? { erro: mensagemErro(error) } : {}
}

/** Crédito do extrato que ainda não tem comprovação: cria o depósito da fonte e concilia. */
export async function criarComprovacaoEConciliar(lancamentoId: string, remessaId: string, fonteId: string, usuarioId: string): Promise<{ erro?: string }> {
  const l = await lancamentoPendente(lancamentoId)
  if (!l) return { erro: "Lançamento não encontrado." }
  if (l.situacao !== "pendente") return { erro: "Este lançamento já foi tratado." }
  if (l.valor <= 0) return { erro: "Só um crédito vira depósito de fonte pagadora." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // A fonte pode já ter depósito na remessa: este crédito vira OUTRO depósito
  // (quem paga em duas transferências), que lembra de qual crédito nasceu —
  // desfazer a conciliação o apaga (30/11/2026).
  const { data: remessa } = await admin.from("filiacao_recebe_remessa").select("id").eq("id", remessaId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!remessa) return { erro: "Remessa não encontrada." }
  const { data: criada, error } = await admin
    .from("filiacao_recebe_comprovacao")
    .insert({ emp_proprietaria_id: emp, remessa_id: remessaId, fonte_pg_id: fonteId, data: l.data, valor: l.valor, banco_lancamento_id: lancamentoId })
    .select("id")
    .single()
  if (error || !criada) return { erro: `Não foi possível criar a comprovação: ${mensagemErro(error)}` }
  const r = await conciliarComComprovacao(lancamentoId, String(criada.id), usuarioId)
  // Não conciliou: o depósito criado para isso não fica solto.
  if (r.erro) await admin.from("filiacao_recebe_comprovacao").delete().eq("id", String(criada.id)).eq("emp_proprietaria_id", emp)
  else invalidarCacheRemessa(remessaId)
  return r
}

/** Crédito do extrato que paga uma cobrança Pix da contribuição: dá baixa na cobrança (recebimento na remessa) e concilia. */
export async function conciliarComCobranca(lancamentoId: string, cobrancaId: string, usuarioId: string, automatico = false): Promise<{ erro?: string }> {
  const l = await lancamentoPendente(lancamentoId)
  if (!l) return { erro: "Lançamento não encontrado." }
  if (l.situacao !== "pendente") return { erro: "Este lançamento já foi tratado." }
  if (l.valor <= 0) return { erro: "Só um crédito paga uma cobrança." }
  const baixa = await baixarCobranca({ cobrancaId, dataPagamento: l.data, valorPago: l.valor, bancoLancamentoId: lancamentoId, usuarioId })
  if (baixa.erro) return { erro: baixa.erro }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("banco_lancamentos")
    .update({ situacao: "conciliado", cobranca_id: cobrancaId, ordem_id: null, comprovacao_id: null, automatico, conciliado_em: new Date().toISOString(), conciliado_por: usuarioId })
    .eq("id", lancamentoId)
    .eq("situacao", "pendente")
  return error ? { erro: mensagemErro(error) } : {}
}

export async function ignorarLancamento(lancamentoId: string, usuarioId: string, motivo: string | null): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("banco_lancamentos")
    .update({ situacao: "ignorado", observacao: motivo, conciliado_em: new Date().toISOString(), conciliado_por: usuarioId })
    .eq("id", lancamentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "pendente")
  return error ? { erro: mensagemErro(error) } : {}
}

/**
 * Desfaz a conciliação (ou o "ignorar") e, junto, o que ela criou: o depósito
 * da fonte que nasceu deste crédito e a baixa da cobrança Pix que ele pagou
 * (recebimento apagado, cobrança reaberta). Antes só o crédito voltava a
 * pendente, e o mesmo dinheiro podia ser conciliado — e contado — de novo
 * (30/11/2026). Depósito registrado à mão continua.
 */
export async function desfazerConciliacao(
  lancamentoId: string
): Promise<{ erro?: string; depositoApagado?: boolean; cobrancaReaberta?: boolean }> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("filiacao_desfazer_conciliacao_credito", {
    p_emp: await tenantAtual(),
    p_lancamento: lancamentoId,
  })
  if (error) return { erro: mensagemErro(error) }
  const r = (data ?? {}) as { erro?: string; deposito_apagado?: boolean; cobranca_reaberta?: boolean; remessa_id?: string | null }
  if (r.erro) return { erro: r.erro }
  if (r.remessa_id) invalidarCacheRemessa(r.remessa_id)
  if (r.cobranca_reaberta) invalidarCacheInadimplencia()
  // Era a devolução de uma compra cancelada: ela volta a ser esperada.
  await (await import("@/lib/db/compras-cancelamento")).reabrirDevolucaoDoLancamento(lancamentoId).catch(() => {})
  return { depositoApagado: Boolean(r.deposito_apagado), cobrancaReaberta: Boolean(r.cobranca_reaberta) }
}

export async function excluirExtrato(extratoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { count } = await admin.from("banco_lancamentos").select("id", { count: "exact", head: true }).eq("extrato_id", extratoId).eq("situacao", "conciliado").eq("automatico", false)
  if ((count ?? 0) > 0) return { erro: "Este extrato tem lançamentos conciliados à mão — desfaça-os antes de excluir." }
  const { error } = await admin.from("banco_extratos").delete().eq("id", extratoId).eq("emp_proprietaria_id", emp)
  return error ? { erro: mensagemErro(error) } : {}
}
