import "server-only"
import { tenantAtual } from "@/lib/tenant"

import {
  registrosSeletivos,
  lerLotes,
  listarFontesPagadoras,
  nomesDeEmpresas,
} from "@/lib/db/fontes"
import { chaveMatricula, chaveNome, nomesCompativeis } from "@/lib/casamento"
import { limparCpf } from "@/lib/cpf"
import { type FormaRecebimento, formaRecebimento } from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Receitas — remessas de recebimento de contribuições.
 *
 * Modelo (medido em 2026-07-15):
 *  - `filiacao_recebe_remessa` (74): mês/ano/tipo (Associativa 56,
 *    Assistencial 13, Sindical 5); `ordem` = AAAAMM numérico; `mes` é o
 *    NOME do mês em português.
 *  - `filiacao_recebe` (609k): o RELATÓRIO — um lançamento por trabalhador
 *    descontado, com `remessa_id`, `fonte_pg_id`, `filiado_id` e `valor`.
 *  - `filiacao_recebe_comprovacao` (358): o DEPÓSITO — data, valor e
 *    comprovante por fonte/remessa. Veio 100% vazia do Bubble; o registro
 *    passa a ser feito por aqui.
 *
 * As linhas de UMA remessa são carregadas em lotes (índice de cobertura por
 * remessa) e agregadas em memória, com cache de 10 minutos. Os totais de
 * várias remessas são somados no banco (totaisDasRemessas).
 */

export type RemessaLinha = {
  id: string
  ano: string | null
  mes: string | null
  tipo: string | null
  aberto: boolean | null
  ordem: number | null
  /** "5/2026" derivado de `ordem`. */
  rotulo: string
}

export type FonteDaRemessa = {
  id: string
  nome: string
  pagantes: number
  total: number
  media: number
  maior: number
  menor: number
  recebimento: Recebimento | null
}

export type Recebimento = {
  id: string
  /** Data do depósito mais recente da fonte. */
  data: string | null
  /** Soma dos depósitos da fonte na remessa (pode haver mais de um). */
  valor: number | null
  comprovante: string | null
  /** Quantos depósitos somam o valor. */
  qtd?: number
}

/** Um depósito (comprovação) da fonte na remessa. */
export type Deposito = {
  id: string
  data: string | null
  valor: number | null
  comprovante: string | null
  /** Criado na conciliação a partir de um crédito do extrato. */
  doExtrato: boolean
  /** Conciliado com um crédito do extrato: não se edita nem exclui aqui. */
  conciliado: boolean
}

export type DetalheRemessa = {
  remessa: RemessaLinha
  /** Estatísticas gerais dos valores informados. */
  totais: {
    valorInformado: number
    pagantes: number
    media: number
    maior: number
    menor: number
  }
  fontes: FonteDaRemessa[]
  /** Fontes pagadoras ativas que NÃO informaram pagamentos nesta remessa. */
  fontesSemInformacao: { id: string; nome: string }[]
  /**
   * Mensagem quando os lançamentos não puderam ser carregados (statement
   * timeout — o banco ainda não tem o índice de remessa_id; ver
   * supabase/indices-filiacao.sql).
   */
  erroCarga: string | null
}

export type LancamentoRelatorio = {
  id: string
  filiadoId: string | null
  nome: string | null
  condicao: string | null
  matriculaSindical: string | null
  matriculaFonte: string | null
  cpf: string | null
  valor: number | null
  /** Provável cadastro duplicado da mesma pessoa na outra lista (ver duplicadosProvaveis). */
  parecido?: CadastroParecido
}

export type CadastroParecido = { id: string; nome: string | null }

export type RelatorioFonte = {
  /** Todos os lançamentos com filiado identificado. */
  lancamentos: LancamentoRelatorio[]
  /** Pagaram mas não foram encontrados no cadastro (filiado_id null). */
  naoEncontrados: LancamentoRelatorio[]
  /** Pagaram mas o registro não está com condição "Ativo". */
  pagantesNaoAtivos: LancamentoRelatorio[]
  /** Ativos com vínculo em aberto na fonte que NÃO aparecem na relação. */
  ativosNaoPagantes: {
    id: string
    nome: string | null
    matriculaSindical: string | null
    matriculaFonte: string | null
    parecido?: CadastroParecido
  }[]
  /** Os nomes dos não encontrados não puderam ser lidos (aparecem em branco). */
  nomesIndisponiveis?: boolean
}

function rotuloRemessa(ordem: number | null, ano: string | null): string {
  if (ordem) return `${ordem % 100}/${Math.floor(ordem / 100)}`
  return ano ?? "—"
}

export async function listarRemessas(): Promise<RemessaLinha[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacao_recebe_remessa")
    .select("id, ano, mes, tipo, aberto, ordem")
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("ordem", { ascending: false, nullsFirst: false })
  if (error) throw new Error(`Falha ao listar remessas: ${mensagemErro(error)}`)
  return (data ?? []).map((r) => ({
    ...r,
    rotulo: rotuloRemessa(r.ordem, r.ano),
  }))
}

type LancamentoBruto = {
  id: string
  filiado_id: string | null
  fonte_pg_id: string | null
  valor: number | null
  cpf: string | null
  fonte_pg_matricula: string | null
}

/** Lançamentos da remessa (sem índice — lotes de 1000 com cache). */
const cacheLancamentos = new Map<
  string,
  { expira: number; linhas: LancamentoBruto[] }
>()

async function lancamentosDaRemessa(
  remessaId: string
): Promise<LancamentoBruto[]> {
  const cacheado = cacheLancamentos.get(remessaId)
  if (cacheado && cacheado.expira > Date.now()) return cacheado.linhas

  const admin = await createAdminClient()
  const linhas: LancamentoBruto[] = []
  const LOTE = 1000
  for (let de = 0; ; de += LOTE) {
    // .order é OBRIGATÓRIO: sem ele o PostgREST não garante ordem estável
    // entre páginas (linhas repetiam e sumiam entre lotes). Ordenar por
    // remessa_id PRIMEIRO alinha com o índice — order só por id faz o
    // planner varrer a PK inteira e estourar o timeout.
    //
    // Com cache frio o primeiro lote pode estourar o statement timeout
    // (leituras aleatórias no heap de 609k linhas); cada tentativa aquece
    // o cache do Postgres, então repetir resolve. O índice cobrindo de
    // supabase/indices-filiacao.sql elimina isso de vez.
    let data: LancamentoBruto[] | null = null
    for (let tentativa = 1; ; tentativa++) {
      const resposta = await admin
        .from("filiacao_recebe")
        .select("id, filiado_id, fonte_pg_id, valor, cpf, fonte_pg_matricula")
        .eq("remessa_id", remessaId)
        .eq("emp_proprietaria_id", await tenantAtual())
        .order("remessa_id", { ascending: true })
        .order("id", { ascending: true })
        .range(de, de + LOTE - 1)
      if (!resposta.error) {
        data = resposta.data
        break
      }
      if (tentativa >= 3 || !resposta.error.message.includes("timeout")) {
        throw new Error(`Falha ao carregar a remessa: ${mensagemErro(resposta.error)}`)
      }
    }
    linhas.push(...(data ?? []))
    if (!data || data.length < LOTE) break
  }
  cacheLancamentos.set(remessaId, {
    expira: Date.now() + 10 * 60_000,
    linhas,
  })
  return linhas
}

const cacheTotais = new Map<string, { expira: number; lancamentos: number; valor: number }>()

export function invalidarCacheRemessa(remessaId: string) {
  cacheLancamentos.delete(remessaId)
  cacheTotais.delete(remessaId)
}

/**
 * Lançamentos e valor de cada remessa, somados no banco (RPC
 * filiacao_receitas_totais) e guardados 10 minutos. Em fatias de 12 remessas,
 * quatro por vez: somar o histórico inteiro numa consulta só estoura o tempo
 * com o cache do banco frio. A remessa da fatia que falhou fica fora do mapa.
 */
async function totaisDasRemessas(ids: string[]): Promise<Map<string, { lancamentos: number; valor: number }>> {
  const agora = Date.now()
  const totais = new Map<string, { lancamentos: number; valor: number }>()
  const faltam: string[] = []
  for (const id of ids) {
    const c = cacheTotais.get(id)
    if (c && c.expira > agora) totais.set(id, c)
    else faltam.push(id)
  }
  const fatias: string[][] = []
  for (let i = 0; i < faltam.length; i += 12) fatias.push(faltam.slice(i, i + 12))
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const somar = async (fatia: string[]) => {
    const { data, error } = await admin.rpc("filiacao_receitas_totais", { p_emp: emp, p_remessas: fatia })
    if (error) {
      console.error("[receitas] totais das remessas:", error.message)
      return
    }
    for (const l of (data ?? []) as { remessa_id: string; lancamentos: number; valor: number | string }[]) {
      const t = { lancamentos: Number(l.lancamentos), valor: Number(l.valor) }
      totais.set(l.remessa_id, t)
      cacheTotais.set(l.remessa_id, { expira: agora + 10 * 60_000, ...t })
    }
  }
  for (let i = 0; i < fatias.length; i += 4) await Promise.all(fatias.slice(i, i + 4).map(somar))
  return totais
}

export async function buscarRemessa(id: string): Promise<RemessaLinha | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacao_recebe_remessa")
    .select("id, ano, mes, tipo, aberto, ordem")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  // 22P02: id malformado no endereço — é "não encontrada".
  if (error && error.code !== "22P02") throw new Error(`Falha ao abrir a remessa: ${mensagemErro(error)}`)
  if (!data) return null
  return { ...data, rotulo: rotuloRemessa(data.ordem, data.ano) }
}

export async function recebimentosDaRemessa(
  remessaId: string
): Promise<Map<string, Recebimento>> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("filiacao_recebe_comprovacao")
    .select("id, data, valor, comprovante, fonte_pg_id")
    .eq("remessa_id", remessaId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) throw new Error(`Falha ao ler os depósitos da remessa: ${mensagemErro(error)}`)
  // Uma fonte pode ter mais de um depósito (pagou em duas transferências,
  // 30/11/2026): o recebimento é a SOMA, com a data do mais recente.
  const porFonte = new Map<string, Recebimento>()
  for (const c of data ?? []) {
    if (!c.fonte_pg_id) continue
    // A coluna é timestamptz, mas guarda o DIA do depósito (meia-noite
    // UTC): lido como data pura, para não virar o dia anterior em São Paulo.
    const dia = typeof c.data === "string" ? c.data.slice(0, 10) : c.data
    const atual = porFonte.get(c.fonte_pg_id)
    if (!atual) {
      porFonte.set(c.fonte_pg_id, { id: c.id, data: dia, valor: c.valor, comprovante: c.comprovante, qtd: 1 })
      continue
    }
    atual.valor = c.valor === null && atual.valor === null ? null : Number(atual.valor ?? 0) + Number(c.valor ?? 0)
    if (dia && (!atual.data || dia > atual.data)) atual.data = dia
    atual.comprovante ??= c.comprovante
    atual.qtd = (atual.qtd ?? 1) + 1
  }
  return porFonte
}

/** Os depósitos da fonte na remessa, do mais antigo ao mais novo. */
export async function depositosDaFonte(remessaId: string, fonteId: string): Promise<Deposito[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("filiacao_recebe_comprovacao")
    .select("id, data, valor, comprovante, banco_lancamento_id, created_at")
    .eq("remessa_id", remessaId)
    .eq("fonte_pg_id", fonteId)
    .eq("emp_proprietaria_id", emp)
    .order("data", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true, nullsFirst: true })
  if (error) throw new Error(`Falha ao ler os depósitos da fonte: ${mensagemErro(error)}`)
  const lista = data ?? []
  const ids = lista.map((c) => String(c.id))
  const conciliados = new Set<string>()
  if (ids.length) {
    const { data: usados, error: erroUsados } = await admin
      .from("banco_lancamentos")
      .select("comprovacao_id")
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "conciliado")
      .in("comprovacao_id", ids)
    // Sem saber o que está conciliado, o depósito apareceria livre para editar.
    if (erroUsados) throw new Error(`Falha ao ler os depósitos conciliados: ${mensagemErro(erroUsados)}`)
    for (const u of usados ?? []) if (u.comprovacao_id) conciliados.add(String(u.comprovacao_id))
  }
  return lista.map((c) => ({
    id: String(c.id),
    data: typeof c.data === "string" ? c.data.slice(0, 10) : null,
    valor: c.valor === null ? null : Number(c.valor),
    comprovante: (c.comprovante as string | null) ?? null,
    doExtrato: Boolean(c.banco_lancamento_id),
    conciliado: conciliados.has(String(c.id)),
  }))
}

export async function detalheRemessa(
  id: string
): Promise<DetalheRemessa | null> {
  const remessa = await buscarRemessa(id)
  if (!remessa) return null

  const [cargaLancamentos, recebimentos, fontesAtivas] = await Promise.all([
    lancamentosDaRemessa(id).then(
      (linhas) => ({ linhas, erro: null as string | null }),
      (e: unknown) => ({
        linhas: [] as LancamentoBruto[],
        erro:
          e instanceof Error && e.message.includes("timeout")
            // Timeout: provavelmente falta o índice de remessas de supabase/indices-filiacao.sql.
            ? "A consulta dos lançamentos demorou demais e foi interrompida. Recarregue a página; se continuar, avise o suporte do Confluir."
            : e instanceof Error
              ? mensagemErro(e)
              : "Falha ao carregar os lançamentos.",
      })
    ),
    recebimentosDaRemessa(id),
    listarFontesPagadoras(),
  ])
  const lancamentos = cargaLancamentos.linhas

  // Agrega por fonte
  const porFonte = new Map<
    string,
    { pagantes: number; total: number; maior: number; menor: number }
  >()
  let valorInformado = 0
  let maiorGeral = 0
  let menorGeral = Number.POSITIVE_INFINITY
  let pagantes = 0
  for (const l of lancamentos) {
    const valor = l.valor ?? 0
    valorInformado += valor
    pagantes++
    if (valor > maiorGeral) maiorGeral = valor
    if (valor < menorGeral) menorGeral = valor
    const chave = l.fonte_pg_id ?? "sem_fonte"
    const atual = porFonte.get(chave) ?? {
      pagantes: 0,
      total: 0,
      maior: 0,
      menor: Number.POSITIVE_INFINITY,
    }
    atual.pagantes++
    atual.total += valor
    if (valor > atual.maior) atual.maior = valor
    if (valor < atual.menor) atual.menor = valor
    porFonte.set(chave, atual)
  }

  const nomes = await nomesDeEmpresas(
    [...porFonte.keys()].filter((k) => k !== "sem_fonte")
  )

  const fontes: FonteDaRemessa[] = [...porFonte.entries()]
    .map(([fonteId, v]) => ({
      id: fonteId,
      nome:
        fonteId === "sem_fonte"
          ? "Sem fonte pagadora"
          : (nomes.get(fonteId) ?? "(sem nome)"),
      pagantes: v.pagantes,
      total: v.total,
      media: v.pagantes > 0 ? v.total / v.pagantes : 0,
      maior: v.maior,
      menor: Number.isFinite(v.menor) ? v.menor : 0,
      recebimento: recebimentos.get(fonteId) ?? null,
    }))
    .sort((a, b) => b.total - a.total)

  const comInformacao = new Set(porFonte.keys())
  const fontesSemInformacao = cargaLancamentos.erro
    ? []
    : fontesAtivas
        .filter((f) => f.inativa !== true && !comInformacao.has(f.id))
        .map((f) => ({
          id: f.id,
          nome: f.nome_fantasia ?? f.nome_razao ?? "(sem nome)",
        }))
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))

  return {
    remessa,
    totais: {
      valorInformado,
      pagantes,
      media: pagantes > 0 ? valorInformado / pagantes : 0,
      maior: maiorGeral,
      menor: Number.isFinite(menorGeral) ? menorGeral : 0,
    },
    fontes,
    fontesSemInformacao,
    erroCarga: cargaLancamentos.erro,
  }
}

/**
 * Relatório da fonte na remessa: trabalhadores descontados, pagantes não
 * encontrados/não ativos e os ativos da fonte que não pagaram.
 */
export async function relatorioFonteRemessa(
  remessaId: string,
  /** null = lançamentos sem fonte pagadora (Pix/boleto direto à entidade). */
  fonteId: string | null
): Promise<RelatorioFonte> {
  const [todos, vinculos] = await Promise.all([
    lancamentosDaRemessa(remessaId),
    // Vínculos em aberto na fonte (matrícula do trabalhador na empresa).
    // Em lotes: sem .range o PostgREST devolve no máximo 1.000 linhas, e
    // a Petrobras tem 12 mil vínculos — o relatório saía capado.
    vinculosDaFonte(fonteId, { somenteAbertos: true }),
  ])

  // Nome, condição e matrícula só de quem pagou nesta fonte ou tem vínculo
  // aberto nela (antes: leitura de todas as filiações, 04/12/2026).
  const registros = await registrosSeletivos({
    ids: [
      ...todos.filter((l) => l.fonte_pg_id === fonteId).map((l) => l.filiado_id),
      ...vinculos.map((v) => v.filiado_id),
    ],
  })
  const registroPorId = new Map(registros.map((r) => [r.id, r]))
  const ordenar = (a: LancamentoRelatorio, b: LancamentoRelatorio) => {
    if (a.nome === null && b.nome === null) return 0
    if (a.nome === null) return 1
    if (b.nome === null) return -1
    return a.nome.localeCompare(b.nome, "pt-BR")
  }

  const daFonte = todos.filter((l) => l.fonte_pg_id === fonteId)
  const linhas: LancamentoRelatorio[] = daFonte.map((l) => {
    const registro = l.filiado_id ? registroPorId.get(l.filiado_id) : undefined
    return {
      id: l.id,
      filiadoId: l.filiado_id,
      nome: registro?.nome_completo ?? null,
      condicao: registro?.filiacao_condicao ?? null,
      matriculaSindical: registro?.matricula_sindical ?? null,
      matriculaFonte: l.fonte_pg_matricula,
      cpf: l.cpf,
      valor: l.valor,
    }
  })

  const lancamentos = linhas.filter((l) => l.filiadoId !== null).sort(ordenar)
  const naoEncontrados = linhas
    .filter((l) => l.filiadoId === null)
    .sort(
      (a, b) =>
        (a.matriculaFonte ?? a.cpf ?? "").localeCompare(
          b.matriculaFonte ?? b.cpf ?? ""
        ) || 0
    )
  // O nome como veio na relação (supabase/filiacao-recebe-nome.sql): só dos
  // não encontrados, e fora do carregamento da remessa para não perder o
  // índice cobrindo. Sem a coluna, ficam sem nome.
  let nomesIndisponiveis = false
  if (naoEncontrados.length > 0) {
    const admin = await createAdminClient()
    const nomes = new Map<string, string>()
    for (let de = 0; de < naoEncontrados.length; de += 200) {
      const { data, error } = await admin
        .from("filiacao_recebe")
        .select("id, nome")
        .in("id", naoEncontrados.slice(de, de + 200).map((l) => l.id))
        .not("nome", "is", null)
      if (error) {
        console.error("[receitas] nomes dos não encontrados:", error.message)
        nomesIndisponiveis = true
        break
      }
      for (const r of data ?? []) nomes.set(String(r.id), String(r.nome))
    }
    for (const l of naoEncontrados) l.nome = nomes.get(l.id) ?? null
  }
  const pagantesNaoAtivos = lancamentos.filter(
    (l) => l.condicao !== "Ativo"
  )

  const pagaram = new Set(
    lancamentos.map((l) => l.filiadoId).filter((v): v is string => Boolean(v))
  )
  const vistos = new Set<string>()
  const ativosNaoPagantes: RelatorioFonte["ativosNaoPagantes"] = []
  for (const v of vinculos) {
    if (!v.filiado_id || vistos.has(v.filiado_id)) continue
    vistos.add(v.filiado_id)
    const registro = registroPorId.get(v.filiado_id)
    if (!registro || registro.filiacao_condicao !== "Ativo") continue
    if (pagaram.has(v.filiado_id)) continue
    ativosNaoPagantes.push({
      id: v.filiado_id,
      nome: registro.nome_completo,
      matriculaSindical: registro.matricula_sindical,
      matriculaFonte: v.matricula ?? v.fonte_pg_matricula,
    })
  }
  ativosNaoPagantes.sort((a, b) =>
    (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")
  )

  // A mesma pessoa em dois cadastros: o pagamento cai no inativo (que tem a
  // matrícula nova) e o ativo fica como "não pagante" — aparece nas duas
  // listas. Liga um ao outro para a tela sugerir a mesclagem em vez de
  // ativar/inativar em massa.
  for (const a of ativosNaoPagantes) {
    const par = pagantesNaoAtivos.filter(
      (p) => p.filiadoId && p.filiadoId !== a.id && nomesCompativeis(a.nome, p.nome) && Boolean(a.nome && p.nome)
    )
    if (par.length !== 1) continue
    const p = par[0]
    const doOutroLado = ativosNaoPagantes.filter((x) => x.nome && nomesCompativeis(x.nome, p.nome))
    if (doOutroLado.length !== 1) continue
    a.parecido = { id: p.filiadoId!, nome: p.nome }
    p.parecido = { id: a.id, nome: a.nome }
  }

  return { lancamentos, naoEncontrados, pagantesNaoAtivos, ativosNaoPagantes, nomesIndisponiveis }
}

/**
 * Remessa vizinha do mesmo tipo (mapa matrícula→filiado vem de lá): a
 * anterior; se não houver — a remessa mais antiga do tipo, caso de uma
 * reimportação de histórico — a seguinte, que já tem os pagantes
 * identificados.
 */
async function lancamentosRemessaVizinha(
  remessaId: string
): Promise<LancamentoBruto[]> {
  const remessa = await buscarRemessa(remessaId)
  if (!remessa?.ordem || !remessa.tipo) return []
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const vizinha = (sentido: "anterior" | "seguinte") =>
    admin
      .from("filiacao_recebe_remessa")
      .select("id")
      .eq("emp_proprietaria_id", empId)
      .eq("tipo", remessa.tipo)
      [sentido === "anterior" ? "lt" : "gt"]("ordem", remessa.ordem!)
      .order("ordem", { ascending: sentido === "seguinte" })
      .limit(1)
      .maybeSingle()
  // A falha aqui lança: sem o histórico, a matrícula não casa e a pessoa
  // entraria como "não encontrada" numa relação gravada.
  let alvo: { id: string } | null = null
  for (const sentido of ["anterior", "seguinte"] as const) {
    const { data, error } = await vizinha(sentido)
    if (error) throw new Error(`Falha ao achar a remessa vizinha: ${mensagemErro(error)}`)
    if (data) {
      alvo = data
      break
    }
  }
  if (!alvo) return []
  return lancamentosDaRemessa(alvo.id)
}

/**
 * Vínculos com filiado de uma fonte pagadora, em lotes de 1.000 — sem
 * .range o PostgREST devolve só o primeiro milhar, e fontes como a
 * Petrobras (12 mil vínculos) ficavam com o mapa de matrículas capado.
 */
async function vinculosDaFonte(
  fonteId: string | null,
  opcoes: { somenteAbertos?: boolean } = {}
) {
  if (!fonteId) return []
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  return lerLotes<{
    filiado_id: string
    matricula: string | null
    fonte_pg_matricula: string | null
  }>((de, ate) => {
    let q = admin
      .from("filiacao_vinculos")
      .select("filiado_id, matricula, fonte_pg_matricula")
      .eq("fonte_pagadora_id", fonteId)
      .eq("emp_proprietaria_id", empId)
      .not("filiado_id", "is", null)
    if (opcoes.somenteAbertos) {
      q = q.is("data_desfiliacao", null).is("filiacao_data_saida", null)
    }
    return q.order("id", { ascending: true }).range(de, ate)
  })
}

/**
 * Resolve os filiados de contribuições: CPF (11 dígitos) tem prioridade;
 * senão a matrícula do trabalhador NA FONTE, comparada sem zeros à
 * esquerda. O mapa de matrículas vem dos vínculos da fonte E dos
 * lançamentos já identificados (desta remessa e da anterior do mesmo
 * tipo) — no dado migrado os vínculos quase não têm matrícula; o
 * histórico de pagamentos é quem ensina o mapeamento. null = não
 * encontrado no cadastro.
 */
export type IndicadoresAnuais = {
  ano: string | null
  totalRecebido: number
  contribuicoes: number
  remessas: number
  media: number
  /** Remessas que não puderam ser somadas agora (os números estão incompletos). */
  semTotal: number
}

/** Indicadores agregados de um ano (ou de tudo, se `ano` vier vazio). */
export async function indicadoresAnuais(
  ano?: string,
  todas?: RemessaLinha[]
): Promise<IndicadoresAnuais> {
  todas ??= await listarRemessas()
  const alvo = ano
    ? todas.filter((r) => String(Math.floor((r.ordem ?? 0) / 100)) === ano)
    : todas
  let totalRecebido = 0
  let contribuicoes = 0
  const totais = await totaisDasRemessas(alvo.map((r) => r.id))
  for (const t of totais.values()) {
    totalRecebido += t.valor
    contribuicoes += t.lancamentos
  }
  return {
    ano: ano ?? null,
    totalRecebido,
    contribuicoes,
    remessas: alvo.length,
    media: contribuicoes > 0 ? totalRecebido / contribuicoes : 0,
    semTotal: alvo.length - totais.size,
  }
}

export type ViaCasamento = "cpf" | "matricula" | "nome" | null
export type ResolucaoFiliado = { filiadoId: string | null; via: ViaCasamento }

type ItemResolver = {
  cpf: string | null
  matriculaFonte: string | null
  nome?: string | null
}

/**
 * Identifica cada linha do relatório contra o cadastro. Ordem de prioridade:
 * CPF → matrícula (vínculos + esta remessa + a vizinha) → NOME (último recurso). Nomes que
 * apontam para mais de um filiado ficam AMBÍGUOS e não casam (evita registrar
 * no filiado errado). Devolve também COMO casou, p/ o preview revisar por-nome.
 */
export async function resolverFiliadosLoteDetalhado(
  /** null = lista sem fonte: casa só por CPF e nome. */
  fonteId: string | null,
  remessaId: string,
  itens: ItemResolver[]
): Promise<ResolucaoFiliado[]> {
  const [vinculos, atuais, vizinhos] = await Promise.all([
    vinculosDaFonte(fonteId),
    lancamentosDaRemessa(remessaId),
    lancamentosRemessaVizinha(remessaId),
  ])
  // A mesma matrícula pode estar em vínculos de pessoas diferentes: pensionistas
  // usam a do titular falecido, e depois que a Petros passou a descontar pela
  // matrícula PETROS (09/2026) a antiga matrícula Petrobras de um inativo pode
  // coincidir com a Petros de quem paga hoje. Nesses casos vale quem pagou na
  // remessa anterior desta fonte; se ainda empatar, a matrícula não decide.
  const pagantesAnteriores = new Set(
    vizinhos.filter((l) => l.fonte_pg_id === fonteId && l.filiado_id).map((l) => l.filiado_id as string)
  )
  const candidatosVinculo = new Map<string, Set<string>>()
  for (const v of vinculos) {
    for (const m of [v.matricula, v.fonte_pg_matricula]) {
      const chave = chaveMatricula(m)
      if (!chave || !v.filiado_id) continue
      const s = candidatosVinculo.get(chave) ?? new Set<string>()
      s.add(v.filiado_id)
      candidatosVinculo.set(chave, s)
    }
  }
  const porMatricula = new Map<string, string>()
  const ambiguas = new Set<string>()
  for (const [chave, pessoas] of candidatosVinculo) {
    const lista = [...pessoas]
    const preferidas = lista.length > 1 ? lista.filter((id) => pagantesAnteriores.has(id)) : lista
    if (preferidas.length === 1) porMatricula.set(chave, preferidas[0])
    else ambiguas.add(chave)
  }
  const aprender = (matricula: string | null, filiadoId: string | null) => {
    const chave = chaveMatricula(matricula)
    if (!chave || !filiadoId || ambiguas.has(chave)) return
    if (!porMatricula.has(chave)) porMatricula.set(chave, filiadoId)
  }
  for (const l of [...atuais, ...vizinhos]) {
    if (l.fonte_pg_id === fonteId) aprender(l.fonte_pg_matricula, l.filiado_id)
  }

  // Só os cadastros que podem casar: pelo CPF ou pelo nome das linhas, e os
  // apontados pela matrícula (para conferir o nome). Vêm TODOS os cadastros
  // com cada nome, então a ambiguidade se detecta como antes, quando se lia
  // todas as filiações da entidade (até 04/12/2026).
  const registros = await registrosSeletivos({
    cpfs: itens.map((i) => i.cpf),
    nomes: itens.map((i) => i.nome),
    ids: [...porMatricula.values()],
  })
  const porCpf = new Map<string, string>()
  const porNome = new Map<string, string>()
  const nomesAmbiguos = new Set<string>()
  for (const r of registros) {
    // O legado tem CPF com e sem máscara; a lista chega só com dígitos.
    const cpf = r.cpf ? limparCpf(r.cpf) : ""
    if (cpf.length === 11 && !porCpf.has(cpf)) porCpf.set(cpf, r.id)
    const nomeChave = chaveNome(r.nome_completo)
    if (nomeChave) {
      const existente = porNome.get(nomeChave)
      if (existente === undefined) porNome.set(nomeChave, r.id)
      else if (existente !== r.id) nomesAmbiguos.add(nomeChave)
    }
  }

  const nomePorId = new Map(registros.map((r) => [r.id, r.nome_completo]))
  return itens.map((item) => {
    if (item.cpf && porCpf.has(item.cpf)) {
      return { filiadoId: porCpf.get(item.cpf)!, via: "cpf" as const }
    }
    if (item.matriculaFonte) {
      const chave = chaveMatricula(item.matriculaFonte)
      const porEla = chave ? porMatricula.get(chave) : undefined
      // A matrícula só decide se o nome da linha bate com o do cadastro: a
      // relação da GT Química (10/2026) trouxe matrículas de outras pessoas
      // (lida errada ou renumerada) e o pagamento caía em quem não pagou.
      if (porEla && nomesCompativeis(item.nome, nomePorId.get(porEla))) {
        return { filiadoId: porEla, via: "matricula" as const }
      }
    }
    const nomeChave = chaveNome(item.nome)
    if (nomeChave && !nomesAmbiguos.has(nomeChave) && porNome.has(nomeChave)) {
      return { filiadoId: porNome.get(nomeChave)!, via: "nome" as const }
    }
    return { filiadoId: null, via: null }
  })
}

export type ResolucaoComFonte = ResolucaoFiliado & {
  /** Fonte em que a linha é gravada. */
  fonteId: string | null
  /** Casou, mas a pessoa não tem vínculo em aberto em nenhuma empresa do grupo. */
  semVinculoNoGrupo?: boolean
}

/**
 * Relação paga por um GRUPO EMPRESARIAL (contribuição centralizada, 09/10/2026):
 * uma lista só para várias empresas. Cada linha é identificada contra todas as
 * fontes do grupo e gravada na fonte do trabalhador, para a remessa continuar
 * fechando por empresa:
 *   - matrícula → a fonte onde a matrícula casou (matrículas que casam com
 *     pessoas diferentes em empresas diferentes não decidem);
 *   - CPF/nome → a fonte do vínculo em aberto da pessoa no grupo;
 *   - sem vínculo no grupo, ou sem casamento → a empresa pagadora do grupo.
 */
export async function resolverFiliadosNoGrupo(
  grupo: { fonteIds: string[]; pagadoraId: string },
  remessaId: string,
  itens: ItemResolver[]
): Promise<ResolucaoComFonte[]> {
  const fontes = [...new Set(grupo.fonteIds)]
  const [porFonte, abertos] = await Promise.all([
    Promise.all(fontes.map((f) => resolverFiliadosLoteDetalhado(f, remessaId, itens))),
    Promise.all(fontes.map((f) => vinculosDaFonte(f, { somenteAbertos: true }))),
  ])
  // Pessoa → fonte do vínculo em aberto (a pagadora tem preferência se houver dois).
  const fonteAberta = new Map<string, string>()
  abertos.forEach((vs, k) => {
    for (const v of vs) {
      if (!fonteAberta.has(v.filiado_id) || fontes[k] === grupo.pagadoraId) {
        fonteAberta.set(v.filiado_id, fontes[k])
      }
    }
  })

  return itens.map((_, i) => {
    const porMatricula = new Map<string, string>()
    porFonte.forEach((det, k) => {
      const r = det[i]
      if (r?.via === "matricula" && r.filiadoId) porMatricula.set(r.filiadoId, fontes[k])
    })
    if (porMatricula.size === 1) {
      const [[filiadoId, fonteId]] = [...porMatricula]
      return { filiadoId, via: "matricula" as const, fonteId }
    }
    // CPF e nome não dependem da fonte: qualquer resultado serve.
    const geral = porFonte
      .map((det) => det[i])
      .find((r) => r?.filiadoId && r.via !== "matricula")
    if (geral?.filiadoId) {
      const fonteId = fonteAberta.get(geral.filiadoId)
      return {
        filiadoId: geral.filiadoId,
        via: geral.via,
        fonteId: fonteId ?? grupo.pagadoraId,
        semVinculoNoGrupo: !fonteId,
      }
    }
    return { filiadoId: null, via: null, fonteId: grupo.pagadoraId }
  })
}

/**
 * Para gravar: na fonte (fluxo de sempre) ou no grupo. Devolve, por linha,
 * o filiado, como casou e a fonte onde o lançamento fica.
 */
export async function resolverParaGravar(
  fonteDb: string | null,
  grupo: { fonteIds: string[]; pagadoraId: string } | null,
  remessaId: string,
  itens: ItemResolver[]
): Promise<ResolucaoComFonte[]> {
  if (grupo) return resolverFiliadosNoGrupo(grupo, remessaId, itens)
  const det = await resolverFiliadosLoteDetalhado(fonteDb, remessaId, itens)
  return det.map((d) => ({ ...d, fonteId: fonteDb }))
}

/** Compat: mesma assinatura de antes (usada pela importação manual de CSV). */
export async function resolverFiliadosLote(
  fonteId: string | null,
  remessaId: string,
  itens: { cpf: string | null; matriculaFonte: string | null }[]
): Promise<(string | null)[]> {
  const det = await resolverFiliadosLoteDetalhado(fonteId, remessaId, itens)
  return det.map((d) => d.filiadoId)
}

// ── Forma de recebimento ───────────────────────────────────────────────────

/**
 * Forma gravada em cada lançamento (por id — só os da página exibida, para
 * não pesar a leitura da remessa inteira, que usa o índice cobrindo).
 */
export async function formasDosLancamentos(
  ids: string[]
): Promise<Map<string, FormaRecebimento | null>> {
  const mapa = new Map<string, FormaRecebimento | null>()
  if (ids.length === 0) return mapa
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  for (let de = 0; de < ids.length; de += 200) {
    const { data, error } = await admin
      .from("filiacao_recebe")
      .select("id, forma_recebimento")
      .in("id", ids.slice(de, de + 200))
      .eq("emp_proprietaria_id", empId)
    if (error) throw new Error(`Falha ao ler a forma de recebimento: ${mensagemErro(error)}`)
    for (const r of data ?? []) mapa.set(r.id as string, formaRecebimento(r.forma_recebimento))
  }
  return mapa
}

/**
 * Leva a forma da lista importada para o cadastro de quem pagou. Só troca se
 * a remessa for igual ou mais nova que a que definiu a forma atual
 * (`forma_recebimento_ordem`) — subir uma remessa antiga não desfaz a forma
 * de hoje. Forma definida à mão (ordem null) é trocada pela próxima lista.
 */
export async function registrarFormaNoCadastro(
  remessaId: string,
  filiadoIds: (string | null)[],
  forma: FormaRecebimento
): Promise<void> {
  const ids = [...new Set(filiadoIds.filter((v): v is string => Boolean(v)))]
  if (ids.length === 0) return
  const remessa = await buscarRemessa(remessaId)
  const ordem = remessa?.ordem ?? null
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  for (let de = 0; de < ids.length; de += 200) {
    let q = admin
      .from("filiacoes")
      .update({ forma_recebimento: forma, forma_recebimento_ordem: ordem })
      .in("id", ids.slice(de, de + 200))
      .eq("emp_proprietaria_id", empId)
    q = ordem
      ? q.or(`forma_recebimento_ordem.is.null,forma_recebimento_ordem.lte.${ordem}`)
      : q.is("forma_recebimento_ordem", null)
    const { error } = await q
    if (error) throw new Error(`Falha ao atualizar a forma no cadastro: ${mensagemErro(error)}`)
  }
}

export type ValorAtipico = {
  lancamentoId: string
  nome: string | null
  cpf: string | null
  filiadoId: string | null
  valor: number
  /** Mediana do que a pessoa pagou nas 6 remessas anteriores do mesmo tipo. */
  usual: number | null
  motivo: "negativo" | "acima" | "abaixo"
}

/**
 * Valores para conferir na relação de uma fonte (revisão da Filiação, item
 * 11): negativos e os que passam do dobro ou ficam abaixo da metade do usual
 * da pessoa. Consulta no banco (RPC filiacao_recebe_valores_atipicos). Falha
 * não derruba a página: devolve null e a tela avisa.
 */
export async function valoresAtipicos(remessaId: string, fonteId: string): Promise<ValorAtipico[] | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("filiacao_recebe_valores_atipicos", {
    p_emp: await tenantAtual(),
    p_remessa: remessaId,
    p_fonte: fonteId,
  })
  if (error) {
    console.error("[receitas] valores atípicos:", error.message)
    return null
  }
  return ((data ?? []) as Record<string, unknown>[]).map((l) => ({
    lancamentoId: String(l.lancamento_id),
    nome: (l.nome as string | null) ?? null,
    cpf: (l.cpf as string | null) ?? null,
    filiadoId: (l.filiado_id as string | null) ?? null,
    valor: Number(l.valor),
    usual: l.usual === null || l.usual === undefined ? null : Number(l.usual),
    motivo: l.motivo as ValorAtipico["motivo"],
  }))
}
