import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { esquemaAusente, hojeSP, nomesDosUsuarios } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Veículos › Manutenções — prontuário e preventivas programadas.
 *
 * Duas coisas distintas: `veiculos_manutencoes` é o que ACONTECEU (o
 * prontuário), `veiculos_manutencao_planos` é o que DEVE acontecer.
 *
 * O plano vence por DATA e/ou por KM, o que ocorrer primeiro — é como o manual
 * do fabricante fala. Por isso o alerta calcula os dois e usa o mais próximo.
 *
 * SQL: supabase/veiculos-manutencoes.sql
 */

export type TipoManutencao = "preventiva" | "corretiva"

export const TIPOS: { valor: TipoManutencao; rotulo: string }[] = [
  { valor: "preventiva", rotulo: "Preventiva" },
  { valor: "corretiva", rotulo: "Corretiva" },
]

export type Manutencao = {
  id: string
  veiculo_id: string
  veiculoRotulo: string | null
  tipo: TipoManutencao | null
  descricao: string | null
  realizada_em: string | null
  hodometro: number | null
  local_id: string | null
  local_nome: string | null
  valor: number | null
  compra_id: string | null
  compraCodigo: string | null
  nota_fiscal_numero: string | null
  nota_fiscal_url: string | null
  garantia_meses: number | null
  garantia_km: number | null
  garantia_ate: string | null
  garantia_hodometro: number | null
  plano_id: string | null
  planoDescricao: string | null
  observacoes: string | null
  registradaPorNome: string | null
  created_at: string
}

export type PlanoManutencao = {
  id: string
  veiculo_id: string
  descricao: string
  intervalo_dias: number | null
  intervalo_km: number | null
  base_data: string | null
  base_hodometro: number | null
  alerta_dias: number
  alerta_km: number
  ativo: boolean
}

/**
 * Quanto falta para uma preventiva vencer. `null` em `dias`/`km` significa que
 * aquele critério não se aplica (o plano não tem aquele intervalo, ou falta o
 * hodômetro atual). Negativo = já passou.
 */
export type SituacaoPlano = {
  plano: PlanoManutencao
  veiculoRotulo: string
  ultimaEm: string | null
  ultimoHodometro: number | null
  proximaData: string | null
  proximoHodometro: number | null
  diasRestantes: number | null
  kmRestantes: number | null
  vencido: boolean
  proximo: boolean
  /** Por qual critério está vencendo — para o texto do alerta. */
  motivo: "data" | "km" | null
}

// ── Contexto ─────────────────────────────────────────────────────────────────

/**
 * Cliente e tenant das leituras de preventiva. Na tela vêm da requisição; no
 * aviso diário (cron, sem sessão) o tick passa o service role e o tenant.
 */
export type ContextoFrota = { admin: SupabaseClient; emp: string }

async function contextoFrota(ctx?: ContextoFrota): Promise<ContextoFrota> {
  return ctx ?? { admin: await createAdminClient(), emp: await tenantAtual() }
}

/** Todas as linhas, em páginas de 1.000 — o teto do PostgREST sem `.range`. */
async function todasAsLinhas(
  pagina: (de: number, ate: number) => PromiseLike<{ data: unknown[] | null }>
): Promise<Record<string, unknown>[]> {
  const linhas: Record<string, unknown>[] = []
  for (let de = 0; ; de += 1000) {
    const { data } = await pagina(de, de + 999)
    linhas.push(...((data ?? []) as Record<string, unknown>[]))
    if (!data || data.length < 1000) break
  }
  return linhas
}

// ── Hodômetro atual ──────────────────────────────────────────────────────────

/**
 * Km da última movimentação: a devolução, se o veículo voltou; a saída, se está
 * fora. A última é a da view `veiculos_ultima_movimentacao` — pela data e hora
 * da SAÍDA, a mesma ordem do histórico.
 */
function kmDaMovimentacao(l: Record<string, unknown>): number | null {
  const valor = l.data_devolucao ? (l.hodometro_devolucao ?? l.hodometro_retirada) : l.hodometro_retirada
  const v = Number(valor ?? NaN)
  return valor !== null && Number.isFinite(v) ? v : null
}

/** Dia (Brasília) da movimentação: devolução, se houve; senão a saída. */
function diaDaMovimentacao(l: Record<string, unknown>): string {
  return String(l.data_devolucao ?? l.data_retirada ?? "").slice(0, 10)
}

const diaSP = (instante: unknown): string => {
  const t = Date.parse(String(instante ?? ""))
  return Number.isFinite(t)
    ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(t))
    : ""
}

/**
 * Km registrado DEPOIS da última movimentação (checklist ou abastecimento) e
 * maior que ela vale: o carro de uso dedicado não passa pela recepção, e o km
 * que o condutor informa no checklist do Telegram não pode ser engolido por
 * uma saída antiga.
 */
function kmMaisNovo(
  movKm: number,
  movDia: string,
  posteriores: { dia: string; km: number }[]
): number {
  let km = movKm
  for (const p of posteriores) if (p.dia >= movDia && p.km > km) km = p.km
  return km
}

/**
 * O hodômetro do veículo é o da ÚLTIMA MOVIMENTAÇÃO (saída ou devolução) — ou
 * o de um checklist/abastecimento posterior a ela com km maior. O maior
 * valor entre as fontes deixava um km digitado errado valendo para sempre.
 * Veículo sem movimentação cai no maior valor entre abastecimentos, checklists,
 * devoluções e manutenções.
 */
export async function hodometroAtual(
  veiculoId: string
): Promise<number | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()

  const { data: ultima } = await admin
    .from("veiculos_ultima_movimentacao")
    .select("data_retirada, data_devolucao, hodometro_retirada, hodometro_devolucao")
    .eq("emp_proprietaria_id", emp)
    .eq("veiculo_id", veiculoId)
    .maybeSingle()
  const daMovimentacao = ultima ? kmDaMovimentacao(ultima) : null
  if (daMovimentacao !== null && ultima) {
    const [ck, ab] = await Promise.all([
      admin
        .from("veiculos_checklists")
        .select("hodometro, realizado_em")
        .eq("emp_proprietaria_id", emp)
        .eq("veiculo_id", veiculoId)
        .not("hodometro", "is", null)
        .order("realizado_em", { ascending: false })
        .limit(1),
      admin
        .from("veiculos_abastecimentos")
        .select("hodometro, data_hora_abastecimento")
        .eq("emp_proprietaria_id", emp)
        .eq("veiculo_id", veiculoId)
        .not("hodometro", "is", null)
        .order("data_hora_abastecimento", { ascending: false })
        .limit(1),
    ])
    const posteriores = [
      ...(ck.data ?? []).map((l) => ({ dia: diaSP(l.realizado_em), km: Number(l.hodometro) })),
      ...(ab.data ?? []).map((l) => ({ dia: diaSP(l.data_hora_abastecimento), km: Number(l.hodometro) })),
    ].filter((p) => p.dia && Number.isFinite(p.km))
    return kmMaisNovo(daMovimentacao, diaDaMovimentacao(ultima), posteriores)
  }

  const consultas: PromiseLike<{ data: unknown[] | null }>[] = [
    admin
      .from("veiculos_abastecimentos")
      .select("hodometro")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .order("hodometro", { ascending: false, nullsFirst: false })
      .limit(1),
    admin
      .from("veiculos_checklists")
      .select("hodometro")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .order("hodometro", { ascending: false, nullsFirst: false })
      .limit(1),
    admin
      .from("veiculos_disponibilidade")
      .select("hodometro_devolucao")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .order("hodometro_devolucao", { ascending: false, nullsFirst: false })
      .limit(1),
    admin
      .from("veiculos_manutencoes")
      .select("hodometro")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .order("hodometro", { ascending: false, nullsFirst: false })
      .limit(1),
  ]

  // Tabela ausente (SQL não rodado) não pode derrubar a leitura das outras.
  const resultados = await Promise.all(
    consultas.map((c) => Promise.resolve(c).catch(() => ({ data: null })))
  )

  let maior: number | null = null
  for (const r of resultados) {
    for (const linha of (r.data ?? []) as Record<string, unknown>[]) {
      const v = Number(linha.hodometro ?? linha.hodometro_devolucao ?? NaN)
      if (Number.isFinite(v) && (maior === null || v > maior)) maior = v
    }
  }
  return maior
}

/**
 * Hodômetro atual de VÁRIOS veículos — uma consulta por fonte, não por carro.
 * Mesma regra de `hodometroAtual`: a última movimentação vale (ou o km maior de um
 * checklist ou abastecimento posterior); sem ela, o maior valor das outras fontes.
 */
async function hodometrosDaFrota(ctx?: ContextoFrota): Promise<Map<string, number>> {
  const { admin, emp } = await contextoFrota(ctx)
  const mapa = new Map<string, number>()

  const guardar = (id: unknown, valor: unknown) => {
    const vid = typeof id === "string" ? id : null
    const v = Number(valor ?? NaN)
    if (!vid || !Number.isFinite(v)) return
    const atual = mapa.get(vid)
    if (atual === undefined || v > atual) mapa.set(vid, v)
  }

  // Escritas uma a uma (e não num laço com `select` montado por template):
  // o tipador do supabase-js precisa da string literal para analisar a consulta.
  const abastecimentos = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_abastecimentos")
      .select("veiculo_id, hodometro, data_hora_abastecimento")
      .eq("emp_proprietaria_id", emp)
      .order("id")
      .range(de, ate)
  )
  // Km com data, por veículo — para o registrado depois da última movimentação.
  const posteriores = new Map<string, { dia: string; km: number }[]>()
  const anotar = (id: unknown, km: unknown, instante: unknown) => {
    const v = Number(km ?? NaN)
    if (typeof id !== "string" || km === null || !Number.isFinite(v)) return
    const dia = diaSP(instante)
    if (!dia) return
    if (!posteriores.has(id)) posteriores.set(id, [])
    posteriores.get(id)!.push({ dia, km: v })
  }
  for (const l of abastecimentos) {
    guardar(l.veiculo_id, l.hodometro)
    anotar(l.veiculo_id, l.hodometro, l.data_hora_abastecimento)
  }

  const checklists = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_checklists")
      .select("veiculo_id, hodometro, realizado_em")
      .eq("emp_proprietaria_id", emp)
      .order("id")
      .range(de, ate)
  )
  for (const l of checklists) {
    guardar(l.veiculo_id, l.hodometro)
    anotar(l.veiculo_id, l.hodometro, l.realizado_em)
  }

  const devolucoes = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_disponibilidade")
      .select("veiculo_id, hodometro_devolucao")
      .eq("emp_proprietaria_id", emp)
      .order("id")
      .range(de, ate)
  )
  for (const l of devolucoes) guardar(l.veiculo_id, l.hodometro_devolucao)

  const manutencoes = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_manutencoes")
      .select("veiculo_id, hodometro")
      .eq("emp_proprietaria_id", emp)
      .order("id")
      .range(de, ate)
  )
  for (const l of manutencoes) guardar(l.veiculo_id, l.hodometro)

  const ultimas = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_ultima_movimentacao")
      .select("veiculo_id, data_retirada, data_devolucao, hodometro_retirada, hodometro_devolucao")
      .eq("emp_proprietaria_id", emp)
      .order("veiculo_id")
      .range(de, ate)
  )
  for (const l of ultimas) {
    const km = kmDaMovimentacao(l)
    if (typeof l.veiculo_id === "string" && km !== null) {
      mapa.set(l.veiculo_id, kmMaisNovo(km, diaDaMovimentacao(l), posteriores.get(l.veiculo_id) ?? []))
    }
  }

  return mapa
}

// ── Planos ───────────────────────────────────────────────────────────────────

const DIA_MS = 86_400_000

function mapPlano(p: Record<string, unknown>): PlanoManutencao {
  return {
    id: p.id as string,
    veiculo_id: p.veiculo_id as string,
    descricao: (p.descricao as string | null) ?? "",
    intervalo_dias: (p.intervalo_dias as number | null) ?? null,
    intervalo_km: (p.intervalo_km as number | null) ?? null,
    base_data: (p.base_data as string | null) ?? null,
    base_hodometro:
      p.base_hodometro === null ? null : Number(p.base_hodometro ?? 0),
    alerta_dias: Number(p.alerta_dias ?? 15),
    alerta_km: Number(p.alerta_km ?? 500),
    ativo: p.ativo !== false,
  }
}

export async function listarPlanos(
  veiculoId?: string,
  ctx?: ContextoFrota
): Promise<{ ativo: boolean; planos: PlanoManutencao[] }> {
  const { admin, emp } = await contextoFrota(ctx)
  let q = admin
    .from("veiculos_manutencao_planos")
    .select(
      "id, veiculo_id, descricao, intervalo_dias, intervalo_km, base_data, base_hodometro, alerta_dias, alerta_km, ativo"
    )
    .eq("emp_proprietaria_id", emp)
  if (veiculoId) q = q.eq("veiculo_id", veiculoId)

  const { data, error } = await q.order("descricao")
  if (error) {
    if (esquemaAusente(error)) return { ativo: false, planos: [] }
    throw new Error(`Falha ao listar os planos: ${error.message}`)
  }
  return { ativo: true, planos: (data ?? []).map(mapPlano) }
}

/**
 * Calcula o vencimento de um plano. A regra é "o que ocorrer primeiro": se o
 * plano tem os dois intervalos, vale o critério que estiver mais perto.
 */
function situacaoDoPlano(
  plano: PlanoManutencao,
  veiculoRotulo: string,
  ultima: { realizada_em: string | null; hodometro: number | null } | null,
  hodometroCorrente: number | null
): SituacaoPlano {
  const baseData = ultima?.realizada_em ?? plano.base_data
  const baseKm = ultima?.hodometro ?? plano.base_hodometro

  let proximaData: string | null = null
  let diasRestantes: number | null = null
  if (plano.intervalo_dias && baseData) {
    // Datas de calendário (meio-dia UTC dos dois lados): vence no próprio dia,
    // não na véspera, qualquer que seja a hora do servidor.
    const d = new Date(`${baseData.slice(0, 10)}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + plano.intervalo_dias)
    proximaData = d.toISOString().slice(0, 10)
    diasRestantes = Math.round((d.getTime() - Date.parse(`${hojeSP()}T12:00:00Z`)) / DIA_MS)
  }

  let proximoHodometro: number | null = null
  let kmRestantes: number | null = null
  if (plano.intervalo_km && baseKm !== null && baseKm !== undefined) {
    proximoHodometro = Number(baseKm) + plano.intervalo_km
    if (hodometroCorrente !== null) {
      kmRestantes = proximoHodometro - hodometroCorrente
    }
  }

  const vencidoData = diasRestantes !== null && diasRestantes < 0
  const vencidoKm = kmRestantes !== null && kmRestantes < 0
  const proximoData =
    diasRestantes !== null &&
    diasRestantes >= 0 &&
    diasRestantes <= plano.alerta_dias
  const proximoKm =
    kmRestantes !== null && kmRestantes >= 0 && kmRestantes <= plano.alerta_km

  // Qual critério está mandando: o vencido tem prioridade; entre dois
  // vencidos, o que passou há mais tempo/quilometragem.
  let motivo: "data" | "km" | null = null
  if (vencidoData || vencidoKm) {
    motivo = vencidoData && vencidoKm ? "data" : vencidoData ? "data" : "km"
  } else if (proximoData || proximoKm) {
    motivo = proximoData && proximoKm ? "data" : proximoData ? "data" : "km"
  }

  return {
    plano,
    veiculoRotulo,
    ultimaEm: ultima?.realizada_em ?? null,
    ultimoHodometro: ultima?.hodometro ?? null,
    proximaData,
    proximoHodometro,
    diasRestantes,
    kmRestantes,
    vencido: vencidoData || vencidoKm,
    proximo: !vencidoData && !vencidoKm && (proximoData || proximoKm),
    motivo,
  }
}

/** Rótulo de cada veículo; `soAtivos` deixa de fora os inativos (não geram alerta). */
async function rotulosDosVeiculos(ctx?: ContextoFrota, soAtivos = false): Promise<Map<string, string>> {
  const { admin, emp } = await contextoFrota(ctx)
  let q = admin.from("veiculos").select("id, codigo, placa, marca_modelo").eq("emp_proprietaria_id", emp)
  if (soAtivos) q = q.not("inativo", "is", true)
  const { data } = await q
  return new Map(
    (data ?? []).map((v) => [
      v.id as string,
      [v.codigo, v.placa, v.marca_modelo].filter(Boolean).join(" · ") ||
        "(sem identificação)",
    ])
  )
}

/** Última execução de cada plano (a que define o próximo vencimento). */
async function ultimasPorPlano(ctx?: ContextoFrota): Promise<
  Map<string, { realizada_em: string | null; hodometro: number | null }>
> {
  const { admin, emp } = await contextoFrota(ctx)
  const data = await todasAsLinhas((de, ate) =>
    admin
      .from("veiculos_manutencoes")
      .select("plano_id, realizada_em, hodometro")
      .eq("emp_proprietaria_id", emp)
      .not("plano_id", "is", null)
      .order("realizada_em", { ascending: false })
      .order("id")
      .range(de, ate)
  )

  const mapa = new Map<
    string,
    { realizada_em: string | null; hodometro: number | null }
  >()
  for (const m of (data ?? []) as Record<string, unknown>[]) {
    const pid = m.plano_id as string
    if (!pid || mapa.has(pid)) continue // a consulta já veio ordenada
    mapa.set(pid, {
      realizada_em: (m.realizada_em as string | null) ?? null,
      hodometro: m.hodometro === null ? null : Number(m.hodometro),
    })
  }
  return mapa
}

/** Situação de todas as preventivas programadas da frota. */
export async function situacaoDosPlanos(
  veiculoId?: string,
  ctx?: ContextoFrota
): Promise<{
  ativo: boolean
  linhas: SituacaoPlano[]
}> {
  const { ativo, planos } = await listarPlanos(veiculoId, ctx)
  if (!ativo) return { ativo: false, linhas: [] }

  const [rotulos, ultimas, hodometros] = await Promise.all([
    rotulosDosVeiculos(ctx, true),
    ultimasPorPlano(ctx),
    hodometrosDaFrota(ctx),
  ])

  const linhas = planos
    // veículo inativo (fora do mapa de rótulos) não gera alerta
    .filter((p) => p.ativo && rotulos.has(p.veiculo_id))
    .map((p) =>
      situacaoDoPlano(
        p,
        rotulos.get(p.veiculo_id) ?? "(veículo removido)",
        ultimas.get(p.id) ?? null,
        hodometros.get(p.veiculo_id) ?? null
      )
    )

  // vencidos primeiro; depois os mais próximos
  linhas.sort((a, b) => {
    const peso = (s: SituacaoPlano) =>
      s.vencido ? 0 : s.proximo ? 1 : 2
    if (peso(a) !== peso(b)) return peso(a) - peso(b)
    const da = a.diasRestantes ?? 99999
    const db = b.diasRestantes ?? 99999
    return da - db
  })
  return { ativo: true, linhas }
}

/** Preventivas vencidas e próximas da frota (alertas e indicador do hub). */
export async function preventivasEmAlerta(): Promise<SituacaoPlano[]> {
  const { ativo, linhas } = await situacaoDosPlanos()
  if (!ativo) return []
  return linhas.filter((l) => l.vencido || l.proximo)
}

/**
 * Quando a preventiva vence, pelos critérios que o plano tem: "20/10/2026 ou
 * aos 60.000 km". Estável enquanto a base não muda — o aviso diário usa este
 * texto para não repetir a mesma notificação.
 */
export function vencimentoDoPlano(s: SituacaoPlano): string {
  const partes = [
    s.proximaData ? formatarDataBR(s.proximaData) : null,
    s.proximoHodometro !== null ? `aos ${s.proximoHodometro.toLocaleString("pt-BR")} km` : null,
  ].filter(Boolean)
  return partes.join(" ou ")
}

function formatarDataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-")
  return `${d}/${m}/${a}`
}

// ── Prontuário ───────────────────────────────────────────────────────────────

const CAMPOS =
  "id, veiculo_id, tipo, descricao, realizada_em, hodometro, local_id, local_nome, valor, compra_id, nota_fiscal_numero, nota_fiscal_url, garantia_meses, garantia_km, garantia_ate, garantia_hodometro, plano_id, observacoes, registrada_por, created_at"

export async function listarManutencoes(filtros: {
  veiculoId?: string
  limite?: number
}): Promise<{ ativo: boolean; linhas: Manutencao[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin
    .from("veiculos_manutencoes")
    .select(CAMPOS)
    .eq("emp_proprietaria_id", emp)
  if (filtros.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId)

  const { data, error } = await q
    .order("realizada_em", { ascending: false, nullsFirst: false })
    .limit(filtros.limite ?? 100)
  if (error) {
    if (esquemaAusente(error)) return { ativo: false, linhas: [] }
    throw new Error(`Falha ao listar as manutenções: ${error.message}`)
  }
  const linhas = data ?? []

  const [nomes, rotulos, codigos, planos] = await Promise.all([
    nomesDosUsuarios(
      linhas.map((m) => m.registrada_por).filter((v): v is string => !!v)
    ),
    rotulosDosVeiculos(),
    codigosDasCompras(
      linhas.map((m) => m.compra_id).filter((v): v is string => !!v)
    ),
    listarPlanos(),
  ])
  const descPlano = new Map(planos.planos.map((p) => [p.id, p.descricao]))

  return {
    ativo: true,
    linhas: linhas.map((m) => ({
      id: m.id as string,
      veiculo_id: m.veiculo_id as string,
      veiculoRotulo: rotulos.get(m.veiculo_id as string) ?? null,
      tipo: (m.tipo as TipoManutencao | null) ?? null,
      descricao: (m.descricao as string | null) ?? null,
      realizada_em: (m.realizada_em as string | null) ?? null,
      hodometro: m.hodometro === null ? null : Number(m.hodometro),
      local_id: (m.local_id as string | null) ?? null,
      local_nome: (m.local_nome as string | null) ?? null,
      valor: m.valor === null ? null : Number(m.valor),
      compra_id: (m.compra_id as string | null) ?? null,
      compraCodigo: m.compra_id
        ? (codigos.get(m.compra_id as string) ?? null)
        : null,
      nota_fiscal_numero: (m.nota_fiscal_numero as string | null) ?? null,
      nota_fiscal_url: (m.nota_fiscal_url as string | null) ?? null,
      garantia_meses: (m.garantia_meses as number | null) ?? null,
      garantia_km: (m.garantia_km as number | null) ?? null,
      garantia_ate: (m.garantia_ate as string | null) ?? null,
      garantia_hodometro:
        m.garantia_hodometro === null ? null : Number(m.garantia_hodometro),
      plano_id: (m.plano_id as string | null) ?? null,
      planoDescricao: m.plano_id
        ? (descPlano.get(m.plano_id as string) ?? null)
        : null,
      observacoes: (m.observacoes as string | null) ?? null,
      registradaPorNome: m.registrada_por
        ? (nomes.get(m.registrada_por as string) ?? null)
        : null,
      created_at: m.created_at as string,
    })),
  }
}

/**
 * Compras candidatas ao vínculo: as já COMPRADAS, mais recentes primeiro. Não
 * filtro por "serviço de oficina" porque o sistema não classifica compras por
 * natureza — quem registra sabe qual é a dele, e a lista curta basta.
 *
 * Cada opção leva o que a manutenção deixa de pedir quando a compra é
 * vinculada: a oficina (fornecedor), o valor, a data, o que foi comprado e se
 * a nota fiscal já está na compra.
 */
export type CompraParaVinculo = {
  id: string
  rotulo: string
  codigo: string | null
  fornecedorId: string | null
  fornecedorNome: string | null
  valor: number | null
  data: string | null
  descricao: string | null
  /** Nota fiscal anexada em algum desdobramento da compra. */
  temNota: boolean
}

export async function comprasParaVinculo(
  limite = 60
): Promise<CompraParaVinculo[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("compras_solicitacoes")
    .select("id, codigo, compra_valor, compra_data, compra_fornecedor_id, solicitacao_produto, descricao_objetivo")
    .eq("emp_proprietaria_id", emp)
    .not("compra_data", "is", null)
    .order("compra_data", { ascending: false })
    .limit(limite)
  if (error) return []
  return montarComprasParaVinculo((data ?? []) as Record<string, unknown>[])
}

/** Uma compra só (a vinculada), com os mesmos dados das opções. */
export async function compraParaVinculo(
  id: string
): Promise<CompraParaVinculo | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("compras_solicitacoes")
    .select("id, codigo, compra_valor, compra_data, compra_fornecedor_id, solicitacao_produto, descricao_objetivo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  return (await montarComprasParaVinculo([data as Record<string, unknown>]))[0] ?? null
}

async function montarComprasParaVinculo(
  linhas: Record<string, unknown>[]
): Promise<CompraParaVinculo[]> {
  if (linhas.length === 0) return []
  const admin = await createAdminClient()
  // Desdobramentos: a nota fiscal mora neles, e o fornecedor também quando a
  // compra (legado) não preencheu o compra_fornecedor_id.
  const { data: forn } = await admin
    .from("compras_fornecimentos")
    .select("processo_id, fornecedor_id, nota_fiscal_url")
    .in("processo_id", linhas.map((c) => String(c.id)))
  const desdobramentos = (forn ?? []) as Record<string, unknown>[]
  const fornecedorDe = (c: Record<string, unknown>): string | null =>
    (c.compra_fornecedor_id as string | null) ??
    (desdobramentos.find((f) => f.processo_id === c.id && f.fornecedor_id)?.fornecedor_id as string | undefined) ??
    null
  const ids = [...new Set(linhas.map(fornecedorDe).filter((v): v is string => Boolean(v)))]
  const { data: empresas } = ids.length
    ? await admin.from("empresa").select("id, nome_fantasia, nome_razao").in("id", ids)
    : { data: [] }
  const nomes = new Map(
    ((empresas ?? []) as Record<string, unknown>[]).map((e) => [
      String(e.id),
      (e.nome_fantasia as string | null) ?? (e.nome_razao as string | null) ?? null,
    ])
  )

  return linhas.map((c) => {
    const valor = c.compra_valor === null || c.compra_valor === undefined ? null : Number(c.compra_valor)
    const fornecedorId = fornecedorDe(c)
    const fornecedorNome = fornecedorId ? (nomes.get(fornecedorId) ?? null) : null
    const descricao = (c.solicitacao_produto as string | null) ?? (c.descricao_objetivo as string | null) ?? null
    const rotulo = [
      c.codigo as string | null,
      fornecedorNome,
      descricao?.slice(0, 40),
      valor ? valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : null,
    ]
      .filter(Boolean)
      .join(" · ")
    return {
      id: String(c.id),
      rotulo: rotulo || "(sem código)",
      codigo: (c.codigo as string | null) ?? null,
      fornecedorId,
      fornecedorNome,
      valor,
      data: (c.compra_data as string | null)?.slice(0, 10) ?? null,
      descricao,
      temNota: desdobramentos.some((f) => f.processo_id === c.id && f.nota_fiscal_url),
    }
  })
}

async function codigosDasCompras(ids: string[]): Promise<Map<string, string>> {
  const unicos = [...new Set(ids)]
  if (unicos.length === 0) return new Map()
  const admin = await createAdminClient()
  const { data } = await admin
    .from("compras_solicitacoes")
    .select("id, codigo")
    .in("id", unicos)
  return new Map(
    (data ?? []).map((c) => [c.id as string, (c.codigo as string) ?? ""])
  )
}

export async function obterManutencao(id: string): Promise<Manutencao | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("veiculos_manutencoes")
    .select(CAMPOS)
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .maybeSingle()
  if (!data) return null

  const [nomes, rotulos, codigos, planos] = await Promise.all([
    nomesDosUsuarios(data.registrada_por ? [data.registrada_por as string] : []),
    rotulosDosVeiculos(),
    codigosDasCompras(data.compra_id ? [data.compra_id as string] : []),
    listarPlanos(),
  ])
  const descPlano = new Map(planos.planos.map((p) => [p.id, p.descricao]))

  return {
    id: data.id as string,
    veiculo_id: data.veiculo_id as string,
    veiculoRotulo: rotulos.get(data.veiculo_id as string) ?? null,
    tipo: (data.tipo as TipoManutencao | null) ?? null,
    descricao: (data.descricao as string | null) ?? null,
    realizada_em: (data.realizada_em as string | null) ?? null,
    hodometro: data.hodometro === null ? null : Number(data.hodometro),
    local_id: (data.local_id as string | null) ?? null,
    local_nome: (data.local_nome as string | null) ?? null,
    valor: data.valor === null ? null : Number(data.valor),
    compra_id: (data.compra_id as string | null) ?? null,
    compraCodigo: data.compra_id
      ? (codigos.get(data.compra_id as string) ?? null)
      : null,
    nota_fiscal_numero: (data.nota_fiscal_numero as string | null) ?? null,
    nota_fiscal_url: (data.nota_fiscal_url as string | null) ?? null,
    garantia_meses: (data.garantia_meses as number | null) ?? null,
    garantia_km: (data.garantia_km as number | null) ?? null,
    garantia_ate: (data.garantia_ate as string | null) ?? null,
    garantia_hodometro:
      data.garantia_hodometro === null
        ? null
        : Number(data.garantia_hodometro),
    plano_id: (data.plano_id as string | null) ?? null,
    planoDescricao: data.plano_id
      ? (descPlano.get(data.plano_id as string) ?? null)
      : null,
    observacoes: (data.observacoes as string | null) ?? null,
    registradaPorNome: data.registrada_por
      ? (nomes.get(data.registrada_por as string) ?? null)
      : null,
    created_at: data.created_at as string,
  }
}

/**
 * Manutenções ainda EM GARANTIA de um veículo. Serve para a pergunta que o
 * prontuário existe para responder: "esse conserto já não foi feito?".
 */
export async function emGarantia(
  veiculoId: string
): Promise<Manutencao[]> {
  const { linhas } = await listarManutencoes({ veiculoId, limite: 200 })
  const hoje = hojeSP()
  const km = await hodometroAtual(veiculoId)
  return linhas.filter((m) => {
    const porData = m.garantia_ate !== null && m.garantia_ate >= hoje
    const porKm =
      m.garantia_hodometro !== null && km !== null && km <= m.garantia_hodometro
    return porData || porKm
  })
}
