import "server-only"

import { lerDocumentoTitular } from "@/lib/cpf"
import { normalizarTipoPix } from "@/lib/bancos"
import type { SupabaseClient } from "@supabase/supabase-js"
import { lerPermissoesHotel, type PermissoesHotel } from "@/lib/hotel-permissoes"
import { inserirOrdemVerificada } from "@/lib/db/ordens-verificacao"
import { registrarEvento } from "@/lib/db/ordens-ciclo"
import { tenantAtual } from "@/lib/tenant"

import { createAdminClient } from "@/lib/supabase/admin"
import { esquemaAusente, lerEmLotes, texto } from "@/lib/db/comum"
import { avisarFiliado } from "@/lib/db/portal-avisos"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { emitirEvento } from "@/lib/db/webhooks"
import { escaparLike } from "@/lib/texto"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Hospedagem — convênio com hotéis parceiros:
 *  - hospedagem_hotel: hotéis disponíveis aos associados;
 *  - hospedagem_tarifas: valores por acomodação (pessoas por quarto);
 *  - hospedagem_cupom: autorização de subsídio emitida ao filiado (a retirada
 *    do cupom NÃO garante reserva nem serviço);
 *  - hospedagem_servico: a reserva efetivada no hotel, que agrupa cupons.
 *
 * `hospedagem_cupom` e `hospedagem_tarifas` não têm emp_proprietaria_id no
 * schema migrado do Bubble — o tenant chega pelos joins com hotel/serviço.
 */

export type Hotel = {
  id: string
  nome: string | null
  foto: string | null
  ativo: boolean | null
  demanda_garantida: boolean | null
  quant_quartos_dedicados: number | null
  max_hospedes_por_quarto: number | null
  max_hospedes_por_dia: number | null
  /** Empresa do hotel — favorecida na ordem de pagamento do faturamento. */
  empresa_id: string | null
  created_at: string | null
  // Colunas de supabase/hospedagem-faturamento.sql (undefined até rodar).
  exige_relatorio_para_faturar?: boolean | null
  acordo_vigencia_inicio?: string | null
  acordo_vigencia_fim?: string | null
  /** Contrato que rege o convênio (supabase/hospedagem-contrato.sql). */
  contrato_id?: string | null
  // Demanda garantida (supabase/hospedagem-demanda-garantida.sql).
  /** "uso" (pagamento por uso) ou "garantida" (demanda garantida). */
  modalidade?: string | null
  quartos_por_dia_semana?: (number | null)[] | null
  regra_distribuicao?: string | null
  trava_ultimo_quarto?: boolean | null
  trava_dias_antes?: number | null
  trava_hora?: string | null
  max_noites?: number | null
  horario_checkin?: string | null
  cancelamento_horas?: number | null
  espera_prazo_horas?: number | null
  /** O que a fatura do mês da demanda garantida cobra (cobrancaDoMes). */
  cobranca_garantida?: string | null
  alocacao_versao?: number | null
  fila_processada_em?: string | null
  /** Telefone da recepção, para o associado (supabase/hospedagem-hotel-telefone.sql). */
  telefone?: string | null
}

/**
 * Contrato que rege o hotel conveniado — fonte da VIGÊNCIA (limita cupons) e do
 * CENTRO DE CUSTO (usado na ordem do faturamento). Null = hotel sem contrato
 * vinculado (não pode faturar nem emitir cupom).
 */
export type ContratoDoHotel = {
  id: string
  codigo: string | null
  objeto: string | null
  centroCustoId: string | null
  vigenciaInicio: string | null
  vigenciaTermino: string | null
  vigente: boolean
}

/**
 * Fora de requisição (fila da hospedagem no tick), passe `client` e `tenantId`.
 * Leitura que falha devolve null (sem contrato), como sempre. Quem precisa
 * distinguir a falha de "sem contrato" passa `estrito`: aí a falha lança
 * (falta de tabela ou coluna segue como null). É o caso do menu do portal
 * (secoesSemOferta), que na dúvida mantém a Hospedagem à vista.
 */
export async function contratoDoHotel(
  hotelId: string,
  amb: { client?: SupabaseClient; tenantId?: string; estrito?: boolean } = {}
): Promise<ContratoDoHotel | null> {
  const admin = amb.client ?? (await createAdminClient())
  const emp = amb.tenantId ?? (await tenantAtual())
  const { data: h, error: erroHotel } = await admin
    .from("hospedagem_hotel")
    .select("contrato_id")
    .eq("id", hotelId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (erroHotel && amb.estrito && !esquemaAusente(erroHotel)) {
    throw new Error(`Falha ao ler o contrato do hotel: ${mensagemErro(erroHotel)}`)
  }
  const contratoId = h?.contrato_id ? String(h.contrato_id) : null
  if (!contratoId) return null

  const { data: c, error: erroContrato } = await admin
    .from("contratos")
    .select("id, codigo, objeto, centro_custo_id, vigencia_inicio, vigencia_termino")
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (erroContrato && amb.estrito && !esquemaAusente(erroContrato)) {
    throw new Error(`Falha ao ler o contrato do hotel: ${mensagemErro(erroContrato)}`)
  }
  if (!c) return null

  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())
  const inicio = c.vigencia_inicio ? String(c.vigencia_inicio).slice(0, 10) : null
  const termino = c.vigencia_termino ? String(c.vigencia_termino).slice(0, 10) : null
  const vigente =
    (inicio === null || hoje >= inicio) && (termino === null || hoje <= termino)

  return {
    id: String(c.id),
    codigo: c.codigo ? String(c.codigo) : null,
    objeto: c.objeto ? String(c.objeto) : null,
    centroCustoId: c.centro_custo_id ? String(c.centro_custo_id) : null,
    vigenciaInicio: inicio,
    vigenciaTermino: termino,
    vigente,
  }
}

export type Tarifa = {
  id: string
  hotel_id: string | null
  pessoas_por_quarto: number | null
  custo_por_filiado: number | null
  custo_entidade: number | null
  created_at: string | null
}

export type Cupom = {
  id: string
  check_in: string | null
  sexo: string | null
  cancelado: boolean | null
  compareceu: boolean | null
  aceita_quarto_coletivo: boolean | null
  /** custo_por_filiado da tarifa aplicada quando a reserva é efetivada. */
  tarifa_hospede: number | null
  servico_id: string | null
  filiado_id: string | null
  hotel_id: string | null
  created_at: string | null
  /** Reserva de hotel de demanda garantida (não passa por "aguardando reserva"). */
  reserva_garantida?: boolean | null
  check_out?: string | null
  quarto?: number | null
  /** Feito pelo hotel na hora, sem o portal (supabase/hospedagem-cupom-emergencial.sql). */
  emergencial?: boolean | null
  emergencial_motivo?: string | null
}

export type CupomLinha = Cupom & {
  filiadoNome: string | null
  filiadoCpf: string | null
  hotelNome: string | null
  servicoCodigo: string | null
}

export type Servico = {
  id: string
  codigo: string | null
  checkin_date: string | null
  checkout_date: string | null
  sexo: string | null
  coletivo: boolean | null
  finalizado: boolean | null
  quant_ocupantes: number | null
  /** custo_entidade (por quarto) da tarifa aplicada na efetivação. */
  custo_entidade: number | null
  /** Caminho (bucket 'hospedagem') do relatório/extrato assinado pelos hóspedes. */
  relatorio: string | null
  fatura_id: string | null
  hotel_id: string | null
  created_at: string | null
}

export type ServicoLinha = Servico & {
  hotelNome: string | null
  cuponsVinculados: number
  /** Hóspedes com comparecimento registrado — condição de faturamento. */
  comparecidos: number
  faturaCodigo: string | null
}

/** Checkout já passou e o hotel não subiu o relatório/extrato assinado. */
export function relatorioPendente(
  s: Pick<Servico, "checkout_date" | "relatorio">,
  hoje: string
): boolean {
  return !!s.checkout_date && s.checkout_date < hoje && !s.relatorio
}

export type SituacaoCupom = "aguardando" | "reservado" | "cancelado"

/** Situação derivada: cancelado > reservado (vinculado a serviço) > aguardando. */
export function situacaoCupom(c: Pick<Cupom, "cancelado" | "servico_id">): SituacaoCupom {
  if (c.cancelado === true) return "cancelado"
  if (c.servico_id) return "reservado"
  return "aguardando"
}

// "*" tolera as colunas novas de hospedagem-faturamento.sql antes do SQL rodar.
const HOTEL_CAMPOS = "*"
// "*" tolera as colunas da demanda garantida antes do SQL rodar.
const CUPOM_CAMPOS = "*"
const SERVICO_CAMPOS =
  "id, codigo, checkin_date, checkout_date, sexo, coletivo, finalizado, quant_ocupantes, custo_entidade, relatorio, fatura_id, hotel_id, created_at"

/** Leitura completa em lotes — paginação estável exige .order("id"). */
async function lerLotes<T>(
  consulta: (de: number, ate: number) => PromiseLike<{
    data: T[] | null
    error: { message: string } | null
  }>
): Promise<T[]> {
  const LOTE = 1000
  const linhas: T[] = []
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await consulta(de, de + LOTE - 1)
    if (error) throw new Error(`Falha na leitura de hospedagem: ${mensagemErro(error)}`)
    linhas.push(...(data ?? []))
    if (!data || data.length < LOTE) break
  }
  return linhas
}

// ── Hotéis e tarifas ───────────────────────────────────────────────────────

export async function listarHoteis(): Promise<Hotel[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("hospedagem_hotel")
    .select(HOTEL_CAMPOS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("nome", { ascending: true })
  if (error) throw new Error(`Falha ao listar hotéis: ${mensagemErro(error)}`)
  return data ?? []
}

export async function buscarHotel(id: string): Promise<Hotel | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("hospedagem_hotel")
    .select(HOTEL_CAMPOS)
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar hotel: ${mensagemErro(error)}`)
  return data
}

/** Tarifas de todos os hotéis (6 linhas no snapshot), agrupáveis por hotel_id. */
export async function listarTarifas(hotelId?: string): Promise<Tarifa[]> {
  const admin = await createAdminClient()
  let q = admin
    .from("hospedagem_tarifas")
    .select("id, hotel_id, pessoas_por_quarto, custo_por_filiado, custo_entidade, created_at")
    .order("pessoas_por_quarto", { ascending: true })
  if (hotelId) q = q.eq("hotel_id", hotelId)
  const { data, error } = await q
  if (error) throw new Error(`Falha ao listar tarifas: ${mensagemErro(error)}`)
  return data ?? []
}

// ── Cupons ─────────────────────────────────────────────────────────────────

/** Todos os cupons com nome do filiado, hotel e código do serviço resolvidos. */
export async function listarCupons(): Promise<CupomLinha[]> {
  const admin = await createAdminClient()
  const cupons = await lerLotes<Cupom>((de, ate) =>
    admin
      .from("hospedagem_cupom")
      .select(CUPOM_CAMPOS)
      .order("id", { ascending: true })
      .range(de, ate)
  )

  const [filiados, hoteis, servicos] = await Promise.all([
    nomesDeFiliados([...new Set(cupons.map((c) => c.filiado_id).filter((v): v is string => !!v))]),
    listarHoteis(),
    codigosDeServicos([...new Set(cupons.map((c) => c.servico_id).filter((v): v is string => !!v))]),
  ])
  const nomeHotel = new Map(hoteis.map((h) => [h.id, h.nome]))

  return cupons
    .map((c) => ({
      ...c,
      filiadoNome: c.filiado_id ? (filiados.get(c.filiado_id)?.nome ?? null) : null,
      filiadoCpf: c.filiado_id ? (filiados.get(c.filiado_id)?.cpf ?? null) : null,
      hotelNome: c.hotel_id ? (nomeHotel.get(c.hotel_id) ?? null) : null,
      servicoCodigo: c.servico_id ? (servicos.get(c.servico_id) ?? null) : null,
    }))
    .sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? ""))
}

/** Cupons aguardando reserva (sem serviço e não cancelados) de um hotel. */
export async function cuponsAguardando(hotelId?: string): Promise<CupomLinha[]> {
  const todos = await listarCupons()
  return todos
    .filter(
      (c) =>
        situacaoCupom(c) === "aguardando" &&
        c.reserva_garantida !== true &&
        (!hotelId || c.hotel_id === hotelId)
    )
    // Alimenta o dropdown "vincular cupom": por nome do hóspede.
    .sort((a, b) => (a.filiadoNome ?? "").localeCompare(b.filiadoNome ?? "", "pt-BR"))
}

async function nomesDeFiliados(
  ids: string[]
): Promise<Map<string, { nome: string | null; cpf: string | null }>> {
  const mapa = new Map<string, { nome: string | null; cpf: string | null }>()
  if (ids.length === 0) return mapa
  const admin = await createAdminClient()
  for (let de = 0; de < ids.length; de += 200) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, nome_completo, cpf")
      .in("id", ids.slice(de, de + 200))
    if (error) throw new Error(`Falha ao resolver filiados: ${mensagemErro(error)}`)
    for (const f of data ?? []) mapa.set(f.id, { nome: f.nome_completo, cpf: f.cpf })
  }
  return mapa
}

async function codigosDeServicos(ids: string[]): Promise<Map<string, string | null>> {
  const mapa = new Map<string, string | null>()
  if (ids.length === 0) return mapa
  const admin = await createAdminClient()
  for (let de = 0; de < ids.length; de += 200) {
    const { data, error } = await admin
      .from("hospedagem_servico")
      .select("id, codigo")
      .in("id", ids.slice(de, de + 200))
    if (error) throw new Error(`Falha ao resolver serviços: ${mensagemErro(error)}`)
    for (const s of data ?? []) mapa.set(s.id, s.codigo)
  }
  return mapa
}

// ── Serviços (reservas) ────────────────────────────────────────────────────

export async function listarServicos(): Promise<ServicoLinha[]> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const [servicos, hoteis, vinculos, faturas] = await Promise.all([
    lerLotes<Servico>((de, ate) =>
      admin
        .from("hospedagem_servico")
        .select(SERVICO_CAMPOS)
        .eq("emp_proprietaria_id", empId)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
    listarHoteis(),
    lerLotes<{ servico_id: string | null; compareceu: boolean | null }>((de, ate) =>
      admin
        .from("hospedagem_cupom")
        .select("servico_id, compareceu")
        .not("servico_id", "is", null)
        .order("id", { ascending: true })
        .range(de, ate)
    ),
    lerLotes<{ id: string; codigo: string | null }>((de, ate) =>
      admin
        .from("hospedagem_fatura")
        .select("id, codigo")
        .order("id", { ascending: true })
        .range(de, ate)
    ),
  ])

  const nomeHotel = new Map(hoteis.map((h) => [h.id, h.nome]))
  const codigoFatura = new Map(faturas.map((f) => [f.id, f.codigo]))
  const porServico = new Map<string, { total: number; comparecidos: number }>()
  for (const v of vinculos) {
    if (!v.servico_id) continue
    const atual = porServico.get(v.servico_id) ?? { total: 0, comparecidos: 0 }
    atual.total++
    if (v.compareceu === true) atual.comparecidos++
    porServico.set(v.servico_id, atual)
  }

  return servicos
    .map((s) => ({
      ...s,
      hotelNome: s.hotel_id ? (nomeHotel.get(s.hotel_id) ?? null) : null,
      cuponsVinculados: porServico.get(s.id)?.total ?? 0,
      comparecidos: porServico.get(s.id)?.comparecidos ?? 0,
      faturaCodigo: s.fatura_id ? (codigoFatura.get(s.fatura_id) ?? null) : null,
    }))
    .sort(
      (a, b) =>
        (b.checkin_date ?? "").localeCompare(a.checkin_date ?? "") ||
        (b.created_at ?? "").localeCompare(a.created_at ?? "")
    )
}

export async function buscarServico(
  id: string
): Promise<{ servico: Servico; hotel: Hotel | null; cupons: CupomLinha[] } | null> {
  const admin = await createAdminClient()
  const { data: servico, error } = await admin
    .from("hospedagem_servico")
    .select(SERVICO_CAMPOS)
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar serviço: ${mensagemErro(error)}`)
  if (!servico) return null

  const { data: cuponsBrutos, error: erroCupons } = await admin
    .from("hospedagem_cupom")
    .select(CUPOM_CAMPOS)
    .eq("servico_id", id)
    .order("created_at", { ascending: true })
  if (erroCupons) throw new Error(`Falha nos cupons do serviço: ${mensagemErro(erroCupons)}`)

  const cupons = cuponsBrutos ?? []
  const [filiados, hotel] = await Promise.all([
    nomesDeFiliados([...new Set(cupons.map((c) => c.filiado_id).filter((v): v is string => !!v))]),
    servico.hotel_id ? buscarHotel(servico.hotel_id) : Promise.resolve(null),
  ])

  return {
    servico,
    hotel,
    cupons: cupons.map((c) => ({
      ...c,
      filiadoNome: c.filiado_id ? (filiados.get(c.filiado_id)?.nome ?? null) : null,
      filiadoCpf: c.filiado_id ? (filiados.get(c.filiado_id)?.cpf ?? null) : null,
      hotelNome: hotel?.nome ?? null,
      servicoCodigo: servico.codigo,
    })),
  }
}

// ── Usuários do hotel (Porta 4) ────────────────────────────────────────────

export type UsuarioHotel = {
  id: string
  hotel_id: string
  email: string
  nome: string | null
  auth_user_id: string | null
  ativo: boolean
  created_at: string | null
  /** Por área da interface do hotel; null = acesso completo (supabase/hotel-permissoes.sql). */
  permissoes?: PermissoesHotel
}

/** PGRST205/42P01 = tabela ainda não criada (rodar supabase/hospedagem-hotel.sql). */
function tabelaAusente(erro: { code?: string } | null): boolean {
  return erro?.code === "PGRST205" || erro?.code === "42P01"
}

export async function usuariosDoHotel(
  hotelId: string
): Promise<{ disponivel: boolean; usuarios: UsuarioHotel[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("hospedagem_hotel_usuarios")
    // "*": a coluna `permissoes` (hotel-permissoes.sql) pode ainda não existir.
    .select("*")
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: true })
  if (error) {
    if (tabelaAusente(error)) return { disponivel: false, usuarios: [] }
    throw new Error(`Falha ao listar usuários do hotel: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    usuarios: (data ?? []).map((u) => ({ ...u, permissoes: lerPermissoesHotel(u.permissoes) })),
  }
}

/**
 * Resolve a sessão do hotel: conta Auth → registro ativo em
 * hospedagem_hotel_usuarios → hotel. Busca por auth_user_id com fallback por
 * email (conta que já existia no Auth antes do convite) — nesse caso grava o
 * auth_user_id para as próximas.
 */
export async function usuarioHotelDaConta(
  authUserId: string,
  email: string | null
): Promise<{ usuarioHotel: UsuarioHotel; hotel: Hotel } | null> {
  const admin = await createAdminClient()
  // "*": a coluna `permissoes` (hotel-permissoes.sql) pode ainda não existir.
  const campos = "*"

  const porAuth = await admin
    .from("hospedagem_hotel_usuarios")
    .select(campos)
    .eq("auth_user_id", authUserId)
    .eq("ativo", true)
    .maybeSingle()
  if (porAuth.error && !tabelaAusente(porAuth.error)) {
    throw new Error(`Falha na sessão do hotel: ${mensagemErro(porAuth.error)}`)
  }

  let usuarioHotel = porAuth.data ?? null
  if (!usuarioHotel && email) {
    const porEmail = await admin
      .from("hospedagem_hotel_usuarios")
      .select(campos)
      .ilike("email", escaparLike(email))
      .is("auth_user_id", null)
      .eq("ativo", true)
      .maybeSingle()
    if (porEmail.data) {
      usuarioHotel = { ...porEmail.data, auth_user_id: authUserId }
      await admin
        .from("hospedagem_hotel_usuarios")
        .update({ auth_user_id: authUserId })
        .eq("id", porEmail.data.id)
    }
  }
  if (!usuarioHotel) return null

  const hotel = await buscarHotel(usuarioHotel.hotel_id)
  if (!hotel) return null
  return {
    usuarioHotel: { ...usuarioHotel, permissoes: lerPermissoesHotel(usuarioHotel.permissoes) },
    hotel,
  }
}

// ── Efetivação de reserva (regras compartilhadas painel/hotel) ─────────────

/** Código da reserva no padrão legado AAAA.MMDD.HHMM.SSNN (horário de SP). */
export function gerarCodigoServico(): string {
  const partes = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(new Date())
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? "00"
  const aleatorio = String(Math.floor(Math.random() * 100)).padStart(2, "0")
  return `${p("year")}.${p("month")}${p("day")}.${p("hour")}${p("minute")}.${p("second")}${aleatorio}`
}

/** Lê e valida os campos comuns do formulário de nova reserva. */
export function lerCamposReserva(formData: FormData):
  | { erro: string }
  | { checkin: string; checkout: string; coletivo: boolean; cupons: string[] } {
  const checkin = String(formData.get("checkin_date") ?? "")
  const checkout = String(formData.get("checkout_date") ?? "")
  const coletivo = formData.get("coletivo") === "on"
  const cupons = formData.getAll("cupons").map(String).filter(Boolean)

  const dataValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v)
  if (!dataValida(checkin) || !dataValida(checkout)) {
    return { erro: "Informe as datas de check-in e check-out." }
  }
  if (checkout <= checkin) {
    return { erro: "O check-out precisa ser depois do check-in." }
  }
  if (cupons.length === 0) {
    return { erro: "Selecione pelo menos um cupom para a reserva." }
  }
  if (coletivo && cupons.length < 2) {
    return { erro: "Quarto coletivo precisa de pelo menos dois hóspedes." }
  }
  return { checkin, checkout, coletivo, cupons }
}

/** Tarifa acordada do hotel para N pessoas por quarto. */
export async function tarifaParaOcupacao(
  hotelId: string,
  ocupantes: number
): Promise<Tarifa | null> {
  const tarifas = await listarTarifas(hotelId)
  return tarifas.find((t) => t.pessoas_por_quarto === ocupantes) ?? null
}

export type NovaReserva = {
  hotelId: string
  checkin: string
  checkout: string
  coletivo: boolean
  cupomIds: string[]
}

/**
 * Cria o serviço (reserva) a partir de cupons aguardando, aplicando as
 * regras do convênio:
 *  - todos os cupons precisam estar aguardando (sem serviço, não cancelados)
 *    e ser do hotel da reserva;
 *  - quarto COLETIVO: todos os hóspedes do mesmo sexo (informado) e todos
 *    tendo aceitado quarto coletivo no cupom;
 *  - o preço registrado é a tarifa acordada para a QUANTIDADE efetiva de
 *    pessoas no quarto: `custo_entidade` no serviço (por quarto) e
 *    `tarifa_hospede` em cada cupom (custo_por_filiado da tarifa).
 */
export async function efetivarReserva(
  reserva: NovaReserva
): Promise<{ id: string } | { erro: string }> {
  const { hotelId, checkin, checkout, coletivo, cupomIds } = reserva
  const admin = await createAdminClient()

  const { data: cupons, error: erroCupons } = await admin
    .from("hospedagem_cupom")
    .select("id, sexo, aceita_quarto_coletivo, filiado_id")
    .in("id", cupomIds)
    .eq("hotel_id", hotelId)
    .eq("cancelado", false)
    .is("servico_id", null)
  if (erroCupons) return { erro: `Falha ao conferir cupons: ${mensagemErro(erroCupons)}` }
  if ((cupons ?? []).length !== cupomIds.length) {
    return {
      erro: "Um ou mais cupons selecionados já foram reservados, cancelados ou são de outro hotel — recarregue a página e tente de novo.",
    }
  }

  const erroComposicao = validarComposicaoColetiva(coletivo, cupons ?? [])
  if (erroComposicao) return { erro: erroComposicao }

  const ocupantes = cupomIds.length
  const tarifa = await tarifaParaOcupacao(hotelId, ocupantes)
  if (!tarifa) {
    return {
      erro: `Não há tarifa acordada para ${ocupantes} pessoa${ocupantes === 1 ? "" : "s"} por quarto neste hotel — confira as tarifas cadastradas.`,
    }
  }

  // Sexo do serviço: o do grupo quando é uniforme (obrigatório no coletivo).
  const sexos = new Set((cupons ?? []).map((c) => c.sexo).filter(Boolean))
  const sexo = sexos.size === 1 ? [...sexos][0] : null

  const { data: servico, error } = await admin
    .from("hospedagem_servico")
    .insert({
      codigo: gerarCodigoServico(),
      checkin_date: checkin,
      checkout_date: checkout,
      sexo,
      coletivo,
      finalizado: false,
      quant_ocupantes: ocupantes,
      custo_entidade: tarifa.custo_entidade,
      hotel_id: hotelId,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id, codigo")
    .single()
  if (error || !servico) {
    return { erro: `Não foi possível criar a reserva: ${mensagemErro(error)}` }
  }

  const { error: erroVinculo } = await admin
    .from("hospedagem_cupom")
    .update({ servico_id: servico.id, tarifa_hospede: tarifa.custo_por_filiado })
    .in("id", cupomIds)
  if (erroVinculo) {
    return {
      erro: `Reserva criada, mas falhou o vínculo dos cupons: ${mensagemErro(erroVinculo)}`,
    }
  }

  // Cada hóspede fica sabendo que o hotel reservou (achado A40) — antes, só
  // quem entrava numa reserva já aberta (vincularCupomAReserva) era avisado.
  const filiadoIds = [
    ...new Set((cupons ?? []).map((c) => texto(c.filiado_id)).filter((v): v is string => !!v)),
  ]
  if (filiadoIds.length > 0) {
    try {
      const [{ data: pessoas }, hotel] = await Promise.all([
        admin.from("filiacoes").select("cpf, nome_completo").in("id", filiadoIds),
        buscarHotel(hotelId),
      ])
      for (const f of pessoas ?? []) {
        const cpf = texto(f.cpf)
        if (!cpf) continue
        await avisarCupomReservado({
          cpf,
          nome: texto(f.nome_completo),
          hotelNome: hotel?.nome ?? null,
          checkIn: checkin,
          checkOut: checkout,
          codigo: texto(servico.codigo),
          tarifa: tarifa.custo_por_filiado,
        })
      }
    } catch (e) {
      console.error("aviso da reserva efetivada:", e)
    }
  }

  return { id: servico.id }
}

/**
 * Avisa o dono do cupom que o hotel o reservou (sino + e-mail pela
 * preferência): datas da reserva, código e a parte dele — a tarifa que
 * acabou de ser gravada (achados A39/A40). Uma vez por texto (`umaVez`); um
 * aviso que falha nunca desfaz a reserva.
 */
async function avisarCupomReservado(p: {
  cpf: string
  nome: string | null
  hotelNome: string | null
  checkIn: string | null
  checkOut: string | null
  codigo: string | null
  tarifa: number | null
}): Promise<void> {
  const datas = p.checkIn
    ? `: check-in em ${formatarData(p.checkIn)}${p.checkOut ? ` e check-out em ${formatarData(p.checkOut)}` : ""}`
    : ""
  const codigo = p.codigo ? ` (reserva ${p.codigo})` : ""
  const parte = p.tarifa !== null ? ` Sua parte, paga no hotel na entrada: ${formatarMoeda(p.tarifa)}.` : ""
  try {
    await avisarFiliado({
      cpf: p.cpf,
      nome: p.nome,
      evento: "hospedagem",
      assunto: "Seu cupom de hospedagem foi reservado",
      texto: `O ${p.hotelNome ?? "hotel"} reservou o seu cupom${datas}${codigo}.${parte}`,
      link: "/portal/hospedagem",
      umaVez: true,
      // Hospedagem desabilitada no portal não desfaz a reserva: ela vale no
      // hotel, e a pessoa precisa saber.
      mesmoComParteDesabilitada: true,
    })
  } catch (e) {
    console.error("aviso do cupom reservado:", e)
  }
}

/**
 * Quem já está no quarto manda na regra de dividir: **só dá para acrescentar
 * hóspede se TODOS os que já estão lá aceitaram quarto coletivo no cupom**.
 * Quem não aceitou fica sozinho, mesmo que o quarto comporte mais gente e mesmo
 * que a reserva esteja marcada como coletiva.
 *
 * Quarto vazio não tem dono: o primeiro hóspede pode ser qualquer um (é ele
 * quem define o quarto).
 */
export function podeDividirQuarto(
  jaAlocados: Pick<Cupom, "sexo" | "aceita_quarto_coletivo">[]
): { pode: boolean; motivo: string | null; sexo: string | null } {
  if (jaAlocados.length === 0) return { pode: true, motivo: null, sexo: null }
  if (jaAlocados.some((c) => c.aceita_quarto_coletivo !== true)) {
    return {
      pode: false,
      motivo:
        jaAlocados.length === 1
          ? "O hóspede desta reserva não aceitou dividir o quarto — ela fica só com ele."
          : "Há hóspede nesta reserva que não aceitou dividir o quarto.",
      sexo: null,
    }
  }
  const sexos = [...new Set(jaAlocados.map((c) => texto(c.sexo)))]
  if (!sexos[0] || sexos.length > 1) {
    return {
      pode: false,
      motivo: !sexos[0]
        ? "O cupom de quem está na reserva não tem o sexo informado — sem isso não dá para dividir o quarto."
        : "Os hóspedes desta reserva não têm o mesmo sexo informado no cupom.",
      sexo: null,
    }
  }
  return { pode: true, motivo: null, sexo: sexos[0] }
}

/**
 * Cupons que podem entrar NESTA reserva: aguardando, do mesmo hotel e — quando
 * já há gente no quarto — só de quem também aceitou quarto coletivo e é do
 * mesmo sexo. Em ordem alfabética, que é como o dropdown pergunta pelo nome.
 */
export async function cuponsParaVincular(
  servicoId: string,
  hotelId: string,
  jaAlocados: Pick<Cupom, "sexo" | "aceita_quarto_coletivo">[]
): Promise<{ pode: boolean; motivo: string | null; cupons: CupomLinha[] }> {
  void servicoId
  const divisao = podeDividirQuarto(jaAlocados)
  if (!divisao.pode) return { pode: false, motivo: divisao.motivo, cupons: [] }

  const disponiveis = await cuponsAguardando(hotelId)
  // Quarto vazio: qualquer cupom serve. Com gente dentro, só quem divide.
  const cupons =
    jaAlocados.length === 0
      ? disponiveis
      : disponiveis.filter(
          (c) => c.aceita_quarto_coletivo === true && texto(c.sexo) === divisao.sexo
        )
  return { pode: true, motivo: null, cupons }
}

/**
 * Regra do quarto coletivo: só pessoas do MESMO sexo (informado no cupom) e
 * que aceitaram quarto coletivo. Retorna a mensagem de erro ou null.
 */
export function validarComposicaoColetiva(
  coletivo: boolean,
  cupons: Pick<Cupom, "sexo" | "aceita_quarto_coletivo">[]
): string | null {
  if (!coletivo) return null
  if (cupons.some((c) => c.aceita_quarto_coletivo !== true)) {
    return "Quarto coletivo só com hóspedes que aceitaram quarto coletivo no cupom."
  }
  const sexos = new Set(cupons.map((c) => c.sexo))
  if (sexos.has(null) || sexos.has("")) {
    return "Quarto coletivo exige o sexo informado em todos os cupons."
  }
  if (sexos.size > 1) {
    return "Quarto coletivo só com hóspedes do mesmo sexo."
  }
  return null
}

/**
 * Reaplica contagem e tarifa após vincular/desvincular cupons: atualiza
 * quant_ocupantes, custo_entidade e tarifa_hospede dos cupons vinculados.
 * Sem tarifa acordada para a nova contagem, os valores ficam nulos (o
 * bloqueio preventivo é feito por quem vincula).
 */
export async function reaplicarTarifaDaReserva(servicoId: string): Promise<void> {
  const admin = await createAdminClient()
  const [{ data: servico }, { data: cupons }] = await Promise.all([
    admin
      .from("hospedagem_servico")
      .select("id, hotel_id")
      .eq("id", servicoId)
      .maybeSingle(),
    admin.from("hospedagem_cupom").select("id").eq("servico_id", servicoId),
  ])
  if (!servico) return

  const ocupantes = (cupons ?? []).length
  const tarifa = servico.hotel_id
    ? await tarifaParaOcupacao(servico.hotel_id, ocupantes)
    : null

  await admin
    .from("hospedagem_servico")
    .update({
      quant_ocupantes: ocupantes,
      custo_entidade: tarifa?.custo_entidade ?? null,
    })
    .eq("id", servicoId)
  if (ocupantes > 0) {
    await admin
      .from("hospedagem_cupom")
      .update({ tarifa_hospede: tarifa?.custo_por_filiado ?? null })
      .eq("servico_id", servicoId)
  }
}

type Resultado = { ok: string } | { erro: string }

export const ERRO_RESERVA_FATURADA =
  "Esta reserva já foi faturada e não pode mais ser alterada. Se a fatura estiver errada, peça ao Financeiro para cancelar a ordem de pagamento dela."

/**
 * Reserva numa fatura viva (ordem não cancelada): hóspedes, comparecimento e
 * reabertura ficam travados — mexer mudaria o subsídio depois de cobrado.
 */
export async function reservaFaturada(servicoId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data: servico } = await admin
    .from("hospedagem_servico")
    .select("fatura_id")
    .eq("id", servicoId)
    .maybeSingle()
  const faturaId = texto(servico?.fatura_id)
  if (!faturaId) return false
  const { data: fatura } = await admin
    .from("hospedagem_fatura")
    .select("ordem_pagamento_id")
    .eq("id", faturaId)
    .maybeSingle()
  const ordemId = texto(fatura?.ordem_pagamento_id)
  if (!ordemId) return true
  const { data: ordem } = await admin
    .from("ordens_pagamento")
    .select("situacao")
    .eq("id", ordemId)
    .maybeSingle()
  return ordem?.situacao !== "Cancelada"
}

/**
 * Vincula um cupom aguardando a uma reserva aberta, revalidando composição
 * coletiva e tarifa para a nova ocupação. `restringirHotelId` limita a
 * operação a reservas do próprio hotel (interface do hotel).
 */
export async function vincularCupomAReserva(
  servicoId: string,
  cupomId: string,
  restringirHotelId?: string
): Promise<Resultado> {
  const admin = await createAdminClient()
  const { data: servico } = await admin
    .from("hospedagem_servico")
    .select("id, hotel_id, coletivo, finalizado, codigo, checkin_date, checkout_date")
    .eq("id", servicoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!servico || (restringirHotelId && servico.hotel_id !== restringirHotelId)) {
    return { erro: "Reserva não encontrada." }
  }
  if (servico.finalizado === true) {
    return { erro: "A reserva está finalizada — reabra antes de vincular cupons." }
  }
  if (await reservaFaturada(servicoId)) return { erro: ERRO_RESERVA_FATURADA }

  const [{ data: cupom }, { data: vinculados }] = await Promise.all([
    admin
      .from("hospedagem_cupom")
      .select("id, sexo, aceita_quarto_coletivo, filiado_id, check_in")
      .eq("id", cupomId)
      .eq("hotel_id", servico.hotel_id)
      .eq("cancelado", false)
      .is("servico_id", null)
      .maybeSingle(),
    admin
      .from("hospedagem_cupom")
      .select("id, sexo, aceita_quarto_coletivo")
      .eq("servico_id", servicoId),
  ])
  if (!cupom) {
    return { erro: "O cupom já foi reservado, cancelado ou é de outro hotel." }
  }

  // Dividir quarto depende de quem JÁ está nele: se o hóspede alocado não
  // aceitou dividir, a reserva fica só com ele — venha de onde vier o pedido.
  const divisao = podeDividirQuarto(vinculados ?? [])
  if (!divisao.pode) return { erro: divisao.motivo ?? "Esta reserva não aceita outro hóspede." }
  if (divisao.sexo) {
    if (cupom.aceita_quarto_coletivo !== true) {
      return { erro: "Este cupom não aceitou quarto coletivo — só entra num quarto sozinho." }
    }
    if (texto(cupom.sexo) !== divisao.sexo) {
      return { erro: "Quarto dividido só com hóspedes do mesmo sexo." }
    }
  }

  const composicao = [...(vinculados ?? []), cupom]
  const erroComposicao = validarComposicaoColetiva(
    servico.coletivo === true,
    composicao
  )
  if (erroComposicao) return { erro: erroComposicao }

  const tarifa = await tarifaParaOcupacao(servico.hotel_id!, composicao.length)
  if (!tarifa) {
    return {
      erro: `Não há tarifa acordada para ${composicao.length} pessoas por quarto neste hotel.`,
    }
  }

  const { error, count } = await admin
    .from("hospedagem_cupom")
    .update({ servico_id: servicoId }, { count: "exact" })
    .eq("id", cupomId)
    .is("servico_id", null)
  if (error) return { erro: `Não foi possível vincular: ${mensagemErro(error)}` }
  if (count === 0) {
    return { erro: "O cupom acabou de ser reservado em outra tela — recarregue." }
  }

  await reaplicarTarifaDaReserva(servicoId)

  // O filiado fica sabendo que o hotel reservou (sino + e-mail por preferência).
  if (cupom.filiado_id) {
    const [{ data: f }, hotel] = await Promise.all([
      admin.from("filiacoes").select("cpf, nome_completo").eq("id", cupom.filiado_id as string).maybeSingle(),
      buscarHotel(servico.hotel_id as string),
    ])
    const cpf = texto(f?.cpf)
    if (cpf) {
      // As datas da RESERVA (o hotel pode ter ajustado o check-in previsto).
      await avisarCupomReservado({
        cpf,
        nome: texto(f?.nome_completo),
        hotelNome: hotel?.nome ?? null,
        checkIn: texto(servico.checkin_date) ?? texto(cupom.check_in),
        checkOut: texto(servico.checkout_date),
        codigo: texto(servico.codigo),
        tarifa: tarifa.custo_por_filiado,
      })
    }
    void emitirEvento("cupom.reservado", { cupomId, servicoId, hotelId: servico.hotel_id, hotel: hotel?.nome ?? null, filiacaoId: cupom.filiado_id, nome: texto(f?.nome_completo), cpf, checkIn: texto(cupom.check_in) })
  }
  return { ok: "Cupom vinculado." }
}

export async function desvincularCupomDaReserva(
  servicoId: string,
  cupomId: string,
  restringirHotelId?: string
): Promise<Resultado> {
  const admin = await createAdminClient()
  if (restringirHotelId) {
    const { data: servico } = await admin
      .from("hospedagem_servico")
      .select("id, hotel_id")
      .eq("id", servicoId)
      .maybeSingle()
    if (!servico || servico.hotel_id !== restringirHotelId) {
      return { erro: "Reserva não encontrada." }
    }
  }
  if (await reservaFaturada(servicoId)) return { erro: ERRO_RESERVA_FATURADA }

  const { data: desfeitos, error } = await admin
    .from("hospedagem_cupom")
    .update({ servico_id: null, tarifa_hospede: null })
    .eq("id", cupomId)
    .eq("servico_id", servicoId)
    .select("filiado_id, hotel_id, check_in")
  if (error) return { erro: `Não foi possível desvincular: ${mensagemErro(error)}` }
  if (!desfeitos?.length) return { erro: "Cupom não está vinculado a esta reserva." }

  await reaplicarTarifaDaReserva(servicoId)

  // O filiado fica sabendo que a reserva foi desfeita, como soube quando o
  // hotel reservou (sino + e-mail por preferência; achado A21). Check-in já
  // passado (fuso de São Paulo) é acerto de cadastro — "voltou a aguardar"
  // não faria sentido. O aviso nunca derruba o que já foi gravado.
  const desfeito = desfeitos[0]
  const dia = texto(desfeito.check_in)?.slice(0, 10) ?? null
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  if (desfeito.filiado_id && (!dia || dia >= hoje)) {
    try {
      const [{ data: f }, hotel] = await Promise.all([
        admin.from("filiacoes").select("cpf, nome_completo").eq("id", desfeito.filiado_id as string).maybeSingle(),
        buscarHotel(desfeito.hotel_id as string),
      ])
      const cpf = texto(f?.cpf)
      if (cpf) {
        const quando = dia ? ` para o check-in de ${dia.slice(8, 10)}/${dia.slice(5, 7)}/${dia.slice(0, 4)}` : ""
        const nomeHotel = hotel?.nome ?? "hotel"
        await avisarFiliado({
          cpf,
          nome: texto(f?.nome_completo),
          evento: "hospedagem",
          assunto: "A reserva do seu cupom de hospedagem foi desfeita",
          texto: restringirHotelId
            ? `O ${nomeHotel} desfez a reserva do seu cupom${quando}. O cupom voltou a aguardar reserva do hotel.`
            : `A reserva do seu cupom no ${nomeHotel}${quando} foi desfeita. O cupom voltou a aguardar reserva do hotel.`,
          link: "/portal/hospedagem",
          // A viagem da pessoa muda no hotel mesmo com a Hospedagem
          // desabilitada no portal: ela precisa saber.
          mesmoComParteDesabilitada: true,
        })
      }
    } catch (e) {
      console.error("aviso da reserva desfeita:", e)
    }
  }
  return { ok: "Cupom desvinculado — voltou a aguardar reserva." }
}

export async function registrarComparecimento(
  cupomId: string,
  compareceu: boolean,
  restringirHotelId?: string
): Promise<Resultado> {
  const admin = await createAdminClient()
  const { data: doCupom } = await admin
    .from("hospedagem_cupom")
    .select("servico_id")
    .eq("id", cupomId)
    .maybeSingle()
  const servicoDoCupom = texto(doCupom?.servico_id)
  if (servicoDoCupom && (await reservaFaturada(servicoDoCupom))) {
    return { erro: ERRO_RESERVA_FATURADA }
  }
  let q = admin
    .from("hospedagem_cupom")
    .update({ compareceu }, { count: "exact" })
    .eq("id", cupomId)
  if (restringirHotelId) q = q.eq("hotel_id", restringirHotelId)
  const { error, count } = await q
  if (error) return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Cupom não encontrado." }
  return { ok: "Comparecimento registrado." }
}

export async function definirReservaFinalizada(
  servicoId: string,
  finalizado: boolean,
  restringirHotelId?: string
): Promise<Resultado> {
  // Finalizar uma reserva faturada não muda valor; reabrir é que destrava edição.
  if (!finalizado && (await reservaFaturada(servicoId))) return { erro: ERRO_RESERVA_FATURADA }
  const admin = await createAdminClient()
  let q = admin
    .from("hospedagem_servico")
    .update({ finalizado }, { count: "exact" })
    .eq("id", servicoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (restringirHotelId) q = q.eq("hotel_id", restringirHotelId)
  const { error, count } = await q
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Reserva não encontrada." }
  return { ok: finalizado ? "Reserva finalizada." : "Reserva reaberta." }
}

// ── Dados bancários do hotel ───────────────────────────────────────────────

export type ContaHotel = {
  id: string
  hotel_id: string
  tipo: "pix" | "deposito"
  titular: string | null
  documento: string | null
  banco: string | null
  agencia: string | null
  conta: string | null
  chave_pix: string | null
  /** Tipo da chave (TIPOS_CHAVE_PIX); antes de 17/11/2026, deduzido pelo formato. */
  chave_pix_tipo?: string | null
  ativo: boolean
  created_at: string | null
}

/** Resumo de uma conta para descrição da ordem/exibição. */
export function descreverConta(c: ContaHotel): string {
  if (c.tipo === "pix") {
    const partes = [
      `Pix — chave ${c.chave_pix_tipo ? `${c.chave_pix_tipo} ` : ""}${c.chave_pix ?? "(sem chave)"}`,
      c.titular,
      c.banco,
    ].filter(Boolean)
    return partes.join(" · ")
  }
  const partes = [
    `TED — ${c.banco ?? "banco não informado"}`,
    c.agencia ? `ag. ${c.agencia}` : null,
    c.conta ? `conta ${c.conta}` : null,
    c.titular,
    c.documento,
  ].filter(Boolean)
  return partes.join(" · ")
}

export async function contasDoHotel(
  hotelId: string
): Promise<{ disponivel: boolean; contas: ContaHotel[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("hospedagem_hotel_contas")
    .select("*")
    .eq("hotel_id", hotelId)
    .order("created_at", { ascending: true })
  if (error) {
    if (tabelaAusente(error)) return { disponivel: false, contas: [] }
    throw new Error(`Falha ao listar contas do hotel: ${mensagemErro(error)}`)
  }
  const contas = ((data ?? []) as ContaHotel[]).sort((a, b) =>
    `${a.titular ?? ""} ${a.banco ?? ""}`.localeCompare(
      `${b.titular ?? ""} ${b.banco ?? ""}`,
      "pt-BR"
    )
  )
  return { disponivel: true, contas }
}

// ── Faturamento ────────────────────────────────────────────────────────────

export type FaturaLinha = {
  id: string
  codigo: string | null
  /** Caminho da DANFE no bucket 'hospedagem' (ou URL legada). */
  nota_fiscal: string | null
  hotel_id: string | null
  ordem_pagamento_id: string | null
  created_at: string | null
  hotelNome: string | null
  servicos: number
  /** Soma dos subsídios (custo_entidade) dos serviços da fatura. */
  valorTotal: number
  ordemSituacao: string | null
  ordemVencimento: string | null
  ordemForma: string | null
  /** Fechada quando a ordem foi paga ou cancelada. */
  aberta: boolean
  /** Mês (AAAA-MM-01) da fatura da demanda garantida; null na de reservas. */
  garantida_mes?: string | null
}

export async function listarFaturas(hotelId?: string): Promise<FaturaLinha[]> {
  const admin = await createAdminClient()
  type FaturaBruta = Pick<
    FaturaLinha,
    "id" | "codigo" | "nota_fiscal" | "hotel_id" | "ordem_pagamento_id" | "created_at"
  > & {
    garantida_mes?: string | null
    garantida_valor?: number | string | null
    garantida_detalhe?: { linhas?: { quartos?: number }[] } | null
  }
  // PostgREST corta em 1.000 linhas: faturas, serviços (somados por fatura)
  // e ordens vêm em lotes; os .in() vão em fatias de 200 ids.
  let faturas: FaturaBruta[]
  try {
    faturas = await lerEmLotes<FaturaBruta>((de, ate) => {
      let q = admin
        .from("hospedagem_fatura")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id")
      if (hotelId) q = q.eq("hotel_id", hotelId)
      return q.range(de, ate)
    })
  } catch (e) {
    throw new Error(`Falha ao listar faturas: ${mensagemErro(e)}`)
  }
  if (faturas.length === 0) return []

  const ids = faturas.map((f) => f.id)
  const ordemIds = faturas
    .map((f) => f.ordem_pagamento_id)
    .filter((v): v is string => !!v)

  type ServicoBruto = { fatura_id: string | null; custo_entidade: number | null }
  const lerServicos = async (): Promise<ServicoBruto[]> => {
    const linhas: ServicoBruto[] = []
    for (let i = 0; i < ids.length; i += 200) {
      const fatia = ids.slice(i, i + 200)
      linhas.push(
        ...(await lerEmLotes<ServicoBruto>((de, ate) =>
          admin
            .from("hospedagem_servico")
            .select("id, fatura_id, custo_entidade")
            .in("fatura_id", fatia)
            .order("id")
            .range(de, ate)
        ))
      )
    }
    return linhas
  }
  type OrdemBruta = {
    id: string
    situacao: string | null
    vencimento: string | null
    forma_pagamento: string | null
  }
  const lerOrdens = async (): Promise<OrdemBruta[]> => {
    const linhas: OrdemBruta[] = []
    for (let i = 0; i < ordemIds.length; i += 200) {
      const { data } = await admin
        .from("ordens_pagamento")
        .select("id, situacao, vencimento, forma_pagamento")
        .in("id", ordemIds.slice(i, i + 200))
      linhas.push(...((data ?? []) as OrdemBruta[]))
    }
    return linhas
  }

  const [hoteis, servicos, ordensLidas] = await Promise.all([
    listarHoteis(),
    lerServicos().catch((e: Error) => {
      throw new Error(`Falha nos serviços das faturas: ${mensagemErro(e)}`)
    }),
    lerOrdens(),
  ])

  const nomeHotel = new Map(hoteis.map((h) => [h.id, h.nome]))
  const porFatura = new Map<string, { n: number; total: number }>()
  for (const s of servicos) {
    if (!s.fatura_id) continue
    const atual = porFatura.get(s.fatura_id) ?? { n: 0, total: 0 }
    atual.n++
    atual.total += s.custo_entidade ?? 0
    porFatura.set(s.fatura_id, atual)
  }
  const ordens = new Map(
    ordensLidas.map((o) => [
      o.id,
      {
        situacao: o.situacao as string | null,
        vencimento: o.vencimento as string | null,
        forma: o.forma_pagamento as string | null,
      },
    ])
  )

  return faturas.map((f) => {
    const ordem = f.ordem_pagamento_id ? ordens.get(f.ordem_pagamento_id) : null
    return {
      ...f,
      hotelNome: f.hotel_id ? (nomeHotel.get(f.hotel_id) ?? null) : null,
      // Fatura da demanda garantida: sem reservas; conta os quartos-noite e
      // usa o valor gravado na emissão.
      servicos:
        f.garantida_mes
          ? (f.garantida_detalhe?.linhas ?? []).reduce((s, l) => s + (l.quartos ?? 0), 0)
          : (porFatura.get(f.id)?.n ?? 0),
      valorTotal:
        f.garantida_mes && f.garantida_valor !== null && f.garantida_valor !== undefined
          ? Number(f.garantida_valor)
          : (porFatura.get(f.id)?.total ?? 0),
      ordemSituacao: ordem?.situacao ?? null,
      ordemVencimento: ordem?.vencimento ?? null,
      ordemForma: ordem?.forma ?? null,
      aberta: ordem?.situacao !== "Paga" && ordem?.situacao !== "Cancelada",
    }
  })
}

/** Vencimento mínimo da fatura: hoje (São Paulo) + carência de 4 dias. */
export function vencimentoMinimoFatura(): string {
  const hoje = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
  }).format(new Date())
  const d = new Date(`${hoje}T12:00:00-03:00`)
  d.setDate(d.getDate() + 4)
  return d.toISOString().slice(0, 10)
}

/**
 * Serviços faturáveis do hotel: cupom de filiado vinculado com COMPARECIMENTO
 * registrado (preenchido pelo hotel), tarifa aplicada (custo_entidade) e
 * ainda sem fatura. Se o hotel exige o relatório/extrato assinado
 * (configuração), só entra serviço com relatório enviado.
 *
 * Serviço de fatura cuja ordem foi CANCELADA volta a ser faturável: a ordem
 * não será paga, e sem isso o serviço ficava preso numa fatura morta. Ao
 * faturar de novo, o vínculo passa para a fatura nova.
 */
export async function servicosFaturaveis(hotel: Hotel): Promise<ServicoLinha[]> {
  const [todos, faturas] = await Promise.all([listarServicos(), listarFaturas(hotel.id)])
  const faturasCanceladas = new Set(
    faturas.filter((f) => f.ordemSituacao === "Cancelada").map((f) => f.id)
  )
  return todos.filter(
    (s) =>
      s.hotel_id === hotel.id &&
      (!s.fatura_id || faturasCanceladas.has(s.fatura_id)) &&
      s.custo_entidade !== null &&
      s.comparecidos > 0 &&
      (hotel.exige_relatorio_para_faturar !== true || !!s.relatorio)
  )
}

export type NovaFatura = {
  hotel: Hotel
  servicoIds: string[]
  /** Caminho da DANFE já enviada ao bucket 'hospedagem'. */
  notaFiscalCaminho: string
  vencimento: string
  forma: "Pix" | "Pix (QR Code)" | "Depósito bancário (TED)" | "Boleto"
  /** Código copia-e-cola quando forma = Pix (QR Code). */
  pixCodigo: string | null
  /** Caminho do boleto (bucket 'comprovantes') quando forma = Boleto. */
  boletoCaminho: string | null
  /** Descrição da conta de recebimento (Pix/TED) para a ordem. */
  recebimento: string | null
  /** Conta de recebimento escolhida (Pix/TED): vira o dado bancário da ordem. */
  conta?: ContaHotel | null
}

/**
 * O dado bancário (dados_bancarios) da empresa do hotel para a conta de
 * recebimento escolhida (26/10/2026): a ordem Pix/TED precisa do destino
 * registrado (ordens-destino.ts) e a remessa lê de lá — as contas do hotel
 * ficam em hospedagem_hotel_contas. Reaproveita o dado igual; senão cadastra.
 */
async function dadoBancarioDoHotel(empresaId: string | null, c: ContaHotel): Promise<string | null> {
  if (!empresaId) return null
  const admin = await createAdminClient()
  // O documento do titular informado no cadastro da conta do hotel.
  const documento = lerDocumentoTitular(c.documento).documento
  const { data } = await admin.from("dados_bancarios").select("id, pix, banco, conta, titular_documento").eq("fornecedor_id", empresaId)
  const igual = ((data ?? []) as Record<string, unknown>[]).find((d) =>
    c.tipo === "pix" ? d.pix === c.chave_pix : d.conta === c.conta && d.banco === c.banco
  )
  if (igual) {
    if (documento && !igual.titular_documento) {
      await admin.from("dados_bancarios").update({ titular_documento: documento }).eq("id", String(igual.id))
    }
    return String(igual.id)
  }
  const { data: novo, error } = await admin
    .from("dados_bancarios")
    .insert({
      fornecedor_id: empresaId,
      favorecido: c.titular,
      ...(c.tipo === "pix"
        ? { pix: c.chave_pix, pix_tipo: normalizarTipoPix(c.chave_pix_tipo, c.chave_pix), prefere_pix: true }
        : { banco: c.banco, agencia: c.agencia, conta: c.conta }),
      titular_documento: documento,
    })
    .select("id")
    .single()
  if (error || !novo) {
    console.error("dadoBancarioDoHotel:", error?.message)
    return null
  }
  return String(novo.id)
}

/**
 * A ordem de pagamento (favorecido = empresa do hotel, "Em autorização", no
 * contrato do hotel) e a fatura ligada a ela. Comum à fatura de reservas
 * (faturarServicos) e à do mês da demanda garantida (faturarGarantida).
 */
export async function emitirOrdemEFatura(
  nova: Omit<NovaFatura, "servicoIds">,
  p: {
    total: number
    /** Ex.: "subsídio de 3 reservas". */
    resumo: string
    inicio: string | null | undefined
    fim: string | null | undefined
    /** Colunas a mais da fatura. */
    fatura?: Record<string, unknown>
  }
): Promise<{ fatura: { id: string }; codigo: string } | { erro: string }> {
  const { hotel } = nova
  const dataBr = (v: string | null | undefined) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? "")
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "—"
  }

  // A ordem do faturamento ENTRA no contrato do hotel: usa o contrato_id, o
  // centro de custo do contrato e cita o contrato na descrição.
  const contrato = await contratoDoHotel(hotel.id)
  if (!contrato) {
    return {
      erro: "Este hotel não tem contrato vinculado. Vincule um contrato ao hotel antes de faturar.",
    }
  }
  const refContrato = contrato.codigo
    ? `Contrato ${contrato.codigo}`
    : "contrato do convênio"

  const codigo = gerarCodigoServico()
  const descricao = [
    `Hospedagem — ${p.resumo} no ${hotel.nome ?? "hotel parceiro"}`,
    `(período ${dataBr(p.inicio)} a ${dataBr(p.fim)}).`,
    `Vinculado ao ${refContrato}${contrato.objeto ? ` — ${contrato.objeto}` : ""}.`,
    "Valores com impostos inclusos, conforme o acordo.",
    nova.recebimento ? `Recebimento: ${nova.recebimento}.` : null,
  ]
    .filter(Boolean)
    .join(" ")

  const admin = await createAdminClient()
  const dadosBancariosId = nova.conta ? await dadoBancarioDoHotel(hotel.empresa_id, nova.conta) : null
  const { data: ordem, error: erroOrdem } = await inserirOrdemVerificada({
      codigo,
      tipo: "Hospedagem",
      descricao,
      situacao: "Em autorização",
      // valor_inicial_cobranca = valor cobrado; valor_pago é preenchido no
      // registro do pagamento (CRUD na página da ordem).
      valor_inicial_cobranca: p.total,
      vencimento: nova.vencimento,
      forma_pagamento: nova.forma,
      pix_codigo: nova.pixCodigo,
      dados_bancarios_id: dadosBancariosId,
      arquivo_boleto: nova.boletoCaminho,
      beneficiario_fornecedor_id: hotel.empresa_id,
      contrato_id: contrato.id,
      centro_custo_despesa_id: contrato.centroCustoId,
      emp_proprietaria_id: await tenantAtual(),
    }, { notaFiscal: nova.notaFiscalCaminho })
  if (erroOrdem || !ordem) {
    return { erro: `Não foi possível gerar a ordem de pagamento: ${mensagemErro(erroOrdem)}` }
  }
  await registrarEvento(String(ordem.id), "criada", null, `Emitida pelo hotel ${hotel.nome ?? ""} no portal do parceiro.`.replace("  ", " "))

  const { data: fatura, error: erroFatura } = await admin
    .from("hospedagem_fatura")
    .insert({
      codigo,
      nota_fiscal: nova.notaFiscalCaminho,
      hotel_id: hotel.id,
      ordem_pagamento_id: ordem.id,
      ...(p.fatura ?? {}),
    })
    .select("id")
    .single()
  if (erroFatura || !fatura) {
    return { erro: `Ordem criada, mas a fatura falhou: ${mensagemErro(erroFatura)}` }
  }

  return { fatura: { id: String(fatura.id) }, codigo }
}

/**
 * Fecha o faturamento: valida os serviços, cria a ORDEM DE PAGAMENTO
 * (favorecido = empresa do hotel, situação "Em autorização") com a soma dos
 * subsídios — valores com impostos inclusos, conforme o acordo — e a FATURA
 * (DANFE + ordem), vinculando os serviços.
 */
export async function faturarServicos(
  nova: NovaFatura
): Promise<{ faturaId: string } | { erro: string }> {
  const { hotel, servicoIds } = nova
  if (servicoIds.length === 0) {
    return { erro: "Selecione pelo menos um serviço para faturar." }
  }

  const faturaveis = await servicosFaturaveis(hotel)
  const porId = new Map(faturaveis.map((s) => [s.id, s]))
  const selecionados = servicoIds.map((id) => porId.get(id))
  if (selecionados.some((s) => !s)) {
    return {
      erro: "Um ou mais serviços selecionados não estão mais faturáveis (já faturados ou sem comparecimento registrado) — recarregue a página.",
    }
  }
  const servicos = selecionados as ServicoLinha[]

  const total = servicos.reduce((acc, s) => acc + (s.custo_entidade ?? 0), 0)
  const inicio = servicos
    .map((s) => s.checkin_date)
    .filter(Boolean)
    .sort()[0]
  const fim = servicos
    .map((s) => s.checkout_date)
    .filter(Boolean)
    .sort()
    .at(-1)

  const emissao = await emitirOrdemEFatura(nova, {
    total,
    resumo: `subsídio de ${servicos.length} reserva${servicos.length === 1 ? "" : "s"}`,
    inicio,
    fim,
  })
  if ("erro" in emissao) return emissao
  const { fatura, codigo } = emissao
  const admin = await createAdminClient()

  const faturasMortas = [...new Set(servicos.map((s) => s.fatura_id).filter((v): v is string => !!v))]
  const { error: erroVinculo } = await admin
    .from("hospedagem_servico")
    .update({ fatura_id: fatura.id })
    .in("id", servicoIds)
  if (erroVinculo) {
    return {
      erro: `Fatura criada, mas falhou o vínculo dos serviços: ${mensagemErro(erroVinculo)}`,
    }
  }
  // Refaturou reserva de fatura cancelada: a fatura antiga fica SEM reservas
  // (as que sobraram voltam a ficar livres). É o que impede a ordem antiga de
  // voltar a valer e a mesma reserva ser paga duas vezes (ordens-ciclo).
  if (faturasMortas.length > 0) {
    const { error: erroSolta } = await admin
      .from("hospedagem_servico")
      .update({ fatura_id: null })
      .in("fatura_id", faturasMortas)
    const { data: antigas } = await admin
      .from("hospedagem_fatura")
      .select("ordem_pagamento_id")
      .in("id", faturasMortas)
    const idsOrdens = (antigas ?? []).map((f) => String(f.ordem_pagamento_id ?? "")).filter(Boolean)
    const { data: ordensAntigas, error: erroAntigas } = idsOrdens.length
      ? await admin.from("ordens_pagamento").select("situacao").in("id", idsOrdens)
      : { data: [], error: null }
    if (erroSolta || erroAntigas || (ordensAntigas ?? []).some((o) => o.situacao !== "Cancelada")) {
      return {
        erro: `A fatura ${codigo} foi criada, mas a ordem anterior destas reservas pode ter voltado a valer. Avise o Financeiro antes de qualquer pagamento, para cancelar uma das duas.`,
      }
    }
  }

  return { faturaId: fatura.id }
}

/** URL assinada (1h) de um arquivo do bucket 'hospedagem'; URLs http passam direto. */
export async function urlArquivoHospedagem(
  caminho: string | null
): Promise<string | null> {
  if (!caminho) return null
  if (/^(https?:)?\/\//.test(caminho)) {
    return caminho.startsWith("//") ? `https:${caminho}` : caminho
  }
  const admin = await createAdminClient()
  const { data } = await admin.storage
    .from("hospedagem")
    .createSignedUrl(caminho, 3600)
  return data?.signedUrl ?? null
}

// ── Visão geral ────────────────────────────────────────────────────────────

export type ResumoHospedagem = {
  hoteisAtivos: number
  cuponsAguardando: number
  reservasAbertas: number
  /** % de comparecimento entre cupons reservados com check-in já passado. */
  comparecimento: number | null
}

export async function resumoHospedagem(): Promise<ResumoHospedagem> {
  const [hoteis, cupons, servicos] = await Promise.all([
    listarHoteis(),
    listarCupons(),
    listarServicos(),
  ])
  const hoje = new Date().toISOString().slice(0, 10)

  const encerrados = cupons.filter(
    (c) => situacaoCupom(c) === "reservado" && c.check_in && c.check_in < hoje
  )
  const compareceram = encerrados.filter((c) => c.compareceu === true).length

  return {
    hoteisAtivos: hoteis.filter((h) => h.ativo !== false).length,
    cuponsAguardando: cupons.filter(
      (c) => situacaoCupom(c) === "aguardando" && c.reserva_garantida !== true
    ).length,
    reservasAbertas: servicos.filter(
      (s) => s.finalizado !== true && (s.checkout_date ?? "") >= hoje
    ).length,
    comparecimento:
      encerrados.length > 0
        ? Math.round((compareceram / encerrados.length) * 100)
        : null,
  }
}
