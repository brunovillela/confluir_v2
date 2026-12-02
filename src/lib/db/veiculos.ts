import "server-only"
import { inserirOrdemVerificada } from "@/lib/db/ordens-verificacao"
import { camposAutorizacaoInicial, motivoDispensaContrato, registrarEvento, usuarioDaTrilha } from "@/lib/db/ordens-ciclo"
import { esquemaAusente, hojeSP, lerEmLotes, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { tenantAtual } from "@/lib/tenant"

import { gerarCodigoProcesso, subirComprovanteCompras, subirPdfCompras, urlArquivoCompras } from "@/lib/db/compras"
import { rotuladorDeAutores } from "@/lib/db/contas-funcao"
import { guardarCnhAnterior } from "@/lib/db/veiculos-condutores-cnh"
import { hodometroAtual, leituraAte } from "@/lib/db/veiculos-manutencoes"
import { descreverLeitura, momentoKm } from "@/lib/veiculos-hodometro"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarEmail } from "@/lib/email"
import {
  botaoEmail,
  caixaAviso,
  escaparHtml,
  linkReserva,
  paragrafo,
  textoSuave,
  tituloEmail,
} from "@/lib/email-layout"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { origemAtual } from "@/lib/tenant-url"
import { rotuloCentroCusto } from "@/lib/centros-custo-rotulo"
import { periodoDaDescricao, resumoLocacao, rotuloCategoria, type CategoriaLocacao } from "@/lib/locacao-periodo"
import { createAdminClient } from "@/lib/supabase/admin"
import {
  chavePlaca,
  choqueComUso,
  duracaoBR,
  podeDesfazerBaixaMulta,
  quilometragemAnormal,
  reservaNaoPassou,
  TIPO_ORDEM_ALUGUEL,
  TIPO_ORDEM_MULTA,
  type FormaCobranca,
  type SituacaoAgendamento,
  type SituacaoCobranca,
} from "@/lib/veiculos-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Veículos — frota, condutores, agendamentos, abastecimentos, infrações e
 * contratos de aluguel (decisões confirmadas com o Bruno em 2026-07-19).
 *
 * • Agendamento é a SOLICITAÇÃO (só condutor autorizado com CNH válida);
 *   `veiculos_disponibilidade` é a MOVIMENTAÇÃO real de retirada/devolução.
 * • Abastecimentos novos exigem veículo + hodômetro; o legado veio sem
 *   vínculo com veículo e fica fora dos indicadores de consumo.
 * • Infração não sindical gera cobrança ao infrator (contracheque ou
 *   desconto em diárias) com baixa no Financeiro e histórico imutável
 *   (`veiculos_infracoes_historico`) para a auditoria do Conselho Fiscal.
 * • Ordens: multa = tipo legado 'Multa de trânsito'; aluguel = 'Locação de
 *   veículos - Mensalidade'; ambas nascem 'Em autorização'.
 *
 * Colunas novas vêm de supabase/veiculos.sql — as leituras degradam com
 * `disponivel: false` até o SQL rodar. Legado do Bubble: somente leitura.
 */

// Falta aplicar supabase/veiculos.sql.
const AVISO_SQL =
  "O módulo Veículos ainda não está ativado nesta instalação. Avise o suporte do Confluir."

// ── Auxiliares ─────────────────────────────────────────────────────────────

function numero(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null
}

/** JSONB que pode ter vindo como string serializada na migração (padrão Bubble). */
function listaJsonb(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String)
  if (typeof v === "string" && v.trim().startsWith("[")) {
    try {
      const arr = JSON.parse(v)
      return Array.isArray(arr) ? arr.map(String) : []
    } catch {
      return []
    }
  }
  return []
}

async function notificarUsuario(
  usuarioId: string,
  assunto: string,
  mensagem: string,
  rota = "/painel/veiculos"
): Promise<void> {
  try {
    await criarNotificacao({ usuarioId, texto: mensagem })
  } catch (e) {
    console.error("Falha ao notificar (veículos):", e)
  }
  const admin = await createAdminClient()
  const { data: usuario } = await admin
    .from("usuarios")
    .select("email, nome_completo, nome_guerra")
    .eq("id", usuarioId)
    .maybeSingle()
  if (!usuario?.email) return
  const nome = usuario.nome_completo ?? usuario.nome_guerra ?? null
  const link = `${await origemAtual()}${rota}`
  await enviarEmail({
    processo: "veiculos.aviso",
    email: usuario.email,
    nome,
    assunto: `${assunto} — {ENTIDADE}`,
    html:
      tituloEmail(escaparHtml(assunto)) +
      paragrafo(`Olá${nome ? `, ${escaparHtml(String(nome).split(" ")[0])}` : ""}!`) +
      paragrafo(escaparHtml(mensagem)) +
      botaoEmail(link, "Abrir no Confluir") +
      linkReserva(link),
  })
}

// ── Frota ──────────────────────────────────────────────────────────────────

export type VeiculoLinha = {
  id: string
  codigo: string | null
  placa: string | null
  marca_modelo: string | null
  cor: string | null
  combustivel: string | null
  lotacao: string | null
  eh_alugado: boolean
  inativo: boolean
  manutencao: boolean
  /** Movimentação aberta (veículo na rua) — null = SQL não rodado. */
  emUso: boolean | null
  condutorEmUsoNome: string | null
  condutorEmUsoId: string | null
  /** Desde quando a situação atual vale (saída, devolução, manutenção, inativação). */
  desde: { data: string | null; em: string | null } | null
  /**
   * Onde o veículo está: disponível = sede da última devolução; em manutenção =
   * último local conhecido. Em uso = null (está fora; ver `destino`).
   */
  onde: string | null
  /** Em uso: sede de onde saiu e destino informado. */
  saiuDe: string | null
  destino: string | null
  /** Uso do contrato de locação ATUAL (vigente): dedicado, coletivo ou nulo. */
  usoLocacao: UsoLocacao | null
  condutorDedicadoId: string | null
  condutorDedicadoNome: string | null
}

const semUso = { usoLocacao: null, condutorDedicadoId: null, condutorDedicadoNome: null } as const

export type FiltrosFrota = {
  busca?: string
  situacao?: "ativos" | "inativos" | "todos"
}

export async function listarVeiculos(
  filtros: FiltrosFrota = {}
): Promise<VeiculoLinha[]> {
  const admin = await createAdminClient()
  let q = admin
    .from("veiculos")
    .select("*")
    .eq("emp_proprietaria_id", await tenantAtual())

  const situacao = filtros.situacao ?? "ativos"
  if (situacao === "ativos") q = q.eq("inativo", false)
  if (situacao === "inativos") q = q.eq("inativo", true)

  const busca = (filtros.busca ?? "").trim().replace(/[,()]/g, " ").trim()
  if (busca) {
    q = q.or(
      `placa.ilike.%${busca}%,marca_modelo.ilike.%${busca}%,codigo.ilike.%${busca}%`
    )
  }

  const { data, error } = await q
    .order("inativo", { ascending: true })
    .order("placa", { ascending: true })
  if (error) throw new Error(`Falha ao listar a frota: ${mensagemErro(error)}`)
  const brutos = (data ?? []) as Record<string, unknown>[]

  const ultimas = await ultimasMovimentacoes()
  const usos = await usoDosContratos(brutos.map((v) => String(v.contrato_aluguel_id ?? "")))
  return brutos.map((v) => ({
    ...montarLinhaVeiculo(v, ultimas),
    ...(usos.get(String(v.contrato_aluguel_id ?? "")) ?? semUso),
  }))
}


/** Uso (e condutor dedicado) dos contratos de locação VIGENTES, por id. */
async function usoDosContratos(
  ids: string[]
): Promise<Map<string, Pick<VeiculoLinha, "usoLocacao" | "condutorDedicadoId" | "condutorDedicadoNome">>> {
  const unicos = [...new Set(ids.filter(Boolean))]
  if (unicos.length === 0) return new Map()
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculo_contratos_aluguel")
    .select("id, uso, condutor_dedicado_id, finalizado")
    .in("id", unicos)
  if (error) return new Map()
  const linhas = ((data ?? []) as Record<string, unknown>[]).filter((c) => c.finalizado !== true)
  const nomes = await nomesDosUsuarios(linhas.map((c) => String(c.condutor_dedicado_id ?? "")).filter(Boolean))
  return new Map(
    linhas.map((c) => [
      String(c.id),
      {
        usoLocacao: c.uso === "dedicado" || c.uso === "coletivo" ? (c.uso as UsoLocacao) : null,
        condutorDedicadoId: texto(c.condutor_dedicado_id),
        condutorDedicadoNome: c.condutor_dedicado_id ? (nomes.get(String(c.condutor_dedicado_id)) ?? null) : null,
      },
    ])
  )
}

function montarLinhaVeiculo(
  v: Record<string, unknown>,
  ultimas: Map<string, UltimaMovimentacao> | null
): VeiculoLinha {
  const ultima = ultimas?.get(String(v.id)) ?? null
  const aberta = ultima?.aberta ? ultima : null
  const inativo = v.inativo === true
  const manutencao = v.manutencao === true
  const ultimoLocal = ultima && !ultima.aberta ? ultima.sedeDevolucao : null

  let desde: VeiculoLinha["desde"] = null
  let onde: string | null = null
  if (inativo) {
    desde = texto(v.inativo_desde) ? { data: null, em: texto(v.inativo_desde) } : null
  } else if (manutencao) {
    desde = texto(v.manutencao_desde) ? { data: null, em: texto(v.manutencao_desde) } : null
    onde = ultimoLocal
  } else if (aberta) {
    desde = { data: aberta.data_retirada, em: aberta.retirada_em }
  } else if (ultima) {
    desde = { data: ultima.data_devolucao, em: ultima.devolucao_em }
    onde = ultimoLocal
  }

  return {
    id: String(v.id),
    codigo: texto(v.codigo),
    placa: texto(v.placa),
    marca_modelo: texto(v.marca_modelo),
    cor: texto(v.cor),
    combustivel: texto(v.combustivel),
    lotacao: texto(v.lotacao_os) ?? texto(v.lotacao),
    eh_alugado: v.eh_alugado === true,
    inativo,
    manutencao,
    emUso: ultimas === null ? null : Boolean(aberta),
    condutorEmUsoNome: aberta?.condutorNome ?? null,
    condutorEmUsoId: aberta?.condutor_id ?? null,
    desde,
    onde,
    saiuDe: aberta?.sedeRetirada ?? null,
    destino: aberta?.destino ?? null,
    // O uso vem do contrato: quem lista preenche (usoDosContratos).
    ...semUso,
  }
}

export type UltimaMovimentacao = {
  id: string
  aberta: boolean
  condutor_id: string | null
  condutorNome: string | null
  destino: string | null
  sedeRetirada: string | null
  sedeDevolucao: string | null
  data_retirada: string | null
  retirada_em: string | null
  data_devolucao: string | null
  devolucao_em: string | null
  hodometro_devolucao: number | null
}

/**
 * A movimentação MAIS RECENTE de cada veículo (view
 * `veiculos_ultima_movimentacao`, supabase/veiculos-horarios-situacao.sql).
 * Aberta = veículo em uso; fechada = disponível na sede da devolução. As 221
 * saídas antigas que o Bubble nunca fechou não contam: cada uma tem outra
 * movimentação depois dela.
 *
 * Sem a view, degrada para a regra anterior (só saídas abertas do fluxo novo).
 * Null = esquema de veículos sem o SQL.
 */
export async function ultimasMovimentacoes(
  veiculoId?: string
): Promise<Map<string, UltimaMovimentacao> | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin.from("veiculos_ultima_movimentacao").select("*").eq("emp_proprietaria_id", emp)
  if (veiculoId) q = q.eq("veiculo_id", veiculoId)
  let { data, error } = await q
  if (error && esquemaAusente(error)) {
    let antigo = admin
      .from("veiculos_disponibilidade")
      .select("*")
      .eq("emp_proprietaria_id", emp)
      .is("data_devolucao", null)
      .not("registrado_por_id", "is", null)
    if (veiculoId) antigo = antigo.eq("veiculo_id", veiculoId)
    ;({ data, error } = await antigo)
  }
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao consultar movimentações: ${mensagemErro(error)}`)
  }
  const linhas = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(
    linhas.filter((l) => !l.data_devolucao).map((l) => String(l.condutor_id ?? "")).filter(Boolean)
  )
  const mapa = new Map<string, UltimaMovimentacao>()
  for (const l of linhas) {
    if (!l.veiculo_id) continue
    mapa.set(String(l.veiculo_id), {
      id: String(l.id),
      aberta: !l.data_devolucao,
      condutor_id: texto(l.condutor_id),
      condutorNome: l.condutor_id ? (nomes.get(String(l.condutor_id)) ?? null) : null,
      destino: texto(l.destino),
      sedeRetirada: texto(l.sede_retirada_os) ?? texto(l.sede_retirada),
      sedeDevolucao: texto(l.sede_devolucao_os) ?? texto(l.sede_devolucao),
      data_retirada: texto(l.data_retirada),
      retirada_em: texto(l.retirada_em),
      data_devolucao: texto(l.data_devolucao),
      devolucao_em: texto(l.devolucao_em),
      hodometro_devolucao: numero(l.hodometro_devolucao),
    })
  }
  return mapa
}

export type VeiculoDetalhe = VeiculoLinha & {
  renavan: string | null
  ano_fabricacao: string | null
  ano_modelo: string | null
  seguro_vencimento: string | null
  seguro_apolice_url: string | null
  licenciamento_vencimento: string | null
  ipva_vencimento: string | null
  crlv_urls: string[]
  crv_transferencia_url: string | null
  contrato_aluguel_id: string | null
  contrato: ContratoLinha | null
  movimentacaoAbertaId: string | null
  legado: boolean
}

export async function buscarVeiculo(
  id: string
): Promise<VeiculoDetalhe | null> {
  const admin = await createAdminClient()
  const { data: v, error } = await admin
    .from("veiculos")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar o veículo: ${mensagemErro(error)}`)
  if (!v) return null

  const ultimas = await ultimasMovimentacoes(String(v.id))
  const ultima = ultimas?.get(String(v.id))

  let contrato: ContratoLinha | null = null
  const contratoId = texto(v.contrato_aluguel_id)
  if (contratoId) {
    const contratos = await listarContratos({ ids: [contratoId] })
    contrato = contratos.contratos[0] ?? null
  }

  const uso = contratoId ? (await usoDosContratos([contratoId])).get(contratoId) : undefined
  return {
    ...montarLinhaVeiculo(v, ultimas),
    ...(uso ?? semUso),
    movimentacaoAbertaId: ultima?.aberta ? ultima.id : null,
    renavan: texto(v.renavan),
    ano_fabricacao: texto(v.ano_fabricacao),
    ano_modelo: texto(v.ano_modelo),
    seguro_vencimento: texto(v.seguro_vencimento),
    seguro_apolice_url: texto(v.seguro_apolice_url),
    licenciamento_vencimento: texto(v.licenciamento_vencimento),
    ipva_vencimento: texto(v.ipva_vencimento),
    crlv_urls: listaJsonb(v.crlv),
    crv_transferencia_url: texto(v.crv_transferencia_url),
    contrato_aluguel_id: contratoId,
    contrato,
    legado: Boolean(v.bubble_id),
  }
}

export type DadosVeiculo = {
  placa: string
  marca_modelo: string
  cor: string | null
  combustivel: string | null
  lotacao: string | null
  renavan: string | null
  ano_fabricacao: string | null
  ano_modelo: string | null
  eh_alugado: boolean
  seguro_vencimento: string | null
  licenciamento_vencimento?: string | null
  ipva_vencimento?: string | null
  contrato_aluguel_id: string | null
}

export async function criarVeiculo(
  dados: DadosVeiculo
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos")
    .insert({
      codigo: `${gerarCodigoProcesso()} V`,
      placa: dados.placa.toUpperCase(),
      marca_modelo: dados.marca_modelo,
      cor: dados.cor,
      combustivel: dados.combustivel,
      lotacao_os: dados.lotacao,
      lotacao: dados.lotacao,
      renavan: dados.renavan,
      // Colunas DATE no legado (ano veio como 1º de setembro — aqui usamos 1º de janeiro).
      ano_fabricacao: dados.ano_fabricacao,
      ano_modelo: dados.ano_modelo,
      eh_alugado: dados.eh_alugado,
      seguro_vencimento: dados.seguro_vencimento,
      licenciamento_vencimento: dados.licenciamento_vencimento ?? null,
      ipva_vencimento: dados.ipva_vencimento ?? null,
      contrato_aluguel_id: dados.contrato_aluguel_id,
      inativo: false,
      manutencao: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível cadastrar o veículo: ${mensagemErro(error)}` }
  }
  if (dados.contrato_aluguel_id) await registrarVinculoContrato(String(data.id), dados.contrato_aluguel_id)
  return { id: data.id }
}

/**
 * Mantém o HISTÓRICO de veículos dos contratos de locação
 * (veiculo_contrato_aluguel_vinculo) em dia com o contrato atual do veículo:
 * fecha o vínculo aberto que não é o novo (desvinculado = saiu antes do fim)
 * e abre um para o novo contrato. `veiculos.contrato_aluguel_id` diz só o
 * contrato atual; quem guarda por onde o veículo passou é o vínculo.
 */
export async function registrarVinculoContrato(
  veiculoId: string,
  novoContratoId: string | null
): Promise<void> {
  const admin = await createAdminClient()
  const hoje = hojeSP()
  const { data: abertos } = await admin
    .from("veiculo_contrato_aluguel_vinculo")
    .select("id, contrato_id")
    .eq("veiculo_id", veiculoId)
    .is("termino", null)
  for (const v of (abertos ?? []) as Record<string, unknown>[]) {
    if (novoContratoId && String(v.contrato_id) === novoContratoId) continue
    await admin
      .from("veiculo_contrato_aluguel_vinculo")
      .update({ termino: hoje, desvinculado: true })
      .eq("id", String(v.id))
  }
  if (!novoContratoId) return
  if ((abertos ?? []).some((v) => String(v.contrato_id) === novoContratoId)) return
  await admin.from("veiculo_contrato_aluguel_vinculo").insert({
    veiculo_id: veiculoId,
    contrato_id: novoContratoId,
    inicio: hoje,
    desvinculado: false,
    emp_proprietaria_id: await tenantAtual(),
  })
}

export async function atualizarVeiculo(
  id: string,
  dados: Partial<DadosVeiculo> & { inativo?: boolean; manutencao?: boolean }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const mudancas: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  }
  if (dados.placa !== undefined) mudancas.placa = dados.placa.toUpperCase()
  if (dados.marca_modelo !== undefined) mudancas.marca_modelo = dados.marca_modelo
  if (dados.cor !== undefined) mudancas.cor = dados.cor
  if (dados.combustivel !== undefined) mudancas.combustivel = dados.combustivel
  if (dados.lotacao !== undefined) {
    mudancas.lotacao_os = dados.lotacao
    mudancas.lotacao = dados.lotacao
  }
  if (dados.renavan !== undefined) mudancas.renavan = dados.renavan
  if (dados.ano_fabricacao !== undefined) mudancas.ano_fabricacao = dados.ano_fabricacao
  if (dados.ano_modelo !== undefined) mudancas.ano_modelo = dados.ano_modelo
  if (dados.eh_alugado !== undefined) mudancas.eh_alugado = dados.eh_alugado
  if (dados.seguro_vencimento !== undefined) mudancas.seguro_vencimento = dados.seguro_vencimento
  if (dados.licenciamento_vencimento !== undefined) mudancas.licenciamento_vencimento = dados.licenciamento_vencimento
  if (dados.ipva_vencimento !== undefined) mudancas.ipva_vencimento = dados.ipva_vencimento
  if (dados.contrato_aluguel_id !== undefined) mudancas.contrato_aluguel_id = dados.contrato_aluguel_id
  if (dados.inativo !== undefined) {
    mudancas.inativo = dados.inativo
    mudancas.inativo_desde = dados.inativo ? new Date().toISOString() : null
  }
  if (dados.manutencao !== undefined) {
    mudancas.manutencao = dados.manutencao
    mudancas.manutencao_desde = dados.manutencao ? new Date().toISOString() : null
  }

  const tenant = await tenantAtual()
  let contratoAntes: string | null = null
  if (dados.contrato_aluguel_id !== undefined) {
    const { data: antes } = await admin
      .from("veiculos")
      .select("contrato_aluguel_id")
      .eq("id", id)
      .eq("emp_proprietaria_id", tenant)
      .maybeSingle()
    contratoAntes = texto(antes?.contrato_aluguel_id)
  }
  const gravar = (campos: Record<string, unknown>) =>
    admin
      .from("veiculos")
      .update(campos)
      .eq("id", id)
      .eq("emp_proprietaria_id", tenant)
      .select("id")
  let { data, error } = await gravar(mudancas)
  if (error && esquemaAusente(error) && ("inativo_desde" in mudancas || "manutencao_desde" in mudancas)) {
    // Sem supabase/veiculos-horarios-situacao.sql: grava sem o "desde".
    const semDesde = { ...mudancas }
    delete semDesde.inativo_desde
    delete semDesde.manutencao_desde
    ;({ data, error } = await gravar(semDesde))
  }
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  if ((data ?? []).length === 0) return { erro: "Veículo não encontrado." }
  if (dados.contrato_aluguel_id !== undefined && (dados.contrato_aluguel_id ?? null) !== contratoAntes) {
    await registrarVinculoContrato(id, dados.contrato_aluguel_id ?? null)
  }
  return {}
}

// ── Condutores ─────────────────────────────────────────────────────────────

export type Condutor = {
  id: string
  usuario_id: string
  usuarioNome: string | null
  cnh_numero: string | null
  cnh_categoria: string | null
  cnh_validade: string | null
  cnh_arquivo_url: string | null
  autorizado: boolean
  autorizadoPorNome: string | null
  autorizado_em: string | null
  observacao: string | null
  /** Autorizado e com CNH em dia — pode solicitar veículo. */
  apto: boolean
  cnhVencida: boolean
}

function montarCondutor(
  c: Record<string, unknown>,
  nomes: Map<string, string>
): Condutor {
  const validade = texto(c.cnh_validade)
  const vencida = validade !== null && validade < hojeSP()
  return {
    id: String(c.id),
    usuario_id: String(c.usuario_id),
    usuarioNome: nomes.get(String(c.usuario_id)) ?? null,
    cnh_numero: texto(c.cnh_numero),
    cnh_categoria: texto(c.cnh_categoria),
    cnh_validade: validade,
    cnh_arquivo_url: texto(c.cnh_arquivo_url),
    autorizado: c.autorizado === true,
    autorizadoPorNome: c.autorizado_por_id
      ? (nomes.get(String(c.autorizado_por_id)) ?? null)
      : null,
    autorizado_em: texto(c.autorizado_em),
    observacao: texto(c.observacao),
    // Sem validade preenchida (backfill da flag legada) não bloqueia — a
    // exigência de CNH em dia vale quando a validade é conhecida.
    apto: c.autorizado === true && !vencida,
    cnhVencida: vencida,
  }
}

export async function listarCondutores(): Promise<{
  disponivel: boolean
  condutores: Condutor[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_condutores")
    .select("*")
    .order("created_at", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, condutores: [] }
    throw new Error(`Falha ao listar condutores: ${mensagemErro(error)}`)
  }
  const brutos = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(
    brutos.flatMap((c) => [String(c.usuario_id ?? ""), String(c.autorizado_por_id ?? "")])
  )
  const condutores = brutos
    .map((c) => montarCondutor(c, nomes))
    .sort((a, b) => (a.usuarioNome ?? "").localeCompare(b.usuarioNome ?? "", "pt-BR"))
  return { disponivel: true, condutores }
}

export async function buscarCondutorDoUsuario(
  usuarioId: string
): Promise<Condutor | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_condutores")
    .select("*")
    .eq("usuario_id", usuarioId)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar condutor: ${mensagemErro(error)}`)
  }
  if (!data) return null
  const nomes = await nomesDosUsuarios([
    usuarioId,
    String(data.autorizado_por_id ?? ""),
  ])
  return montarCondutor(data as Record<string, unknown>, nomes)
}

export type DadosCondutor = {
  usuario_id: string
  cnh_numero: string | null
  cnh_categoria: string | null
  cnh_validade: string | null
  cnh_arquivo_url: string | null
  observacao: string | null
}

/**
 * Cria ou atualiza o cadastro do condutor (upsert por usuário). Renovação
 * (número, categoria ou validade diferentes) guarda a CNH anterior no histórico.
 */
export async function salvarCondutor(
  dados: DadosCondutor,
  autorId: string | null = null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: anterior } = await admin
    .from("veiculos_condutores")
    .select("id, cnh_numero, cnh_categoria, cnh_validade, cnh_arquivo_url")
    .eq("usuario_id", dados.usuario_id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const { error } = await admin.from("veiculos_condutores").upsert(
    {
      usuario_id: dados.usuario_id,
      cnh_numero: dados.cnh_numero,
      cnh_categoria: dados.cnh_categoria,
      cnh_validade: dados.cnh_validade,
      ...(dados.cnh_arquivo_url ? { cnh_arquivo_url: dados.cnh_arquivo_url } : {}),
      observacao: dados.observacao,
      emp_proprietaria_id: await tenantAtual(),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "usuario_id" }
  )
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível salvar o condutor: ${mensagemErro(error)}` }
  }
  if (anterior) {
    await guardarCnhAnterior(
      String(anterior.id),
      {
        cnh_numero: texto(anterior.cnh_numero),
        cnh_categoria: texto(anterior.cnh_categoria),
        cnh_validade: texto(anterior.cnh_validade),
        cnh_arquivo_url: texto(anterior.cnh_arquivo_url),
      },
      { cnh_numero: dados.cnh_numero, cnh_categoria: dados.cnh_categoria, cnh_validade: dados.cnh_validade },
      autorId
    )
  }
  return {}
}

/** Solicitações em aberto (solicitada ou reservada) cujo período ainda não passou, por condutor. */
export async function reservasEmAbertoPorCondutor(): Promise<Map<string, number>> {
  const admin = await createAdminClient()
  const hoje = hojeSP()
  const emp = await tenantAtual()
  const linhas = await lerEmLotes<{ condutor_id: string | null; data_retirada: string | null; data_retorno: string | null }>(
    (de, ate) =>
      admin
        .from("veiculos_agendamentos")
        .select("id, condutor_id, data_retirada, data_retorno")
        .eq("emp_proprietaria_id", emp)
        .in("situacao", ["solicitada", "atendida"])
        .order("id", { ascending: true })
        .range(de, ate)
  ).catch(() => [])
  const mapa = new Map<string, number>()
  for (const l of linhas) {
    if (!l.condutor_id || !reservaNaoPassou(l, hoje)) continue
    mapa.set(l.condutor_id, (mapa.get(l.condutor_id) ?? 0) + 1)
  }
  return mapa
}

/**
 * Cancela as reservas em aberto de quem perdeu a autorização (02/12/2026) e
 * avisa a pessoa uma vez, com as datas. Carro já retirado não entra: a
 * devolução segue pela portaria. A solicitação de período passado fica para a
 * rotina que a expira.
 */
async function cancelarReservasDoCondutor(
  usuarioId: string,
  gestorId: string
): Promise<{ canceladas: number; erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  const { data: abertas, error: erroLer } = await admin
    .from("veiculos_agendamentos")
    .select("id, data_retirada, data_retorno")
    .eq("emp_proprietaria_id", emp)
    .eq("condutor_id", usuarioId)
    .in("situacao", ["solicitada", "atendida"])
  if (erroLer) return { canceladas: 0, erro: mensagemErro(erroLer) }
  const ids = (abertas ?? []).filter((a) => reservaNaoPassou(a, hoje)).map((a) => String(a.id))
  if (ids.length === 0) return { canceladas: 0 }
  const agora = new Date().toISOString()
  // A situação é conferida de novo na gravação: o carro pode ter saído agora.
  const aplicar = (dados: Record<string, unknown>) =>
    admin
      .from("veiculos_agendamentos")
      .update(dados)
      .eq("emp_proprietaria_id", emp)
      .in("id", ids)
      .in("situacao", ["solicitada", "atendida"])
      .select("data_retirada")
  let { data, error } = await aplicar({
    situacao: "cancelada",
    updated_at: agora,
    cancelado_por_id: gestorId,
    cancelado_em: agora,
  })
  if (error && esquemaAusente(error)) {
    ;({ data, error } = await aplicar({ situacao: "cancelada", updated_at: agora }))
  }
  if (error) return { canceladas: 0, erro: mensagemErro(error) }
  const canceladas = data ?? []
  if (canceladas.length > 0) {
    const datas = canceladas
      .map((c) => texto(c.data_retirada))
      .filter((d): d is string => d !== null)
      .sort()
      .map((d) => formatarData(d))
    await notificarUsuario(
      usuarioId,
      "Reservas de veículo canceladas",
      `A sua autorização para dirigir os veículos foi retirada, e ${
        canceladas.length === 1 ? "a sua reserva foi cancelada" : `as suas ${canceladas.length} reservas foram canceladas`
      }${datas.length ? ` (retirada em ${datas.join(", ")})` : ""}. Em caso de dúvida, procure a gestão da frota.`,
      "/painel"
    )
  }
  return { canceladas: canceladas.length }
}

/** Retirar a autorização cancela as reservas em aberto da pessoa, com aviso. */
export async function definirAutorizacaoCondutor(
  condutorId: string,
  autorizado: boolean,
  gestorId: string
): Promise<{ erro?: string; canceladas?: number }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_condutores")
    .update({
      autorizado,
      autorizado_por_id: autorizado ? gestorId : null,
      autorizado_em: autorizado ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", condutorId)
    .select("usuario_id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Condutor não encontrado." }

  // Mantém a flag legada em `usuarios` sincronizada (o Bubble ainda a lê).
  await admin
    .from("usuarios")
    .update({ cnh_autorizado: autorizado })
    .eq("id", linha.usuario_id)
  if (autorizado) return {}
  const r = await cancelarReservasDoCondutor(String(linha.usuario_id), gestorId)
  if (r.erro) {
    return {
      erro: `A autorização foi retirada, mas as reservas em aberto não foram canceladas (${r.erro}). Cancele em Veículos › Agendamentos.`,
    }
  }
  return { canceladas: r.canceladas }
}

// ── Agendamentos (solicitações) ────────────────────────────────────────────

export type Agendamento = {
  id: string
  situacao: SituacaoAgendamento
  motivo: string | null
  destino: string | null
  data_retirada: string | null
  data_retorno: string | null
  sede_retirada: string | null
  condutor_id: string | null
  condutorNome: string | null
  veiculo_id: string | null
  veiculoPlaca: string | null
  veiculoModelo: string | null
  atendidoPorNome: string | null
  /** Quem registrou em nome do condutor (recepção); null = o próprio condutor. */
  solicitadoPorNome: string | null
  negado_motivo: string | null
  created_at: string | null
  legado: boolean
}

export async function montarAgendamentos(
  brutos: Record<string, unknown>[]
): Promise<Agendamento[]> {
  const admin = await createAdminClient()
  const [nomes, autor] = await Promise.all([
    nomesDosUsuarios(
      brutos.flatMap((a) => [
        String(a.condutor_id ?? ""),
        String(a.atendido_por_id ?? ""),
      ])
    ),
    rotuladorDeAutores(brutos.map((a) => String(a.solicitado_por_id ?? ""))),
  ])
  const veiculoIds = [
    ...new Set(
      brutos.map((a) => String(a.veiculo_id ?? "")).filter(Boolean)
    ),
  ]
  const veiculos = veiculoIds.length
    ? await admin
        .from("veiculos")
        .select("id, placa, marca_modelo")
        .in("id", veiculoIds)
    : { data: [] }
  const veiculoPorId = new Map(
    ((veiculos.data ?? []) as Record<string, unknown>[]).map((v) => [
      String(v.id),
      v,
    ])
  )
  return brutos.map((a) => {
    const veiculo = a.veiculo_id ? veiculoPorId.get(String(a.veiculo_id)) : undefined
    // Sem o SQL rodado, linhas legadas não têm `situacao` — deriva do
    // `atendido` igual ao backfill, para não reabrir pendências antigas.
    const situacaoLegado: SituacaoAgendamento =
      a.atendido === true ? "concluida" : a.bubble_id ? "expirada" : "solicitada"
    return {
      id: String(a.id),
      situacao: (texto(a.situacao) as SituacaoAgendamento) ?? situacaoLegado,
      motivo: texto(a.motivo),
      destino: texto(a.destino),
      data_retirada: texto(a.data_retirada),
      data_retorno: texto(a.data_retorno),
      sede_retirada: texto(a.sede_retirada_os),
      condutor_id: texto(a.condutor_id),
      condutorNome: a.condutor_id
        ? (nomes.get(String(a.condutor_id)) ?? null)
        : null,
      veiculo_id: texto(a.veiculo_id),
      veiculoPlaca: texto(veiculo?.placa),
      veiculoModelo: texto(veiculo?.marca_modelo),
      atendidoPorNome: a.atendido_por_id
        ? (nomes.get(String(a.atendido_por_id)) ?? null)
        : null,
      solicitadoPorNome:
        a.solicitado_por_id && a.solicitado_por_id !== a.condutor_id
          ? autor(texto(a.solicitado_por_id), texto(a.created_at))
          : null,
      negado_motivo: texto(a.negado_motivo),
      created_at: texto(a.created_at),
      legado: Boolean(a.bubble_id),
    }
  })
}

export async function listarAgendamentos(filtros: {
  situacoes?: SituacaoAgendamento[]
  condutorId?: string
  veiculoId?: string
  limite?: number
  /** Mais novas primeiro (histórico); sem isso, pela data de retirada (fila). */
  recentes?: boolean
}): Promise<{ disponivel: boolean; agendamentos: Agendamento[] }> {
  const admin = await createAdminClient()
  let q = admin
    .from("veiculos_agendamentos")
    .select("*")
    .eq("emp_proprietaria_id", await tenantAtual())
  if (filtros.situacoes?.length) q = q.in("situacao", filtros.situacoes)
  if (filtros.condutorId) q = q.eq("condutor_id", filtros.condutorId)
  if (filtros.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId)
  const ordenada = filtros.recentes
    ? q.order("created_at", { ascending: false })
    : q
        .order("data_retirada", { ascending: true, nullsFirst: false })
        .order("created_at", { ascending: false })
  const { data, error } = await ordenada.limit(filtros.limite ?? 200)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, agendamentos: [] }
    throw new Error(`Falha ao listar agendamentos: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    agendamentos: await montarAgendamentos(
      (data ?? []) as Record<string, unknown>[]
    ),
  }
}

export type NovoAgendamento = {
  condutor_usuario_id: string
  motivo: string
  destino: string
  data_retirada: string
  data_retorno: string | null
  sede_retirada: string
}

/**
 * Condutor apto a solicitar: cadastro autorizado e CNH em dia. `nomeTerceiro`
 * = a recepção pede em nome dele, e a mensagem fala dele, não de "você".
 */
async function validarCondutorSolicitante(
  usuarioId: string,
  nomeTerceiro?: string
): Promise<string | null> {
  const condutor = await buscarCondutorDoUsuario(usuarioId)
  if (nomeTerceiro) {
    if (!condutor) return `${nomeTerceiro} não tem cadastro de condutor.`
    if (!condutor.autorizado) return `${nomeTerceiro} não está autorizado(a) a dirigir.`
    if (condutor.cnhVencida) return `A CNH de ${nomeTerceiro} está vencida.`
    return null
  }
  if (!condutor) {
    return "Você não tem cadastro de condutor — procure a gestão da frota."
  }
  if (!condutor.autorizado) {
    return "Seu cadastro de condutor não está autorizado a dirigir."
  }
  if (condutor.cnhVencida) {
    return "Sua CNH está vencida — atualize o cadastro para solicitar."
  }
  return null
}

function validarDatasAgendamento(
  dataRetirada: string,
  dataRetorno: string | null
): string | null {
  if (dataRetirada < hojeSP()) return "A data de retirada não pode estar no passado."
  if (dataRetorno && dataRetorno < dataRetirada) {
    return "O retorno previsto não pode ser antes da retirada."
  }
  return null
}

/** Solicitação de veículo — exige condutor autorizado com CNH em dia. */
export async function criarAgendamento(
  novo: NovoAgendamento
): Promise<{ erro?: string }> {
  const erroCondutor = await validarCondutorSolicitante(novo.condutor_usuario_id)
  if (erroCondutor) return { erro: erroCondutor }
  const erroDatas = validarDatasAgendamento(novo.data_retirada, novo.data_retorno)
  if (erroDatas) return { erro: erroDatas }
  const { erro } = await inserirAgendamento(novo, null)
  return erro ? { erro } : {}
}

async function inserirAgendamento(
  novo: NovoAgendamento,
  solicitadoPorId: string | null
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const linha: Record<string, unknown> = {
    situacao: "solicitada",
    atendido: false,
    motivo: novo.motivo,
    destino: novo.destino,
    data_retirada: novo.data_retirada,
    data_retorno: novo.data_retorno,
    sede_retirada_os: novo.sede_retirada,
    condutor_id: novo.condutor_usuario_id,
    empresa_id: await tenantAtual(),
    emp_proprietaria_id: await tenantAtual(),
    ...(solicitadoPorId ? { solicitado_por_id: solicitadoPorId } : {}),
  }
  let { data, error } = await admin.from("veiculos_agendamentos").insert(linha).select("id").single()
  // Sem supabase/veiculos-reserva-terceiros.sql: grava sem quem lançou.
  if (error && esquemaAusente(error) && "solicitado_por_id" in linha) {
    delete linha.solicitado_por_id
    ;({ data, error } = await admin.from("veiculos_agendamentos").insert(linha).select("id").single())
  }
  if (error || !data) {
    if (error && esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível solicitar: ${mensagemErro(error)}` }
  }
  return { id: String(data.id) }
}

/**
 * A recepção solicita em nome de outra pessoa (um diretor ou funcionário pede
 * a reserva). O condutor é quem vai dirigir e precisa estar apto; com o
 * veículo escolhido, a solicitação já sai atendida (reservada).
 */
export async function reservarParaTerceiro(
  novo: NovoAgendamento & { veiculo_id: string | null },
  recepcaoId: string
): Promise<{ erro?: string; atendida?: boolean }> {
  const nomes = await nomesDosUsuarios([novo.condutor_usuario_id])
  const nome = nomes.get(novo.condutor_usuario_id) ?? "O condutor"
  const erroCondutor = await validarCondutorSolicitante(novo.condutor_usuario_id, nome)
  if (erroCondutor) return { erro: erroCondutor }
  const erroDatas = validarDatasAgendamento(novo.data_retirada, novo.data_retorno)
  if (erroDatas) return { erro: erroDatas }

  const { id, erro } = await inserirAgendamento(novo, recepcaoId)
  if (erro || !id) return { erro: erro ?? "Não foi possível solicitar." }

  if (novo.veiculo_id) {
    // atenderAgendamento avisa o condutor do veículo reservado.
    const r = await atenderAgendamento(id, novo.veiculo_id, recepcaoId)
    if (r.erro) {
      return { erro: `A solicitação foi registrada, mas o veículo não foi reservado: ${r.erro}` }
    }
    return { atendida: true }
  }
  await notificarUsuario(
    novo.condutor_usuario_id,
    "Solicitação de veículo em seu nome",
    `A recepção registrou uma solicitação de veículo em seu nome para ${formatarData(novo.data_retirada)} (${novo.motivo}, destino ${novo.destino}). Você será avisado quando o veículo for reservado.`,
    "/painel"
  )
  return { atendida: false }
}

export type EdicaoAgendamento = Omit<NovoAgendamento, "condutor_usuario_id">

/**
 * O condutor edita a PRÓPRIA solicitação enquanto ela está em aberto
 * (solicitada ou atendida). Se já havia veículo vinculado, ele é mantido —
 * a recepção transfere se a mudança de datas exigir.
 */
export async function editarAgendamento(
  id: string,
  usuarioId: string,
  dados: EdicaoAgendamento
): Promise<{ erro?: string }> {
  const erroDatas = validarDatasAgendamento(dados.data_retirada, dados.data_retorno)
  if (erroDatas) return { erro: erroDatas }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_agendamentos")
    .update({
      motivo: dados.motivo,
      destino: dados.destino,
      data_retirada: dados.data_retirada,
      data_retorno: dados.data_retorno,
      sede_retirada_os: dados.sede_retirada,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("condutor_id", usuarioId)
    .in("situacao", ["solicitada", "atendida"])
    .select("id")
  if (error) return { erro: `Não foi possível alterar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "Solicitação não encontrada ou já em andamento." }
  }
  return {}
}

/**
 * Cancela uma solicitação em aberto. Cancelar NÃO exclui: a linha fica com
 * situacao 'cancelada', quem cancelou e quando. O condutor só cancela a
 * própria; a recepção (`gestao`) cancela qualquer uma — e o condutor é avisado.
 */
export async function cancelarAgendamento(
  id: string,
  usuarioId: string,
  opcoes: { gestao?: boolean; motivo?: string | null } = {}
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const agora = new Date().toISOString()
  const aplicar = (dados: Record<string, unknown>) => {
    let q = admin
      .from("veiculos_agendamentos")
      .update(dados)
      .eq("id", id)
      .in("situacao", ["solicitada", "atendida"])
    if (!opcoes.gestao) q = q.eq("condutor_id", usuarioId)
    return q.select("id, condutor_id, data_retirada")
  }
  let { data, error } = await aplicar({
    situacao: "cancelada",
    updated_at: agora,
    cancelado_por_id: usuarioId,
    cancelado_em: agora,
  })
  if (error && esquemaAusente(error)) {
    // Sem supabase/veiculos-recepcao.sql: cancela sem registrar quem foi.
    ;({ data, error } = await aplicar({ situacao: "cancelada", updated_at: agora }))
  }
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Solicitação não encontrada ou já em andamento." }

  if (opcoes.gestao && linha.condutor_id && String(linha.condutor_id) !== usuarioId) {
    await notificarUsuario(
      String(linha.condutor_id),
      "Solicitação de veículo cancelada",
      `Sua solicitação de veículo para ${formatarDataCurta(texto(linha.data_retirada))} foi cancelada pela recepção.${opcoes.motivo ? ` Motivo: ${opcoes.motivo}` : ""}`,
      "/painel"
    )
  }
  return {}
}

function formatarDataCurta(iso: string | null): string {
  if (!iso) return "a data solicitada"
  const [a, m, d] = iso.split("-")
  return `${d}/${m}/${a}`
}

/**
 * Recepção/gestão atende a solicitação vinculando um veículo disponível —
 * ou TRANSFERE: numa solicitação já atendida, troca o veículo reservado.
 */
export async function atenderAgendamento(
  id: string,
  veiculoId: string,
  gestorId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: veiculo } = await admin
    .from("veiculos")
    .select("id, placa, marca_modelo, inativo, manutencao")
    .eq("id", veiculoId)
    .maybeSingle()
  if (!veiculo) return { erro: "Veículo não encontrado." }
  if (veiculo.inativo === true) return { erro: "Este veículo está inativo." }
  const { data: anterior } = await admin
    .from("veiculos_agendamentos")
    .select("veiculo_id, condutor_id, data_retirada, data_retorno")
    .eq("id", id)
    .maybeSingle()
  // O mesmo carro não fica reservado para duas pessoas nos mesmos dias.
  const de = texto(anterior?.data_retirada)
  const ate = texto(anterior?.data_retorno) ?? de
  // Em manutenção hoje não impede reservar para outro dia (02/12/2026).
  const hoje = hojeSP()
  if (veiculo.manutencao === true && (!de || de <= hoje)) {
    return { erro: "Este veículo está em manutenção." }
  }
  // Na rua agora: só impede quem retira antes de ele voltar.
  const [naRua] = await listarMovimentacoes({ veiculoId, emUsoAgora: true })
  if (naRua && choqueComUso(de, naRua.previsao_retorno, hoje)) {
    return {
      erro: `Este veículo está na rua${naRua.condutorNome ? ` com ${naRua.condutorNome}` : ""}${
        naRua.previsao_retorno ? `, com volta prevista para ${formatarData(naRua.previsao_retorno.slice(0, 10))}` : ""
      }. Escolha outro carro ou registre a devolução antes.`,
    }
  }
  if (de && ate) {
    const { data: outras } = await admin
      .from("veiculos_agendamentos")
      .select("id, condutor_id, data_retirada, data_retorno")
      .eq("emp_proprietaria_id", await tenantAtual())
      .eq("veiculo_id", veiculoId)
      .in("situacao", ["atendida", "retirada"])
      .neq("id", id)
      .lte("data_retirada", ate)
    const choque = (outras ?? []).find((o) => {
      const oDe = texto(o.data_retirada)
      const oAte = texto(o.data_retorno) ?? oDe
      return oDe !== null && oAte !== null && oAte >= de
    })
    if (choque) {
      const nome = choque.condutor_id
        ? (await nomesDosUsuarios([String(choque.condutor_id)])).get(String(choque.condutor_id))
        : null
      const quando = [texto(choque.data_retirada), texto(choque.data_retorno)]
        .filter(Boolean)
        .map((d) => formatarData(d as string))
        .join(" a ")
      return {
        erro: `Este veículo já está reservado${nome ? ` para ${nome}` : ""} em ${quando}. Escolha outro carro ou ajuste a outra reserva.`,
      }
    }
  }
  // Carro de locação de uso DEDICADO não atende pedido avulso: só o próprio
  // condutor dedicado.
  const { data: comContrato } = await admin
    .from("veiculos")
    .select("contrato_aluguel_id")
    .eq("id", veiculoId)
    .maybeSingle()
  const uso = (await usoDosContratos([String(comContrato?.contrato_aluguel_id ?? "")])).get(
    String(comContrato?.contrato_aluguel_id ?? "")
  )
  if (uso?.usoLocacao === "dedicado" && uso.condutorDedicadoId !== texto(anterior?.condutor_id)) {
    return {
      erro: `Este carro é de uso dedicado${uso.condutorDedicadoNome ? ` (${uso.condutorDedicadoNome})` : ""} — não atende solicitação de outra pessoa.`,
    }
  }
  const transferencia =
    Boolean(anterior?.veiculo_id) && String(anterior?.veiculo_id) !== veiculoId

  const { data, error } = await admin
    .from("veiculos_agendamentos")
    .update({
      situacao: "atendida",
      atendido: true,
      veiculo_id: veiculoId,
      atendido_por_id: gestorId,
      atendido_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .in("situacao", ["solicitada", "atendida"])
    .select("condutor_id")
  if (error) return { erro: `Não foi possível atender: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Solicitação não encontrada ou já em andamento." }

  if (linha.condutor_id) {
    await notificarUsuario(
      String(linha.condutor_id),
      transferencia ? "Veículo da sua reserva foi trocado" : "Veículo reservado",
      transferencia
        ? `A recepção transferiu sua reserva para outro veículo: ${veiculo.marca_modelo ?? ""} placa ${veiculo.placa ?? "—"}.`
        : `Sua solicitação de veículo foi atendida: ${veiculo.marca_modelo ?? ""} placa ${veiculo.placa ?? "—"}. Retire na sede combinada.`,
      "/painel"
    )
  }
  return {}
}

export async function negarAgendamento(
  id: string,
  gestorId: string,
  motivo: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_agendamentos")
    .update({
      situacao: "negada",
      negado_motivo: motivo,
      atendido_por_id: gestorId,
      atendido_em: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("situacao", "solicitada")
    .select("condutor_id")
  if (error) return { erro: `Não foi possível negar: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Solicitação não encontrada ou já em andamento." }
  if (linha.condutor_id) {
    await notificarUsuario(
      String(linha.condutor_id),
      "Solicitação de veículo negada",
      `Sua solicitação de veículo foi negada. Motivo: ${motivo}`,
      "/painel"
    )
  }
  return {}
}

// ── Movimentações (retirada/devolução) ─────────────────────────────────────

export type Movimentacao = {
  id: string
  veiculo_id: string | null
  veiculoPlaca: string | null
  veiculoModelo: string | null
  condutor_id: string | null
  condutorNome: string | null
  motivo: string | null
  destino: string | null
  sede_retirada: string | null
  sede_devolucao: string | null
  data_retirada: string | null
  data_devolucao: string | null
  /** Instante da saída/devolução — null nas antigas sem horário conhecido. */
  retirada_em: string | null
  devolucao_em: string | null
  hodometro_retirada: number | null
  hodometro_devolucao: number | null
  km_rodado: number | null
  observacao_retorno: string | null
  /** Informada pela recepção na saída (facultativa). */
  previsao_retorno: string | null
  /** Solicitação a que a saída deu baixa (fluxo novo). */
  agendamento_id: string | null
  aberta: boolean
  /** Quem registrou a saída e a devolução; numa conta de função, com quem ocupava o posto. */
  saidaRegistradaPor: string | null
  entradaRegistradaPor: string | null
}

export async function listarMovimentacoes(filtros: {
  veiculoId?: string
  condutorId?: string
  ids?: string[]
  abertas?: boolean
  /**
   * Só a saída em aberto que é a situação ATUAL de um veículo ativo (a última
   * movimentação dele) — exclui as saídas antigas que o Bubble nunca fechou.
   */
  emUsoAgora?: boolean
  limite?: number
}): Promise<Movimentacao[]> {
  const admin = await createAdminClient()
  if (filtros.emUsoAgora) {
    const ultimas = await ultimasMovimentacoes()
    const { data: ativos } = await admin
      .from("veiculos")
      .select("id")
      .eq("emp_proprietaria_id", await tenantAtual())
      .eq("inativo", false)
    const idsAtivos = new Set((ativos ?? []).map((v) => String(v.id)))
    const ids = [...(ultimas ?? new Map<string, UltimaMovimentacao>())]
      .filter(([veiculoId, u]) => u.aberta && idsAtivos.has(veiculoId))
      .map(([, u]) => u.id)
    if (ids.length === 0) return []
    filtros = { ...filtros, ids: filtros.ids ? filtros.ids.filter((i) => ids.includes(i)) : ids }
  }
  const emp = await tenantAtual()
  const consulta = () => {
    let q = admin
      .from("veiculos_disponibilidade")
      .select("*")
      .eq("emp_proprietaria_id", emp)
    if (filtros.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId)
    if (filtros.condutorId) q = q.eq("condutor_id", filtros.condutorId)
    if (filtros.ids) q = q.in("id", filtros.ids)
    if (filtros.abertas) q = q.is("data_devolucao", null)
    // Pela data da saída: o created_at das movimentações migradas é o dia da
    // migração, e ordenar por ele embaralhava o histórico.
    return q
      .order("data_retirada", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .order("id")
  }
  // O PostgREST entrega no máximo 1.000 linhas por vez: o histórico de um
  // carro antigo (limite alto) vem em páginas, sem cortar em silêncio.
  const limite = filtros.limite ?? 100
  const brutos: Record<string, unknown>[] = []
  for (let de = 0; de < limite; de += 1000) {
    const ate = Math.min(de + 999, limite - 1)
    const { data, error } = await consulta().range(de, ate)
    if (error) {
      throw new Error(`Falha ao listar movimentações: ${mensagemErro(error)}`)
    }
    brutos.push(...((data ?? []) as Record<string, unknown>[]))
    if ((data ?? []).length < ate - de + 1) break
  }

  // No mesmo dia, a saída mais tarde vem primeiro (quando o horário é conhecido).
  brutos.sort((a, b) => {
    const dia = String(b.data_retirada ?? "").localeCompare(String(a.data_retirada ?? ""))
    if (dia !== 0) return dia
    return String(b.retirada_em ?? b.created_at ?? "").localeCompare(String(a.retirada_em ?? a.created_at ?? ""))
  })
  return montarMovimentacoes(brutos)
}

/** Linhas cruas de veiculos_disponibilidade → Movimentacao (nomes, placas, autores). */
export async function montarMovimentacoes(
  brutos: Record<string, unknown>[]
): Promise<Movimentacao[]> {
  const admin = await createAdminClient()
  const [nomes, autor] = await Promise.all([
    nomesDosUsuarios(brutos.map((m) => String(m.condutor_id ?? "")).filter(Boolean)),
    rotuladorDeAutores(
      brutos.flatMap((m) => [
        String(m.registrado_por_id ?? ""),
        String(m.devolucao_registrada_por_id ?? ""),
      ])
    ),
  ])
  const veiculoIds = [
    ...new Set(brutos.map((m) => String(m.veiculo_id ?? "")).filter(Boolean)),
  ]
  const veiculos = veiculoIds.length
    ? await admin.from("veiculos").select("id, placa, marca_modelo").in("id", veiculoIds)
    : { data: [] }
  const veiculoPorId = new Map(
    ((veiculos.data ?? []) as Record<string, unknown>[]).map((v) => [String(v.id), v])
  )

  return brutos.map((m) => {
    const veiculo = m.veiculo_id ? veiculoPorId.get(String(m.veiculo_id)) : undefined
    return {
      id: String(m.id),
      veiculo_id: texto(m.veiculo_id),
      veiculoPlaca: texto(veiculo?.placa),
      veiculoModelo: texto(veiculo?.marca_modelo),
      condutor_id: texto(m.condutor_id),
      condutorNome: m.condutor_id ? (nomes.get(String(m.condutor_id)) ?? null) : null,
      motivo: texto(m.motivo),
      destino: texto(m.destino),
      sede_retirada: texto(m.sede_retirada_os) ?? texto(m.sede_retirada),
      sede_devolucao: texto(m.sede_devolucao_os) ?? texto(m.sede_devolucao),
      data_retirada: texto(m.data_retirada),
      data_devolucao: texto(m.data_devolucao),
      retirada_em: texto(m.retirada_em),
      devolucao_em: texto(m.devolucao_em),
      hodometro_retirada: numero(m.hodometro_retirada),
      hodometro_devolucao: numero(m.hodometro_devolucao),
      km_rodado: numero(m.km_rodado),
      observacao_retorno: texto(m.observacao_retorno),
      previsao_retorno: texto(m.previsao_retorno),
      agendamento_id: texto(m.agendamento_id),
      aberta: !m.data_devolucao,
      saidaRegistradaPor: autor(
        texto(m.registrado_por_id),
        texto(m.retirada_em) ?? texto(m.data_retirada) ?? texto(m.created_at)
      ),
      entradaRegistradaPor: autor(
        texto(m.devolucao_registrada_por_id),
        texto(m.devolucao_em) ?? texto(m.data_devolucao)
      ),
    }
  })
}

export type EdicaoMovimentacao = {
  condutor_usuario_id: string | null
  data_retirada: string | null
  /** Instante da saída (data + hora); null = hora não informada. */
  retirada_em: string | null
  devolucao_em: string | null
  hodometro_retirada: number | null
  sede_retirada: string | null
  destino: string | null
  previsao_retorno: string | null
  data_devolucao: string | null
  hodometro_devolucao: number | null
  sede_devolucao: string | null
  observacao_retorno: string | null
}

/**
 * Gestão da frota corrige uma movimentação lançada errado (hodômetro, datas,
 * condutor, sedes…). Recalcula km_rodado e o estado "disponível". Apagar a
 * devolução reabre a movimentação — só se o veículo não tiver outra aberta.
 */
export async function editarMovimentacao(
  id: string,
  dados: EdicaoMovimentacao
): Promise<{ erro?: string }> {
  if (
    dados.hodometro_retirada !== null &&
    dados.hodometro_devolucao !== null &&
    dados.hodometro_devolucao < dados.hodometro_retirada
  ) {
    return { erro: "O hodômetro da devolução não pode ser menor que o da saída." }
  }
  if (
    dados.data_retirada &&
    dados.data_devolucao &&
    dados.data_devolucao < dados.data_retirada
  ) {
    return { erro: "A data da devolução não pode ser anterior à da saída." }
  }
  if (dados.retirada_em && dados.devolucao_em && dados.devolucao_em < dados.retirada_em) {
    return { erro: "O horário da devolução não pode ser anterior ao da saída." }
  }
  if (dados.data_devolucao && dados.hodometro_devolucao === null) {
    return { erro: "Com data de devolução, informe também o hodômetro da devolução." }
  }
  if (!dados.data_devolucao && dados.hodometro_devolucao !== null) {
    return { erro: "Com hodômetro da devolução, informe também a data da devolução." }
  }

  const admin = await createAdminClient()
  const { data: atual } = await admin
    .from("veiculos_disponibilidade")
    .select("id, veiculo_id, data_devolucao")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!atual) return { erro: "Movimentação não encontrada." }

  const reabrindo = Boolean(atual.data_devolucao) && !dados.data_devolucao
  if (reabrindo && atual.veiculo_id) {
    const { count } = await admin
      .from("veiculos_disponibilidade")
      .select("id", { count: "exact", head: true })
      .eq("veiculo_id", atual.veiculo_id)
      .is("data_devolucao", null)
      .not("registrado_por_id", "is", null)
      .neq("id", id)
    if ((count ?? 0) > 0) {
      return { erro: "O veículo já tem outra movimentação em aberto — não dá para reabrir esta." }
    }
  }
  if (dados.condutor_usuario_id) {
    const condutor = await buscarCondutorDoUsuario(dados.condutor_usuario_id)
    if (!condutor) return { erro: "O condutor escolhido não tem cadastro de condutor." }
  }

  const kmRodado =
    dados.hodometro_retirada !== null && dados.hodometro_devolucao !== null
      ? dados.hodometro_devolucao - dados.hodometro_retirada
      : null
  const { error } = await gravarMovimentacao("update", id, {
      condutor_id: dados.condutor_usuario_id,
      data_retirada: dados.data_retirada,
      retirada_em: dados.retirada_em,
      devolucao_em: dados.data_devolucao ? dados.devolucao_em : null,
      hodometro_retirada: dados.hodometro_retirada,
      sede_retirada_os: dados.sede_retirada,
      sede_retirada: dados.sede_retirada,
      destino: dados.destino,
      previsao_retorno: dados.previsao_retorno,
      data_devolucao: dados.data_devolucao,
      hodometro_devolucao: dados.hodometro_devolucao,
      sede_devolucao_os: dados.sede_devolucao,
      sede_devolucao: dados.sede_devolucao,
      observacao_retorno: dados.observacao_retorno,
      km_rodado: kmRodado,
      disponivel: Boolean(dados.data_devolucao),
      updated_at: new Date().toISOString(),
  })
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  return {}
}

/**
 * Gestão da frota exclui uma movimentação lançada por engano (saída duplicada,
 * veículo errado). A situação do veículo sai da movimentação anterior, então
 * nada mais precisa ser recalculado. Se a saída deu baixa num agendamento, a
 * solicitação volta a "atendida" (aguardando retirada) — a gestão decide se
 * cancela. Não há lixeira: o registro some.
 */
export async function excluirMovimentacao(
  id: string
): Promise<{ veiculoId?: string; agendamentoReaberto?: boolean; erro?: string }> {
  const admin = await createAdminClient()
  const { data: mov } = await admin
    .from("veiculos_disponibilidade")
    .select("id, veiculo_id, agendamento_id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!mov) return { erro: "Movimentação não encontrada." }

  const { error } = await admin.from("veiculos_disponibilidade").delete().eq("id", id)
  if (error) {
    // Chave estrangeira de outro registro (legado) apontando para esta.
    if (error.code === "23503") {
      return { erro: "Outro registro depende desta movimentação — ela não pode ser excluída. Corrija os dados em vez de excluir." }
    }
    return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  }

  let agendamentoReaberto = false
  if (mov.agendamento_id) {
    const { data: reaberto } = await admin
      .from("veiculos_agendamentos")
      .update({ situacao: "atendida", updated_at: new Date().toISOString() })
      .eq("id", mov.agendamento_id)
      .in("situacao", ["retirada", "concluida"])
      .select("id")
    agendamentoReaberto = (reaberto ?? []).length > 0
  }
  return { veiculoId: mov.veiculo_id ? String(mov.veiculo_id) : undefined, agendamentoReaberto }
}

/**
 * Grava em veiculos_disponibilidade. Sem supabase/veiculos-horarios-situacao.sql
 * as colunas de horário não existem: repete sem elas em vez de falhar.
 */
async function gravarMovimentacao(
  operacao: "insert" | "update",
  id: string | null,
  campos: Record<string, unknown>,
  opcoes: { soAberta?: boolean } = {}
): Promise<{ error: { message: string; code?: string } | null }> {
  const admin = await createAdminClient()
  const executar = async (c: Record<string, unknown>) => {
    if (operacao === "insert") {
      return admin.from("veiculos_disponibilidade").insert(c)
    }
    let q = admin.from("veiculos_disponibilidade").update(c).eq("id", id ?? "")
    if (opcoes.soAberta) q = q.is("data_devolucao", null)
    return q
  }
  let { error } = await executar(campos)
  // Sem supabase/contas-funcao.sql: grava sem quem registrou a devolução.
  if (error && esquemaAusente(error) && "devolucao_registrada_por_id" in campos) {
    campos = { ...campos }
    delete campos.devolucao_registrada_por_id
    ;({ error } = await executar(campos))
  }
  if (error && esquemaAusente(error) && ("retirada_em" in campos || "devolucao_em" in campos)) {
    const semHorario = { ...campos }
    delete semHorario.retirada_em
    delete semHorario.devolucao_em
    return { error: (await executar(semHorario)).error }
  }
  return { error }
}

/** A devolução mais recente do veículo — ponto de partida do hodômetro na saída. */
export async function ultimaEntradaDoVeiculo(veiculoId: string): Promise<{
  hodometro: number
  data: string | null
  em: string | null
  sede: string | null
  condutorNome: string | null
} | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // A última movimentação (pela saída, como no histórico) — não a devolução de
  // data mais recente: uma devolução lançada com a data errada passava na frente.
  const { data: ultima } = await admin
    .from("veiculos_ultima_movimentacao")
    .select("*")
    .eq("emp_proprietaria_id", emp)
    .eq("veiculo_id", veiculoId)
    .maybeSingle()
  let l = ultima && numero(ultima.hodometro_devolucao) !== null ? (ultima as Record<string, unknown>) : null
  if (!l) {
    const { data, error } = await admin
      .from("veiculos_disponibilidade")
      .select("*")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .not("hodometro_devolucao", "is", null)
      .order("data_retirada", { ascending: false, nullsFirst: false })
      .order("retirada_em", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(1)
    if (error || !data?.length) return null
    l = data[0] as Record<string, unknown>
  }
  const hodometro = numero(l.hodometro_devolucao)
  if (hodometro === null) return null
  const nomes = l.condutor_id ? await nomesDosUsuarios([String(l.condutor_id)]) : new Map<string, string>()
  return {
    hodometro,
    data: texto(l.data_devolucao),
    em: texto(l.devolucao_em),
    sede: texto(l.sede_devolucao_os) ?? texto(l.sede_devolucao),
    condutorNome: l.condutor_id ? (nomes.get(String(l.condutor_id)) ?? null) : null,
  }
}

export type NovaRetirada = {
  /** Solicitação atendida que origina a retirada (null = retirada avulsa). */
  agendamento_id: string | null
  veiculo_id: string
  condutor_usuario_id: string
  hodometro: number
  sede: string
  motivo: string | null
  destino: string | null
  /** Facultativa — a recepção informa quando o condutor souber. */
  previsao_retorno: string | null
  registrado_por_id: string
  /** Quem registra conferiu o km menor que o da última devolução. */
  kmConfirmado?: boolean
}

/**
 * SAÍDA do veículo, registrada pela recepção (controle de acesso). Pode
 * nascer de uma solicitação (atendida, ou ainda só solicitada — aí a saída
 * vale como atendimento) ou ser avulsa.
 */
export async function registrarRetirada(
  nova: NovaRetirada
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()

  const { data: veiculo } = await admin
    .from("veiculos")
    .select("id, inativo, manutencao")
    .eq("id", nova.veiculo_id)
    .maybeSingle()
  if (!veiculo) return { erro: "Veículo não encontrado." }
  if (veiculo.inativo === true) return { erro: "Este veículo está inativo." }
  if (veiculo.manutencao === true) return { erro: "Este veículo está em manutenção." }

  const ultima = (await ultimasMovimentacoes(nova.veiculo_id))?.get(nova.veiculo_id)
  if (ultima?.aberta) {
    return { erro: "Este veículo está fora: registre a devolução antes de uma nova saída." }
  }
  // Km menor que o da última devolução é quase sempre um dígito a menos
  // (4.835 por 48.350): só passa com a conferência marcada.
  // A referência é o último hodômetro registrado do carro (saída, devolução,
  // abastecimento, checklist ou manutenção — o mais recente).
  const kmAtual = await hodometroAtual(nova.veiculo_id).catch(() => null)
  if (kmAtual !== null && nova.hodometro < kmAtual && !nova.kmConfirmado) {
    return {
      erro: `O hodômetro da saída (${nova.hodometro.toLocaleString("pt-BR")} km) é menor que o último registrado deste carro (${kmAtual.toLocaleString("pt-BR")} km). Confira o painel; se estiver certo, marque a conferência abaixo do campo.`,
    }
  }

  const condutor = await buscarCondutorDoUsuario(nova.condutor_usuario_id)
  if (!condutor?.autorizado) {
    return { erro: "O condutor não está autorizado a dirigir." }
  }
  if (condutor.cnhVencida) return { erro: "A CNH do condutor está vencida." }

  // A saída vinculada a uma solicitação é a dessa pessoa: trocar o condutor
  // daria baixa no pedido de quem não saiu.
  if (nova.agendamento_id) {
    const { data: pedido } = await admin
      .from("veiculos_agendamentos")
      .select("condutor_id, situacao")
      .eq("id", nova.agendamento_id)
      .maybeSingle()
    if (!pedido || !["solicitada", "atendida"].includes(String(pedido.situacao))) {
      return { erro: "A solicitação escolhida não está mais aberta. Recarregue a página." }
    }
    if (pedido.condutor_id && String(pedido.condutor_id) !== nova.condutor_usuario_id) {
      return { erro: "O condutor é diferente do da solicitação escolhida. Escolha a solicitação certa ou registre uma saída avulsa." }
    }
  }
  // Carro de locação de uso dedicado sai só com o condutor dele.
  const { data: comContrato } = await admin
    .from("veiculos")
    .select("contrato_aluguel_id")
    .eq("id", nova.veiculo_id)
    .maybeSingle()
  const contratoDoCarro = texto(comContrato?.contrato_aluguel_id)
  if (contratoDoCarro) {
    const uso = (await usoDosContratos([contratoDoCarro])).get(contratoDoCarro)
    if (uso?.usoLocacao === "dedicado" && uso.condutorDedicadoId && uso.condutorDedicadoId !== nova.condutor_usuario_id) {
      return {
        erro: `Este carro é de uso dedicado${uso.condutorDedicadoNome ? ` (${uso.condutorDedicadoNome})` : ""} — não sai com outro condutor.`,
      }
    }
  }

  const { error } = await gravarMovimentacao("insert", null, {
    agendamento_id: nova.agendamento_id,
    veiculo_id: nova.veiculo_id,
    condutor_id: nova.condutor_usuario_id,
    data_retirada: hojeSP(),
    retirada_em: new Date().toISOString(),
    hodometro_retirada: nova.hodometro,
    sede_retirada_os: nova.sede,
    sede_retirada: nova.sede,
    motivo: nova.motivo,
    destino: nova.destino,
    previsao_retorno: nova.previsao_retorno,
    disponivel: false,
    manutencao: false,
    registrado_por_id: nova.registrado_por_id,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível registrar a retirada: ${mensagemErro(error)}` }
  }

  if (nova.agendamento_id) {
    // Baixa da solicitação: vira 'retirada' com o veículo que de fato saiu.
    // Se ainda estava só 'solicitada', a saída vale como atendimento.
    const agora = new Date().toISOString()
    await admin
      .from("veiculos_agendamentos")
      .update({
        situacao: "retirada",
        atendido: true,
        veiculo_id: nova.veiculo_id,
        atendido_por_id: nova.registrado_por_id,
        atendido_em: agora,
        updated_at: agora,
      })
      .eq("id", nova.agendamento_id)
      .in("situacao", ["solicitada", "atendida"])
  }
  return {}
}

export type Devolucao = {
  movimentacao_id: string
  hodometro: number
  sede: string
  observacao: string | null
  /** Quem registra confirmou o km fora do normal (ver KM_POR_HORA_LIMITE). */
  kmConfirmado?: boolean
  /** Quem registra a devolução (a recepção). */
  registradoPorId?: string
}

export async function registrarDevolucao(
  dev: Devolucao
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: mov } = await admin
    .from("veiculos_disponibilidade")
    .select("id, hodometro_retirada, agendamento_id, data_devolucao, data_retirada, retirada_em")
    .eq("id", dev.movimentacao_id)
    .maybeSingle()
  if (!mov) return { erro: "Movimentação não encontrada." }
  if (mov.data_devolucao) return { erro: "Esta movimentação já foi devolvida." }
  const hodometroRetirada = numero(mov.hodometro_retirada)
  if (hodometroRetirada !== null && dev.hodometro < hodometroRetirada) {
    return {
      erro: `O hodômetro da devolução (${dev.hodometro}) não pode ser menor que o da retirada (${hodometroRetirada}).`,
    }
  }

  // Km anormal (mais de KM_POR_HORA_LIMITE por hora com o veículo): grava, mas
  // só com a confirmação de quem registra — e a confirmação fica na observação,
  // para a gestão conferir depois.
  const anormal = quilometragemAnormal({
    hodometroSaida: hodometroRetirada,
    hodometroEntrada: dev.hodometro,
    dataSaida: texto(mov.data_retirada),
    saidaEm: texto(mov.retirada_em),
  })
  if (anormal && !dev.kmConfirmado) {
    return {
      erro: `Quilometragem fora do normal: ${anormal.kmRodados.toLocaleString("pt-BR")} km em ${duracaoBR(anormal.horas)} (média de ${Math.round(anormal.media)} km/h). Confira o hodômetro ou confirme que o valor está certo.`,
    }
  }
  const observacao = anormal
    ? [
        dev.observacao,
        `Km fora do normal confirmado na devolução: ${anormal.kmRodados.toLocaleString("pt-BR")} km em ${duracaoBR(anormal.horas)} (média de ${Math.round(anormal.media)} km/h) — o hodômetro pode estar errado.`,
      ]
        .filter(Boolean)
        .join(" · ")
    : dev.observacao

  const { error } = await gravarMovimentacao("update", dev.movimentacao_id, {
      data_devolucao: hojeSP(),
      devolucao_em: new Date().toISOString(),
      hodometro_devolucao: dev.hodometro,
      sede_devolucao_os: dev.sede,
      sede_devolucao: dev.sede,
      km_rodado:
        hodometroRetirada !== null ? dev.hodometro - hodometroRetirada : null,
      observacao_retorno: observacao,
      disponivel: true,
      ...(dev.registradoPorId ? { devolucao_registrada_por_id: dev.registradoPorId } : {}),
      updated_at: new Date().toISOString(),
  }, { soAberta: true })
  if (error) return { erro: `Não foi possível registrar a devolução: ${mensagemErro(error)}` }

  if (mov.agendamento_id) {
    await admin
      .from("veiculos_agendamentos")
      .update({ situacao: "concluida", updated_at: new Date().toISOString() })
      .eq("id", mov.agendamento_id)
  }
  return {}
}

// ── Abastecimentos ─────────────────────────────────────────────────────────

export type Abastecimento = {
  id: string
  veiculo_id: string | null
  veiculoPlaca: string | null
  usuarioNome: string | null
  posto: string | null
  cidade: string | null
  combustivel: string | null
  volume: number | null
  valor: number | null
  hodometro: number | null
  data_hora: string | null
  legado: boolean
  usuario_id: string | null
  /** Placa como veio no relatório (supabase/abastecimentos-nao-identificados.sql). */
  placaInformada: string | null
  /** Motorista como veio no relatório, quando não foi identificado. */
  condutorInformado: string | null
  lote_id: string | null
  /** Cupom guardado (bucket 'veiculos') — lançamentos pelo bot do Telegram. */
  comprovanteUrl: string | null
}

export const ABASTECIMENTOS_POR_PAGINA = 50

export const ORDENS_ABASTECIMENTO = ["data", "valor", "litros", "hodometro", "posto"] as const
export type OrdemAbastecimento = (typeof ORDENS_ABASTECIMENTO)[number]
const COLUNA_ORDEM: Record<OrdemAbastecimento, string> = {
  data: "data_hora_abastecimento",
  valor: "valor_abastecimento",
  litros: "volume_abastecido",
  hodometro: "hodometro",
  posto: "posto",
}

export async function listarAbastecimentos(filtros: {
  /** id do veículo, ou "sem" para os lançamentos sem veículo identificado. */
  veiculoId?: string
  /** id do condutor, ou "sem" para os lançamentos sem condutor. */
  condutorId?: string
  busca?: string
  /** YYYY-MM-DD, dia de São Paulo. */
  de?: string
  ate?: string
  ordem?: OrdemAbastecimento
  dir?: "asc" | "desc"
  pagina?: number
  porPagina?: number
}): Promise<{
  linhas: Abastecimento[]
  total: number
  pagina: number
  totalPaginas: number
}> {
  const admin = await createAdminClient()
  const pagina = Math.max(1, filtros.pagina ?? 1)
  const porPagina = filtros.porPagina && filtros.porPagina > 0 ? filtros.porPagina : ABASTECIMENTOS_POR_PAGINA
  let q = admin
    .from("veiculos_abastecimentos")
    .select("*", { count: "exact" })
    .eq("emp_proprietaria_id", await tenantAtual())
  if (filtros.veiculoId === "sem") q = q.is("veiculo_id", null)
  else if (filtros.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId)
  if (filtros.condutorId === "sem") q = q.is("usuario_id", null)
  else if (filtros.condutorId) q = q.eq("usuario_id", filtros.condutorId)
  if (filtros.de && /^\d{4}-\d{2}-\d{2}$/.test(filtros.de)) {
    q = q.gte("data_hora_abastecimento", `${filtros.de}T00:00:00-03:00`)
  }
  if (filtros.ate && /^\d{4}-\d{2}-\d{2}$/.test(filtros.ate)) {
    q = q.lte("data_hora_abastecimento", `${filtros.ate}T23:59:59-03:00`)
  }
  const busca = (filtros.busca ?? "").trim().replace(/[,()]/g, " ").trim()
  if (busca) {
    const placa = busca.toUpperCase().replace(/[^A-Z0-9]/g, "")
    // A placa do veículo vinculado mora em `veiculos`, não no lançamento: a
    // frota é pequena, então compara a placa normalizada (sem hífen) aqui.
    let idsPorPlaca: string[] = []
    if (placa.length >= 3) {
      const { data: frota } = await admin
        .from("veiculos")
        .select("id, placa")
        .eq("emp_proprietaria_id", await tenantAtual())
      idsPorPlaca = ((frota ?? []) as { id: string; placa: string | null }[])
        .filter((v) => (v.placa ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").includes(placa))
        .map((v) => v.id)
    }
    q = q.or(
      [
        `posto.ilike.%${busca}%`,
        `cidade.ilike.%${busca}%`,
        `combustivel.ilike.%${busca}%`,
        `condutor_informado.ilike.%${busca}%`,
        ...(placa.length >= 3 ? [`placa_informada.ilike.%${placa}%`] : []),
        ...(idsPorPlaca.length > 0 ? [`veiculo_id.in.(${idsPorPlaca.join(",")})`] : []),
      ].join(",")
    )
  }

  const ordem = filtros.ordem && ORDENS_ABASTECIMENTO.includes(filtros.ordem) ? filtros.ordem : "data"
  const de = (pagina - 1) * porPagina
  const { data, error, count } = await q
    .order(COLUNA_ORDEM[ordem], { ascending: filtros.dir === "asc", nullsFirst: false })
    .order("id")
    .range(de, de + porPagina - 1)
  if (error) {
    if (esquemaAusente(error)) {
      return { linhas: [], total: 0, pagina: 1, totalPaginas: 1 }
    }
    throw new Error(`Falha ao listar abastecimentos: ${mensagemErro(error)}`)
  }
  const total = count ?? 0
  return {
    linhas: await montarAbastecimentos((data ?? []) as Record<string, unknown>[]),
    total,
    pagina,
    totalPaginas: Math.max(1, Math.ceil(total / porPagina)),
  }
}

/** Linhas cruas de veiculos_abastecimentos → Abastecimento (nome e placa). */
export async function montarAbastecimentos(
  brutos: Record<string, unknown>[]
): Promise<Abastecimento[]> {
  const admin = await createAdminClient()
  const nomes = await nomesDosUsuarios(
    brutos.map((a) => String(a.usuario_id ?? "")).filter(Boolean)
  )
  const veiculoIds = [
    ...new Set(brutos.map((a) => String(a.veiculo_id ?? "")).filter(Boolean)),
  ]
  const veiculos = veiculoIds.length
    ? await admin.from("veiculos").select("id, placa").in("id", veiculoIds)
    : { data: [] }
  const placaPorId = new Map(
    ((veiculos.data ?? []) as Record<string, unknown>[]).map((v) => [
      String(v.id),
      texto(v.placa),
    ])
  )

  return brutos.map((a) => ({
      id: String(a.id),
      veiculo_id: texto(a.veiculo_id),
      veiculoPlaca: a.veiculo_id
        ? (placaPorId.get(String(a.veiculo_id)) ?? null)
        : null,
      usuarioNome: a.usuario_id ? (nomes.get(String(a.usuario_id)) ?? null) : null,
      posto: texto(a.posto),
      cidade: texto(a.cidade),
      combustivel: texto(a.combustivel),
      volume: numero(a.volume_abastecido),
      valor: numero(a.valor_abastecimento),
      hodometro: numero(a.hodometro),
      data_hora: texto(a.data_hora_abastecimento),
      legado: Boolean(a.bubble_id),
      usuario_id: texto(a.usuario_id),
      placaInformada: texto(a.placa_informada),
      condutorInformado: texto(a.condutor_informado),
      lote_id: texto(a.lote_id),
      comprovanteUrl: texto(a.comprovante_url),
    }))
}

export type NovoAbastecimento = {
  veiculo_id: string
  condutor_usuario_id: string
  posto: string
  cidade: string | null
  combustivel: string
  volume: number
  valor: number
  hodometro: number
  data_hora: string
  lote_id?: string | null
  /** Cupom no bucket 'veiculos' (o bot do Telegram manda; o painel não). */
  comprovante_url?: string | null
}

/** Lançamento novo — sempre com veículo + hodômetro (decisão 2026-07-19). */
/**
 * Conferência do lançamento manual: o veículo é da frota, o km não é zero nem
 * menor que o último km registrado do carro ATÉ aquele momento (saída,
 * devolução, abastecimento, checklist ou manutenção — o lançamento pode ser
 * de dias atrás), e o mesmo abastecimento (carro, instante e valor) não entra
 * duas vezes. Km menor só passa com a conferência marcada (`campo` avisa o
 * formulário para mostrá-la).
 */
export async function conferirAbastecimentoManual(
  veiculoId: string,
  hodometro: number,
  dataHora: string,
  valor: number,
  kmConfirmado = false
): Promise<{ erro: string; campo?: string } | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: veiculo } = await admin
    .from("veiculos")
    .select("id")
    .eq("id", veiculoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!veiculo) return { erro: "Veículo não encontrado na frota." }
  if (hodometro <= 0) return { erro: "Informe o hodômetro do painel (não pode ser zero).", campo: "hodometro" }
  const instante = new Date(dataHora).toISOString()
  const limite = momentoKm(instante)
  const antes = limite ? await leituraAte(veiculoId, limite).catch(() => null) : null
  if (antes && hodometro < antes.km && !kmConfirmado) {
    return {
      erro: `O hodômetro (${hodometro.toLocaleString("pt-BR")} km) é menor que o último registrado deste carro até essa hora: ${descreverLeitura(antes)}. Confira o painel; se estiver certo, marque a conferência abaixo do campo.`,
      campo: "confirmar_km",
    }
  }
  const { data: igual } = await admin
    .from("veiculos_abastecimentos")
    .select("id")
    .eq("veiculo_id", veiculoId)
    .eq("data_hora_abastecimento", instante)
    .eq("valor_abastecimento", valor)
    .limit(1)
  if ((igual ?? []).length > 0) return { erro: "Este abastecimento já foi lançado (mesmo carro, data, hora e valor)." }
  return null
}

export async function criarAbastecimento(
  novo: NovoAbastecimento
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("veiculos_abastecimentos").insert({
    veiculo_id: novo.veiculo_id,
    usuario_id: novo.condutor_usuario_id,
    posto: novo.posto,
    cidade: novo.cidade,
    combustivel: novo.combustivel,
    volume_abastecido: novo.volume,
    valor_abastecimento: novo.valor,
    hodometro: novo.hodometro,
    data_hora_abastecimento: novo.data_hora,
    lote_id: novo.lote_id ?? null,
    ...(novo.comprovante_url ? { comprovante_url: novo.comprovante_url } : {}),
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível lançar o abastecimento: ${mensagemErro(error)}` }
  }
  return {}
}

export type LinhaImportacao = {
  placa: string
  condutor_usuario_id: string | null
  /** Como veio no relatório (só a leitura pela IA preenche). */
  placa_informada?: string | null
  condutor_informado?: string | null
  posto: string
  cidade: string | null
  combustivel: string
  volume: number
  valor: number
  hodometro: number | null
  data_hora: string
}

/** Importa a fatura/planilha em lote; tudo-ou-nada por validação prévia. */
export async function importarAbastecimentos(
  linhas: LinhaImportacao[],
  arquivoNome: string,
  importadorId: string
): Promise<{ importados?: number; repetidos?: number; erro?: string }> {
  if (linhas.length === 0) return { erro: "Nenhuma linha válida para importar." }
  const admin = await createAdminClient()

  // Resolve as placas de uma vez, pela chave da placa: "ABC-1234", "ABC1234"
  // e a forma Mercosul "ABC1C34" são o mesmo carro.
  const { data: veiculos, error: erroVeiculos } = await admin
    .from("veiculos")
    .select("id, placa")
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("placa", "is", null)
  if (erroVeiculos) {
    return { erro: `Falha ao conferir as placas: ${mensagemErro(erroVeiculos)}` }
  }
  const veiculoPorPlaca = new Map(
    (veiculos ?? []).map((v) => [chavePlaca(String(v.placa)), String(v.id)])
  )
  const placas = [...new Set(linhas.map((l) => l.placa.toUpperCase()))]
  const desconhecidas = placas.filter((p) => !veiculoPorPlaca.has(chavePlaca(p)))
  if (desconhecidas.length > 0) {
    return {
      erro: `Placas não encontradas na frota: ${desconhecidas.join(", ")}. Cadastre os veículos ou corrija o arquivo.`,
    }
  }
  const resolvidas = linhas.map((l) => ({ ...l, veiculo_id: veiculoPorPlaca.get(chavePlaca(l.placa))! }))

  // Importar o mesmo arquivo de novo não duplica: lançamento já gravado com o
  // mesmo veículo, instante, valor e litros fica de fora. Dois abastecimentos
  // iguais no mesmo dia, em horas diferentes, continuam entrando.
  const chave = (veiculoId: string, instante: string, valor: number, litros: number) =>
    `${veiculoId}|${Date.parse(instante)}|${Math.round(valor * 100)}|${Math.round(litros * 1000)}`
  const instantes = resolvidas.map((l) => Date.parse(l.data_hora)).filter(Number.isFinite)
  const jaGravados = new Set<string>()
  if (instantes.length > 0) {
    const existentes = await lerEmLotes((de, ate) =>
      admin
        .from("veiculos_abastecimentos")
        .select("veiculo_id, data_hora_abastecimento, valor_abastecimento, volume_abastecido")
        .in("veiculo_id", [...new Set(resolvidas.map((l) => l.veiculo_id))])
        .gte("data_hora_abastecimento", new Date(Math.min(...instantes)).toISOString())
        .lte("data_hora_abastecimento", new Date(Math.max(...instantes)).toISOString())
        .order("id")
        .range(de, ate)
    )
    for (const e of existentes) {
      jaGravados.add(
        chave(
          String(e.veiculo_id),
          String(e.data_hora_abastecimento),
          Number(e.valor_abastecimento) || 0,
          Number(e.volume_abastecido) || 0
        )
      )
    }
  }
  const novas = resolvidas.filter(
    (l) => !jaGravados.has(chave(l.veiculo_id, l.data_hora, l.valor, l.volume))
  )
  const repetidos = resolvidas.length - novas.length
  if (novas.length === 0) {
    return { erro: "Todas as linhas deste arquivo já estavam lançadas — nada foi importado." }
  }
  const r = await gravarLoteAbastecimentos(novas, arquivoNome, importadorId)
  return r.erro ? r : { ...r, repetidos }
}

/**
 * Grava um lote de abastecimentos com o veículo já resolvido — um registro em
 * `veiculos_abastecimentos_lotes` para o arquivo e as linhas ligadas a ele.
 * Usado pela importação do CSV e pela leitura do relatório com IA.
 */
export async function gravarLoteAbastecimentos(
  linhas: (Omit<LinhaImportacao, "placa"> & { veiculo_id: string | null })[],
  arquivoNome: string,
  importadorId: string
): Promise<{ importados?: number; erro?: string }> {
  if (linhas.length === 0) return { erro: "Nenhuma linha válida para importar." }
  const admin = await createAdminClient()
  const { data: lote, error: erroLote } = await admin
    .from("veiculos_abastecimentos_lotes")
    .insert({
      arquivo_nome: arquivoNome,
      importado_por_id: importadorId,
      qtd_linhas: linhas.length,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (erroLote || !lote) {
    if (esquemaAusente(erroLote)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível abrir o lote: ${mensagemErro(erroLote)}` }
  }

  const empId = await tenantAtual()
  const { error } = await admin.from("veiculos_abastecimentos").insert(
    linhas.map((l) => ({
      veiculo_id: l.veiculo_id,
      usuario_id: l.condutor_usuario_id,
      posto: l.posto,
      cidade: l.cidade,
      combustivel: l.combustivel,
      volume_abastecido: l.volume,
      valor_abastecimento: l.valor,
      hodometro: l.hodometro,
      data_hora_abastecimento: l.data_hora,
      lote_id: lote.id,
      emp_proprietaria_id: empId,
      // Só quando vier: a importação do CSV não tem (e roda sem o SQL novo).
      ...(l.placa_informada !== undefined ? { placa_informada: l.placa_informada } : {}),
      ...(l.condutor_informado !== undefined ? { condutor_informado: l.condutor_informado } : {}),
    }))
  )
  if (error) {
    await admin.from("veiculos_abastecimentos_lotes").delete().eq("id", lote.id)
    return { erro: `Não foi possível importar: ${mensagemErro(error)}` }
  }
  return { importados: linhas.length }
}

// ── Edição de um lançamento ─────────────────────────────────────────────────

export async function obterAbastecimento(id: string): Promise<Abastecimento | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_abastecimentos")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error || !data) return null
  return (await montarAbastecimentos([data as Record<string, unknown>]))[0] ?? null
}

export type EdicaoAbastecimento = {
  veiculo_id: string | null
  condutor_usuario_id: string | null
  posto: string
  cidade: string | null
  combustivel: string
  volume: number
  valor: number
  hodometro: number | null
  data_hora: string
}

/**
 * Corrige um lançamento. Com `aplicarPlaca`, o veículo escolhido vai também
 * para todos os lançamentos SEM veículo com a mesma placa informada; com
 * `aplicarCondutor`, o condutor vai para todos os sem condutor com o mesmo
 * nome informado. Devolve quantos outros lançamentos foram vinculados.
 */
export async function atualizarAbastecimento(
  id: string,
  dados: EdicaoAbastecimento,
  opcoes: { aplicarPlaca: boolean; aplicarCondutor: boolean }
): Promise<{ erro?: string; outrosVeiculo?: number; outrosCondutor?: number }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const atual = await obterAbastecimento(id)
  if (!atual) return { erro: "Lançamento não encontrado." }
  if (dados.veiculo_id) {
    const { data: v } = await admin
      .from("veiculos")
      .select("id")
      .eq("id", dados.veiculo_id)
      .eq("emp_proprietaria_id", emp)
      .maybeSingle()
    if (!v) return { erro: "Veículo inválido." }
  }
  const { error } = await admin
    .from("veiculos_abastecimentos")
    .update({
      veiculo_id: dados.veiculo_id,
      usuario_id: dados.condutor_usuario_id,
      posto: dados.posto,
      cidade: dados.cidade,
      combustivel: dados.combustivel,
      volume_abastecido: dados.volume,
      valor_abastecimento: dados.valor,
      hodometro: dados.hodometro,
      data_hora_abastecimento: dados.data_hora,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }

  let outrosVeiculo = 0
  if (opcoes.aplicarPlaca && dados.veiculo_id && atual.placaInformada) {
    const { data } = await admin
      .from("veiculos_abastecimentos")
      .update({ veiculo_id: dados.veiculo_id, updated_at: new Date().toISOString() })
      .eq("emp_proprietaria_id", emp)
      .is("veiculo_id", null)
      .eq("placa_informada", atual.placaInformada)
      .neq("id", id)
      .select("id")
    outrosVeiculo = (data ?? []).length
  }
  let outrosCondutor = 0
  if (opcoes.aplicarCondutor && dados.condutor_usuario_id && atual.condutorInformado) {
    const { data } = await admin
      .from("veiculos_abastecimentos")
      .update({ usuario_id: dados.condutor_usuario_id, updated_at: new Date().toISOString() })
      .eq("emp_proprietaria_id", emp)
      .is("usuario_id", null)
      .eq("condutor_informado", atual.condutorInformado)
      .neq("id", id)
      .select("id")
    outrosCondutor = (data ?? []).length
  }
  return { outrosVeiculo, outrosCondutor }
}

export async function excluirAbastecimento(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_abastecimentos")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Lançamento não encontrado." }
  return {}
}

/** Quantos OUTROS lançamentos sem veículo têm a placa / sem condutor têm o nome. */
export async function contarPendentesDeVinculo(
  placa: string | null,
  condutor: string | null,
  excetoId: string
): Promise<{ placa: number; condutor: number }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const contar = async (coluna: "placa_informada" | "condutor_informado", valor: string, vazia: string) => {
    const { count } = await admin
      .from("veiculos_abastecimentos")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .is(vazia, null)
      .eq(coluna, valor)
      .neq("id", excetoId)
    return count ?? 0
  }
  return {
    placa: placa ? await contar("placa_informada", placa, "veiculo_id") : 0,
    condutor: condutor ? await contar("condutor_informado", condutor, "usuario_id") : 0,
  }
}

export type ConsumoVeiculo = {
  totalGasto: number
  totalLitros: number
  kmRodados: number | null
  kmPorLitro: number | null
  lancamentos: number
}

/** Indicadores por veículo — só lançamentos novos (com hodômetro). */
export async function consumoDoVeiculo(
  veiculoId: string
): Promise<ConsumoVeiculo | null> {
  const admin = await createAdminClient()
  let linhas: Record<string, unknown>[]
  try {
    linhas = await lerEmLotes((de, ate) =>
      admin
        .from("veiculos_abastecimentos")
        .select("volume_abastecido, valor_abastecimento, hodometro")
        .eq("veiculo_id", veiculoId)
        .order("data_hora_abastecimento", { ascending: true })
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return null
    throw new Error(`Falha ao calcular consumo: ${mensagemErro(e)}`)
  }
  if (linhas.length === 0) return null

  const totalGasto = linhas.reduce(
    (s, l) => s + (numero(l.valor_abastecimento) ?? 0),
    0
  )
  const totalLitros = linhas.reduce(
    (s, l) => s + (numero(l.volume_abastecido) ?? 0),
    0
  )
  // km/l pelo método do tanque cheio: só lançamentos com hodômetro, em ordem
  // de km; os litros do primeiro não contam (encheram o que rodou antes da
  // janela). Resultado fora de 1 a 50 km/l é erro de digitação — não mostra.
  const comKm = linhas
    .map((l) => ({ km: numero(l.hodometro), litros: numero(l.volume_abastecido) ?? 0 }))
    .filter((l): l is { km: number; litros: number } => l.km !== null && l.km > 0)
    .sort((x, y) => x.km - y.km)
  const kmRodados =
    comKm.length >= 2 ? comKm[comKm.length - 1].km - comKm[0].km : null
  const litrosDaJanela = comKm.slice(1).reduce((t, l) => t + l.litros, 0)
  const kmLitroBruto =
    kmRodados !== null && litrosDaJanela > 0 && kmRodados > 0
      ? kmRodados / litrosDaJanela
      : null
  const kmPorLitro =
    kmLitroBruto !== null && kmLitroBruto >= 1 && kmLitroBruto <= 50
      ? Math.round(kmLitroBruto * 10) / 10
      : null
  return {
    totalGasto: Math.round(totalGasto * 100) / 100,
    totalLitros: Math.round(totalLitros * 100) / 100,
    kmRodados,
    kmPorLitro,
    lancamentos: linhas.length,
  }
}

// ── Indicadores de uso do veículo ──────────────────────────────────────────

export type CondutorIndicador = {
  id: string
  nome: string
  km: number
  usos: number
  dias: number
}

export type IndicadoresVeiculo = {
  /** Movimentações (retiradas) registradas, legado incluído. */
  usos: number
  usosAbertos: number
  kmTotal: number
  km12Meses: number
  /** Soma dos dias fora da garagem (mesmo dia conta 1). */
  diasFora: number
  mediaKmPorUso: number | null
  mediaDiasPorUso: number | null
  ultimoUsoEm: string | null
  /** Top 5 por quilometragem rodada. */
  condutoresPorKm: CondutorIndicador[]
  /** Top 5 por dias com o veículo. */
  condutoresPorDias: CondutorIndicador[]
}

function diasEntre(inicio: string, fim: string): number {
  const ms = Date.parse(fim) - Date.parse(inicio)
  if (!Number.isFinite(ms) || ms < 0) return 1
  return Math.floor(ms / 86_400_000) + 1
}

/**
 * Um uso acima disto é erro de digitação de hodômetro (o legado tem usos de
 * 78 mil km) — fica fora das somas para não distorcer o ranking.
 */
export const KM_MAX_POR_USO = 10_000

/**
 * Indicadores calculados sobre TODAS as movimentações do veículo (o legado do
 * Bubble tem km_rodado, datas e condutor preenchidos). Movimentação aberta do
 * fluxo novo conta os dias até hoje; aberta LEGADA (sem devolução registrada
 * no Bubble, há anos) conta só o dia da saída — senão inflaria os dias fora.
 */
export async function indicadoresDoVeiculo(
  veiculoId: string
): Promise<IndicadoresVeiculo> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // Todas as movimentações, em lotes (o PostgREST corta cada resposta em 1.000).
  const linhas = await lerEmLotes((de, ate) =>
    admin
      .from("veiculos_disponibilidade")
      .select("condutor_id, km_rodado, data_retirada, data_devolucao, registrado_por_id")
      .eq("emp_proprietaria_id", emp)
      .eq("veiculo_id", veiculoId)
      .order("data_retirada", { ascending: false })
      .order("id")
      .range(de, ate)
  ).catch((e: Error) => {
    throw new Error(`Falha ao calcular indicadores: ${mensagemErro(e)}`)
  })

  const hoje = hojeSP()
  const ha12Meses = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10)
  const porCondutor = new Map<string, CondutorIndicador>()
  let kmTotal = 0
  let km12Meses = 0
  let diasFora = 0
  let usosAbertos = 0
  let usosComKm = 0
  let usosComDias = 0
  let ultimoUsoEm: string | null = null

  for (const l of linhas) {
    const km = numero(l.km_rodado)
    const retirada = texto(l.data_retirada)
    const devolucao = texto(l.data_devolucao)
    const aberta = !devolucao
    const fluxoNovo = Boolean(l.registrado_por_id)
    if (aberta && fluxoNovo) usosAbertos++
    if (retirada && (!ultimoUsoEm || retirada > ultimoUsoEm)) ultimoUsoEm = retirada

    let dias = 0
    if (retirada) {
      dias = aberta && !fluxoNovo ? 1 : diasEntre(retirada, devolucao ?? hoje)
      diasFora += dias
      usosComDias++
    }
    if (km !== null && km > 0 && km <= KM_MAX_POR_USO) {
      kmTotal += km
      usosComKm++
      if (retirada && retirada >= ha12Meses) km12Meses += km
    }

    const condutorId = texto(l.condutor_id)
    if (!condutorId) continue
    const c = porCondutor.get(condutorId) ?? {
      id: condutorId,
      nome: "",
      km: 0,
      usos: 0,
      dias: 0,
    }
    c.usos++
    c.km += km !== null && km > 0 && km <= KM_MAX_POR_USO ? km : 0
    c.dias += dias
    porCondutor.set(condutorId, c)
  }

  const nomes = await nomesDosUsuarios([...porCondutor.keys()])
  const condutores = [...porCondutor.values()].map((c) => ({
    ...c,
    nome: nomes.get(c.id) ?? "(condutor sem cadastro)",
  }))

  return {
    usos: linhas.length,
    usosAbertos,
    kmTotal,
    km12Meses,
    diasFora,
    mediaKmPorUso: usosComKm > 0 ? Math.round(kmTotal / usosComKm) : null,
    mediaDiasPorUso:
      usosComDias > 0 ? Math.round((diasFora / usosComDias) * 10) / 10 : null,
    ultimoUsoEm,
    condutoresPorKm: [...condutores]
      .filter((c) => c.km > 0)
      .sort((a, b) => b.km - a.km)
      .slice(0, 5),
    condutoresPorDias: [...condutores]
      .filter((c) => c.dias > 0)
      .sort((a, b) => b.dias - a.dias || b.usos - a.usos)
      .slice(0, 5),
  }
}

// ── Infrações ──────────────────────────────────────────────────────────────

export type Infracao = {
  id: string
  codigo: string | null
  veiculo_id: string | null
  veiculoPlaca: string | null
  veiculoModelo: string | null
  condutor_id: string | null
  condutorNome: string | null
  infracao_data: string | null
  infracao_tipo: string | null
  orgao_autuador: string | null
  auto_de: string | null
  descricao: string | null
  local: string | null
  custo: number | null
  arquivo_notificacao: string | null
  boleto_url: string | null
  notificado: boolean
  notificado_em: string | null
  justificativa: string | null
  justificativa_em: string | null
  justificativa_sindical: boolean
  avaliadorNome: string | null
  ordem_pagamento_id: string | null
  ordemCodigo: string | null
  ordemSituacao: string | null
  cobranca_forma: FormaCobranca | null
  cobranca_situacao: SituacaoCobranca | null
  cobranca_valor: number | null
  baixaPorNome: string | null
  baixa_em: string | null
  baixa_observacao: string | null
  baixa_comprovante_url: string | null
  created_at: string | null
  legado: boolean
  /** Data limite para indicar o condutor ao órgão (da notificação de autuação). */
  indicacao_prazo: string | null
  /** pendente | indicado | nao_se_aplica; nulo = sem acompanhamento (legado). */
  indicacao_situacao: SituacaoIndicacao | null
  indicacao_em: string | null
  indicacaoPorNome: string | null
  /** Documento da indicação protocolada (caminho no bucket). */
  indicacao_arquivo: string | null
}

export type SituacaoIndicacao = "pendente" | "indicado" | "nao_se_aplica"

export async function montarInfracoes(
  brutos: Record<string, unknown>[]
): Promise<Infracao[]> {
  const admin = await createAdminClient()
  const nomes = await nomesDosUsuarios(
    brutos.flatMap((i) => [
      String(i.condutor_infrator_id ?? ""),
      String(i.justificativa_avaliador_id ?? ""),
      String(i.baixa_usuario_id ?? ""),
      String(i.indicacao_por_id ?? ""),
    ])
  )
  const veiculoIds = [
    ...new Set(brutos.map((i) => String(i.veiculo_id ?? "")).filter(Boolean)),
  ]
  const ordemIds = [
    ...new Set(
      brutos.map((i) => String(i.ordem_pagamento_id ?? "")).filter(Boolean)
    ),
  ]
  const [veiculos, ordens] = await Promise.all([
    veiculoIds.length
      ? admin.from("veiculos").select("id, placa, marca_modelo").in("id", veiculoIds)
      : Promise.resolve({ data: [] }),
    ordemIds.length
      ? admin
          .from("ordens_pagamento")
          .select("id, codigo, situacao")
          .in("id", ordemIds)
      : Promise.resolve({ data: [] }),
  ])
  const veiculoPorId = new Map(
    ((veiculos.data ?? []) as Record<string, unknown>[]).map((v) => [
      String(v.id),
      v,
    ])
  )
  const ordemPorId = new Map(
    ((ordens.data ?? []) as Record<string, unknown>[]).map((o) => [
      String(o.id),
      o,
    ])
  )

  return brutos.map((i) => {
    const veiculo = i.veiculo_id ? veiculoPorId.get(String(i.veiculo_id)) : undefined
    const ordem = i.ordem_pagamento_id
      ? ordemPorId.get(String(i.ordem_pagamento_id))
      : undefined
    return {
      id: String(i.id),
      codigo: texto(i.codigo),
      veiculo_id: texto(i.veiculo_id),
      veiculoPlaca: texto(veiculo?.placa),
      veiculoModelo: texto(veiculo?.marca_modelo),
      condutor_id: texto(i.condutor_infrator_id),
      condutorNome: i.condutor_infrator_id
        ? (nomes.get(String(i.condutor_infrator_id)) ?? null)
        : null,
      infracao_data: texto(i.infracao_data),
      infracao_tipo: texto(i.infracao_tipo),
      orgao_autuador: texto(i.infracao_orgao_autuador),
      auto_de: texto(i.infracao_auto_de),
      descricao: texto(i.infracao_descricao),
      local: texto(i.infracao_local),
      custo: numero(i.infracao_custo),
      arquivo_notificacao: texto(i.infracao_arquivo_notificacao),
      boleto_url: texto(i.boleto),
      notificado: i.notificacao_infrator === true,
      notificado_em: texto(i.notificacao_infrator_quando),
      justificativa: texto(i.justificativa_descricao),
      justificativa_em: texto(i.justificativa_quando),
      justificativa_sindical: i.justificativa_sindical === true,
      avaliadorNome: i.justificativa_avaliador_id
        ? (nomes.get(String(i.justificativa_avaliador_id)) ?? null)
        : null,
      ordem_pagamento_id: texto(i.ordem_pagamento_id),
      ordemCodigo: texto(ordem?.codigo),
      ordemSituacao: texto(ordem?.situacao),
      cobranca_forma: (texto(i.cobranca_forma) as FormaCobranca) ?? null,
      cobranca_situacao:
        (texto(i.cobranca_situacao) as SituacaoCobranca) ?? null,
      cobranca_valor: numero(i.cobranca_valor),
      baixaPorNome: i.baixa_usuario_id
        ? (nomes.get(String(i.baixa_usuario_id)) ?? null)
        : null,
      baixa_em: texto(i.baixa_em),
      baixa_observacao: texto(i.baixa_observacao),
      baixa_comprovante_url: texto(i.baixa_comprovante_url),
      indicacao_prazo: texto(i.indicacao_prazo),
      indicacao_situacao: (["pendente", "indicado", "nao_se_aplica"].includes(String(i.indicacao_situacao))
        ? i.indicacao_situacao
        : null) as SituacaoIndicacao | null,
      indicacao_em: texto(i.indicacao_em),
      indicacaoPorNome: i.indicacao_por_id ? (nomes.get(String(i.indicacao_por_id)) ?? null) : null,
      indicacao_arquivo: texto(i.identificacao_real_infrator),
      created_at: texto(i.created_at),
      legado: Boolean(i.bubble_id),
    }
  })
}

export async function listarInfracoes(filtros: {
  veiculoId?: string
  condutorId?: string
  cobranca?: SituacaoCobranca
  limite?: number
}): Promise<Infracao[]> {
  const admin = await createAdminClient()
  let q = admin.from("veiculos_infracoes").select("*")
  if (filtros.veiculoId) q = q.eq("veiculo_id", filtros.veiculoId)
  if (filtros.condutorId) q = q.eq("condutor_infrator_id", filtros.condutorId)
  if (filtros.cobranca) q = q.eq("cobranca_situacao", filtros.cobranca)
  const { data, error } = await q
    .order("infracao_data", { ascending: false })
    .limit(filtros.limite ?? 200)
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao listar infrações: ${mensagemErro(error)}`)
  }
  return montarInfracoes((data ?? []) as Record<string, unknown>[])
}

export async function buscarInfracao(id: string): Promise<Infracao | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .select("*")
    .eq("id", id)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar infração: ${mensagemErro(error)}`)
  }
  if (!data) return null
  const [linha] = await montarInfracoes([data as Record<string, unknown>])
  return linha ?? null
}

/** Evento no histórico imutável (auditoria do Conselho Fiscal) — só INSERT. */
async function registrarEventoInfracao(
  infracaoId: string,
  usuarioId: string | null,
  evento: string,
  detalhe: string | null
): Promise<void> {
  const admin = await createAdminClient()
  const { error } = await admin.from("veiculos_infracoes_historico").insert({
    infracao_id: infracaoId,
    usuario_id: usuarioId,
    evento,
    detalhe,
  })
  if (error && !esquemaAusente(error)) {
    console.error("Falha ao registrar histórico da infração:", error.message)
  }
}

export type EventoInfracao = {
  id: string
  usuarioNome: string | null
  evento: string
  detalhe: string | null
  created_at: string
}

export async function historicoDaInfracao(
  infracaoId: string
): Promise<EventoInfracao[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes_historico")
    .select("*")
    .eq("infracao_id", infracaoId)
    .order("created_at", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao buscar histórico: ${mensagemErro(error)}`)
  }
  const brutos = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(
    brutos.map((e) => String(e.usuario_id ?? "")).filter(Boolean)
  )
  return brutos.map((e) => ({
    id: String(e.id),
    usuarioNome: e.usuario_id ? (nomes.get(String(e.usuario_id)) ?? null) : null,
    evento: String(e.evento ?? ""),
    detalhe: texto(e.detalhe),
    created_at: String(e.created_at ?? ""),
  }))
}

export type NovaInfracao = {
  veiculo_id: string
  condutor_usuario_id: string
  infracao_data: string
  infracao_tipo: string
  orgao_autuador: string
  auto_de: string | null
  descricao: string
  local: string | null
  custo: number | null
  arquivo_notificacao_url: string | null
  registrado_por_id: string
  /** Endereços que recebem cópia do aviso (já validados). */
  emails_copia: string[]
  /** Data limite para indicar o condutor; nula com `indicacaoNaoSeAplica`. */
  indicacao_prazo: string | null
  indicacaoNaoSeAplica: boolean
  /** Ordem que já paga a multa (a cobrança da locadora): não gera outra. */
  ordem_pagamento_id?: string | null
}

// ── Aviso de infração por e-mail ────────────────────────────────────────────

/**
 * E-mails que recebem cópia de todo aviso de infração do tenant
 * (supabase/veiculos-infracoes-aviso.sql). `disponivel: false` até o SQL rodar.
 */
export async function obterEmailsCopiaInfracoes(): Promise<{
  disponivel: boolean
  emails: string[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes_config")
    .select("emails_copia")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, emails: [] }
    throw new Error(`Falha ao ler a configuração das infrações: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    emails: Array.isArray(data?.emails_copia) ? data.emails_copia.map(String) : [],
  }
}

export async function salvarEmailsCopiaInfracoes(
  emails: string[],
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("veiculos_infracoes_config").upsert(
    {
      emp_proprietaria_id: await tenantAtual(),
      emails_copia: emails,
      atualizada_por: usuarioId,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "emp_proprietaria_id" }
  )
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/veiculos-infracoes-aviso.sql.
      return { erro: "A cópia do aviso de infrações ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao salvar: ${mensagemErro(error)}` }
  }
  return {}
}

/** Linhas da ficha da autuação, em HTML de e-mail (tabela simples). */
function fichaInfracaoHtml(i: Infracao, condutorNome: string | null): string {
  const linhas: [string, string | null][] = [
    ["Veículo", [i.veiculoPlaca, i.veiculoModelo].filter(Boolean).join(" — ") || null],
    ["Condutor", condutorNome],
    ["Data", i.infracao_data ? formatarData(i.infracao_data) : null],
    ["Gravidade", i.infracao_tipo],
    ["Descrição", i.descricao],
    ["Local", i.local],
    ["Órgão autuador", i.orgao_autuador],
    ["Nº do auto", i.auto_de],
    ["Valor", i.custo !== null ? formatarMoeda(i.custo) : null],
  ]
  const celulas = linhas
    .filter(([, v]) => v)
    .map(
      ([rotulo, valor]) =>
        `<tr><td style="padding:6px 12px 6px 0;color:#64748b;font-size:13px;white-space:nowrap;vertical-align:top;">${rotulo}</td><td style="padding:6px 0;font-size:14px;color:#0f172a;">${escaparHtml(valor!)}</td></tr>`
    )
    .join("")
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-collapse:collapse;">${celulas}</table>`
}

/**
 * Aviso da infração: ao infrator (com o pedido de justificativa) e uma cópia
 * a cada endereço configurado (com o nome do infrator). Um e-mail por
 * destinatário — o envio não tem CC. Devolve quem recebeu e quem falhou, para
 * o histórico.
 */
async function enviarAvisoInfracao(
  infracaoId: string,
  condutorId: string,
  copias: string[]
): Promise<{ infrator: string | null; infratorEnviado: boolean; copiasEnviadas: string[]; copiasFalhas: string[] }> {
  const admin = await createAdminClient()
  const [infracao, { data: condutor }] = await Promise.all([
    buscarInfracao(infracaoId),
    admin
      .from("usuarios")
      .select("email, nome_completo, nome_guerra")
      .eq("id", condutorId)
      .maybeSingle(),
  ])
  const resultado = {
    infrator: texto(condutor?.email),
    infratorEnviado: false,
    copiasEnviadas: [] as string[],
    copiasFalhas: [] as string[],
  }
  if (!infracao) return resultado
  const nome = texto(condutor?.nome_completo) ?? texto(condutor?.nome_guerra)
  const link = `${await origemAtual()}/painel/veiculos/infracoes/${infracaoId}`

  if (resultado.infrator) {
    const e = emailsDoAvisoDeInfracao({ infracao, condutorNome: nome, link, infratorAvisado: true })
    resultado.infratorEnviado = await enviarEmail({
      processo: "veiculos.infracao",
      email: resultado.infrator,
      nome,
      ...e.infrator,
    })
  }

  const { copia } = emailsDoAvisoDeInfracao({
    infracao,
    condutorNome: nome,
    link,
    infratorAvisado: resultado.infratorEnviado,
  })
  for (const email of copias) {
    if (email === resultado.infrator) continue
    const ok = await enviarEmail({ processo: "veiculos.infracao", email, ...copia })
    if (ok) resultado.copiasEnviadas.push(email)
    else resultado.copiasFalhas.push(email)
  }
  return resultado
}

/** Assunto e miolo dos dois e-mails do aviso (a moldura entra no envio). */
export function emailsDoAvisoDeInfracao(p: {
  infracao: Infracao
  condutorNome: string | null
  link: string
  infratorAvisado: boolean
}): { infrator: { assunto: string; html: string }; copia: { assunto: string; html: string } } {
  const { infracao, condutorNome: nome, link } = p
  const ficha = fichaInfracaoHtml(infracao, nome)
  const placa = infracao.veiculoPlaca ? ` (${infracao.veiculoPlaca})` : ""
  return {
    infrator: {
      assunto: `Infração de trânsito registrada em seu nome${placa} — {ENTIDADE}`,
      html:
        tituloEmail("Infração de trânsito registrada") +
        paragrafo(
          `Olá${nome ? `, ${escaparHtml(nome.split(" ")[0])}` : ""}! Foi registrada uma infração de trânsito em seu nome, com um veículo da entidade:`
        ) +
        ficha +
        caixaAviso(
          "Apresente sua <strong>justificativa</strong> no Confluir. Infrações em atividade sindical são assumidas pela entidade; nas demais, o valor pode ser descontado em contracheque ou nas diárias, conforme a avaliação."
        ) +
        (infracao.indicacao_situacao === "pendente" && infracao.indicacao_prazo
          ? paragrafo(
              `A gestão da frota precisa indicar você como condutor ao órgão até <strong>${formatarData(infracao.indicacao_prazo)}</strong>: vai pedir sua assinatura no formulário de identificação e uma cópia da CNH.`
            )
          : "") +
        botaoEmail(link, "Ver a infração e justificar") +
        linkReserva(link),
    },
    copia: {
      assunto: `Cópia: infração de trânsito registrada${placa} — {ENTIDADE}`,
      html:
        tituloEmail("Infração de trânsito registrada") +
        paragrafo("Foi registrada uma infração de trânsito com um veículo da entidade:") +
        ficha +
        textoSuave(
          p.infratorAvisado
            ? "O condutor foi avisado por e-mail e no sino do Confluir para apresentar a justificativa."
            : "O condutor foi avisado no sino do Confluir — ele não tem e-mail cadastrado ou o envio falhou."
        ) +
        botaoEmail(link, "Abrir a infração") +
        linkReserva(link) +
        textoSuave("Você recebe esta cópia porque o seu endereço está na configuração dos avisos de infração."),
    },
  }
}

/** Registra a infração, notifica o infrator (sino + email) e abre o histórico. */
export async function criarInfracao(
  nova: NovaInfracao
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .insert({
      codigo: `${gerarCodigoProcesso()} I`,
      veiculo_id: nova.veiculo_id,
      condutor_infrator_id: nova.condutor_usuario_id,
      infracao_data: nova.infracao_data,
      infracao_tipo: nova.infracao_tipo,
      infracao_orgao_autuador: nova.orgao_autuador,
      infracao_auto_de: nova.auto_de,
      infracao_descricao: nova.descricao,
      infracao_local: nova.local,
      infracao_custo: nova.custo,
      infracao_arquivo_notificacao: nova.arquivo_notificacao_url,
      notificacao_infrator: true,
      notificacao_infrator_quando: hojeSP(),
      justificativa_sindical: false,
      reembolso: false,
      indicacao_prazo: nova.indicacaoNaoSeAplica ? null : nova.indicacao_prazo,
      indicacao_situacao: nova.indicacaoNaoSeAplica ? "nao_se_aplica" : nova.indicacao_prazo ? "pendente" : null,
      ...(nova.indicacaoNaoSeAplica ? { indicacao_em: hojeSP(), indicacao_por_id: nova.registrado_por_id } : {}),
      ...(nova.ordem_pagamento_id ? { ordem_pagamento_id: nova.ordem_pagamento_id } : {}),
    })
    .select("id")
    .single()
  if (error || !data) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível registrar a infração: ${mensagemErro(error)}` }
  }

  try {
    await criarNotificacao({
      usuarioId: nova.condutor_usuario_id,
      texto: `Foi registrada uma infração de trânsito em seu nome (${nova.infracao_tipo}, ${nova.descricao}). Apresente sua justificativa na área de Veículos.`,
    })
  } catch (e) {
    console.error("Falha ao notificar (veículos):", e)
  }
  const aviso = await enviarAvisoInfracao(data.id, nova.condutor_usuario_id, nova.emails_copia)

  const partes = [
    aviso.infratorEnviado
      ? `infrator avisado no sino e por e-mail (${aviso.infrator})`
      : aviso.infrator
        ? `infrator avisado no sino; o e-mail para ${aviso.infrator} falhou`
        : "infrator avisado no sino (sem e-mail cadastrado)",
  ]
  if (aviso.copiasEnviadas.length) partes.push(`cópia para ${aviso.copiasEnviadas.join(", ")}`)
  if (aviso.copiasFalhas.length) partes.push(`cópia falhou para ${aviso.copiasFalhas.join(", ")}`)
  await registrarEventoInfracao(
    data.id,
    nova.registrado_por_id,
    "registro",
    `Infração ${nova.infracao_tipo} de ${formatarData(nova.infracao_data)} registrada; ${partes.join("; ")}${
      nova.indicacaoNaoSeAplica
        ? "; indicação do condutor ao órgão não se aplica"
        : nova.indicacao_prazo
          ? `; indicar o condutor ao órgão até ${formatarData(nova.indicacao_prazo)}`
          : ""
    }.`
  )
  return { id: data.id }
}

/**
 * Indicação do condutor ao órgão autuador (29/11/2026): registra que foi feita
 * (com a data e, se houver, o documento protocolado), que não se aplica, ou
 * corrige o prazo — tudo com evento na trilha da infração.
 */
export async function registrarIndicacao(
  infracaoId: string,
  usuarioId: string,
  dados: {
    situacao: SituacaoIndicacao
    prazo: string | null
    em: string | null
    arquivo: string | null
  }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: atual } = await admin
    .from("veiculos_infracoes")
    .select("id, indicacao_situacao, indicacao_prazo")
    .eq("id", infracaoId)
    .maybeSingle()
  if (!atual) return { erro: "Infração não encontrada." }
  if (dados.situacao === "pendente" && !dados.prazo) {
    return { erro: "Informe a data limite para indicar o condutor." }
  }
  const quando = dados.em ?? hojeSP()
  const mudancas: Record<string, unknown> =
    dados.situacao === "pendente"
      ? { indicacao_situacao: "pendente", indicacao_prazo: dados.prazo, indicacao_em: null, indicacao_por_id: null }
      : {
          indicacao_situacao: dados.situacao,
          ...(dados.prazo ? { indicacao_prazo: dados.prazo } : {}),
          indicacao_em: quando,
          indicacao_por_id: usuarioId,
          ...(dados.arquivo ? { identificacao_real_infrator: dados.arquivo } : {}),
        }
  const { error } = await admin.from("veiculos_infracoes").update(mudancas).eq("id", infracaoId)
  if (error) return { erro: `Não foi possível registrar: ${mensagemErro(error)}` }
  const prazoAnterior = texto(atual.indicacao_prazo)
  const detalhe =
    dados.situacao === "indicado"
      ? `Condutor indicado ao órgão em ${formatarData(quando)}${dados.arquivo ? ", com o documento anexado" : ""}${
          prazoAnterior && quando > prazoAnterior ? ` — depois do prazo (${formatarData(prazoAnterior)})` : ""
        }.`
      : dados.situacao === "nao_se_aplica"
        ? "Indicação do condutor ao órgão marcada como não aplicável."
        : `Prazo para indicar o condutor: ${formatarData(dados.prazo!)}${
            prazoAnterior && prazoAnterior !== dados.prazo ? ` (era ${formatarData(prazoAnterior)})` : ""
          }.`
  await registrarEventoInfracao(infracaoId, usuarioId, "indicacao", detalhe)
  return {}
}

export type IndicacaoPendente = {
  id: string
  codigo: string | null
  prazo: string
  /** Negativo = venceu há N dias. */
  diasRestantes: number
  condutorNome: string | null
  placa: string | null
}

/** Indicações do condutor pendentes que vencem em até `dias` (ou já venceram). */
export async function indicacoesPendentes(dias = 7): Promise<IndicacaoPendente[]> {
  const admin = await createAdminClient()
  const hoje = hojeSP()
  const limite = new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .select("id, codigo, indicacao_prazo, condutor_infrator_id, veiculo_id")
    .eq("indicacao_situacao", "pendente")
    .lte("indicacao_prazo", limite)
    .order("indicacao_prazo")
  if (error) return []
  const linhas = (data ?? []) as Record<string, unknown>[]
  const nomes = await nomesDosUsuarios(linhas.map((l) => String(l.condutor_infrator_id ?? "")).filter(Boolean))
  const veiculoIds = [...new Set(linhas.map((l) => String(l.veiculo_id ?? "")).filter(Boolean))]
  const { data: veiculos } = veiculoIds.length
    ? await admin.from("veiculos").select("id, placa").in("id", veiculoIds)
    : { data: [] as Record<string, unknown>[] }
  const placa = new Map((veiculos ?? []).map((v) => [String(v.id), texto(v.placa)]))
  return linhas.map((l) => {
    const prazo = String(l.indicacao_prazo)
    return {
      id: String(l.id),
      codigo: texto(l.codigo),
      prazo,
      diasRestantes: Math.round((Date.parse(`${prazo}T12:00:00Z`) - Date.parse(`${hoje}T12:00:00Z`)) / 86_400_000),
      condutorNome: l.condutor_infrator_id ? (nomes.get(String(l.condutor_infrator_id)) ?? null) : null,
      placa: l.veiculo_id ? (placa.get(String(l.veiculo_id)) ?? null) : null,
    }
  })
}

/** Justificativa do condutor (ou registrada pela gestão em nome dele). */
export async function registrarJustificativa(
  infracaoId: string,
  usuarioId: string,
  descricao: string,
  proprioCondutor: boolean
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  let q = admin
    .from("veiculos_infracoes")
    .update({
      justificativa_descricao: descricao,
      justificativa_quando: hojeSP(),
    })
    .eq("id", infracaoId)
  if (proprioCondutor) q = q.eq("condutor_infrator_id", usuarioId)
  const { data, error } = await q.select("id")
  if (error) return { erro: `Não foi possível justificar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "Infração não encontrada (ou não é sua)." }
  }
  await registrarEventoInfracao(
    infracaoId,
    usuarioId,
    "justificativa",
    descricao
  )
  return {}
}

export type AvaliacaoInfracao = {
  sindical: boolean
  /** Quando NÃO sindical: como o infrator devolve o valor. */
  cobranca_forma: FormaCobranca | null
  cobranca_valor: number | null
  observacao: string | null
}

/**
 * Avalia a justificativa: sindical → sindicato assume (cobrança isenta);
 * não sindical → cobrança pendente ao infrator (contracheque ou diárias).
 */
export async function avaliarInfracao(
  infracaoId: string,
  avaliadorId: string,
  avaliacao: AvaliacaoInfracao
): Promise<{ erro?: string }> {
  const infracao = await buscarInfracao(infracaoId)
  if (!infracao) return { erro: "Infração não encontrada." }
  if (infracao.cobranca_situacao === "baixada") {
    return { erro: "Esta infração já teve a cobrança baixada." }
  }

  if (!avaliacao.sindical) {
    if (!avaliacao.cobranca_forma) {
      return { erro: "Informe a forma de cobrança ao infrator." }
    }
    const valor = avaliacao.cobranca_valor ?? infracao.custo
    if (!valor || valor <= 0) {
      return { erro: "Informe o valor da cobrança (a infração não tem custo registrado)." }
    }
  }

  const valorCobranca = avaliacao.sindical
    ? null
    : (avaliacao.cobranca_valor ?? infracao.custo)

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .update({
      justificativa_sindical: avaliacao.sindical,
      justificativa_avaliador_id: avaliadorId,
      avaliacao_quando: hojeSP(),
      cobranca_situacao: avaliacao.sindical ? "isenta" : "pendente",
      cobranca_forma: avaliacao.sindical ? null : avaliacao.cobranca_forma,
      cobranca_valor: valorCobranca,
    })
    .eq("id", infracaoId)
    .select("id")
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível avaliar: ${mensagemErro(error)}` }
  }
  if ((data ?? []).length === 0) return { erro: "Infração não encontrada." }

  await registrarEventoInfracao(
    infracaoId,
    avaliadorId,
    "avaliacao",
    avaliacao.sindical
      ? `Justificativa aceita como atividade sindical — sem cobrança ao condutor.${avaliacao.observacao ? ` Obs.: ${avaliacao.observacao}` : ""}`
      : `Justificativa NÃO sindical — cobrança de ${formatarMoeda(valorCobranca)} ao condutor via ${avaliacao.cobranca_forma === "contracheque" ? "contracheque" : "desconto em diárias"}.${avaliacao.observacao ? ` Obs.: ${avaliacao.observacao}` : ""}`
  )
  if (infracao.condutor_id) {
    await notificarUsuario(
      infracao.condutor_id,
      "Justificativa de infração avaliada",
      avaliacao.sindical
        ? "Sua justificativa foi aceita como atividade sindical — a multa será assumida pelo sindicato."
        : `Sua justificativa não caracterizou atividade sindical: o valor de ${formatarMoeda(valorCobranca)} será cobrado via ${avaliacao.cobranca_forma === "contracheque" ? "contracheque" : "desconto em diárias"}.`,
      "/painel/veiculos/infracoes"
    )
  }
  return {}
}

/** Gera a ordem de pagamento da multa (tipo legado, nasce 'Em autorização'). */
export async function gerarOrdemMulta(
  infracaoId: string,
  dados: { vencimento: string | null; boleto_url: string | null },
  usuarioId: string
): Promise<{ erro?: string }> {
  const infracao = await buscarInfracao(infracaoId)
  if (!infracao) return { erro: "Infração não encontrada." }
  if (infracao.ordem_pagamento_id) {
    return { erro: "Esta infração já tem ordem de pagamento." }
  }
  if (!infracao.custo || infracao.custo <= 0) {
    return { erro: "Registre o valor da multa antes de gerar a ordem." }
  }

  const admin = await createAdminClient()
  const { data: ordem, error: erroOrdem } = await inserirOrdemVerificada({
      codigo: gerarCodigoProcesso(),
      tipo: TIPO_ORDEM_MULTA,
      descricao: `Infração de trânsito no veículo ${infracao.veiculoPlaca ?? ""} ${infracao.veiculoModelo ?? ""} — auto ${infracao.auto_de ?? "s/n"}`,
      situacao: "Em autorização",
      valor_inicial_cobranca: infracao.custo,
      vencimento: dados.vencimento,
      // Multa se paga pelo boleto/guia do órgão (forma obrigatória, 26/10/2026).
      forma_pagamento: "Boleto",
      excluido: false,
      emp_proprietaria_id: await tenantAtual(),
    }, { condutorId: infracao.condutor_id })
  if (erroOrdem || !ordem) {
    return { erro: `Não foi possível gerar a ordem: ${mensagemErro(erroOrdem)}` }
  }

  const { error: erroVinculo } = await admin
    .from("veiculos_infracoes")
    .update({
      ordem_pagamento_id: ordem.id,
      ...(dados.boleto_url ? { boleto: dados.boleto_url } : {}),
    })
    .eq("id", infracaoId)
    .is("ordem_pagamento_id", null)
  if (erroVinculo) {
    await admin.from("ordens_pagamento").delete().eq("id", ordem.id)
    return { erro: `Não foi possível vincular a ordem: ${mensagemErro(erroVinculo)}` }
  }
  await registrarEventoInfracao(
    infracaoId,
    usuarioId,
    "ordem_pagamento",
    `Ordem de pagamento da multa gerada (${formatarMoeda(infracao.custo)}, 'Em autorização').`
  )
  return {}
}

// ── Cobranças de multa (Financeiro / Conselho Fiscal) ──────────────────────

/** Fila do Financeiro: cobranças pendentes de infratores. */
export async function listarCobrancasPendentes(): Promise<{
  disponivel: boolean
  cobrancas: Infracao[]
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .select("*")
    .eq("cobranca_situacao", "pendente")
    .order("infracao_data", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, cobrancas: [] }
    throw new Error(`Falha ao listar cobranças: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    cobrancas: await montarInfracoes((data ?? []) as Record<string, unknown>[]),
  }
}

export type CobrancaDiariaPendente = {
  id: string
  codigo: string | null
  valor: number
  descricao: string | null
  data: string | null
}

/**
 * Infrações de um infrator com cobrança PENDENTE na forma "diária" — as que um
 * pagamento de diária dele pode abater. `valor` = cobranca_valor (definido na
 * avaliação) com o custo da infração como fallback.
 */
export async function cobrancasDiariaPendentes(
  infratorId: string
): Promise<CobrancaDiariaPendente[]> {
  if (!infratorId) return []
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .select(
      "id, codigo, infracao_data, infracao_descricao, infracao_custo, cobranca_valor"
    )
    .eq("condutor_infrator_id", infratorId)
    .eq("cobranca_forma", "diaria")
    .eq("cobranca_situacao", "pendente")
    .order("infracao_data", { ascending: true, nullsFirst: false })
  if (error) return [] // esquema/coluna ausente → sem descontos
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    codigo: texto(r.codigo),
    valor: numero(r.cobranca_valor ?? r.infracao_custo) ?? 0,
    descricao: texto(r.infracao_descricao),
    data: texto(r.infracao_data),
  }))
}

/**
 * Baixa uma cobrança pela via do desconto em diária (pendente → baixada). Guarda
 * por `pendente` para não baixar duas vezes numa corrida. Sem comprovante: a
 * referência aponta a diária/ordem que absorveu o valor.
 */
export async function baixarCobrancaComoDiaria(
  infracaoId: string,
  opcoes: { avaliadorId: string; referencia: string }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .update({
      cobranca_situacao: "baixada",
      reembolso: true,
      reembolso_quando: hojeSP(),
      baixa_usuario_id: opcoes.avaliadorId,
      baixa_em: new Date().toISOString(),
      baixa_observacao: opcoes.referencia,
    })
    .eq("id", infracaoId)
    .eq("cobranca_situacao", "pendente")
    .select("id, condutor_infrator_id, cobranca_valor")
  if (error) return { erro: mensagemErro(error) }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Cobrança não encontrada ou já baixada." }

  await registrarEventoInfracao(
    infracaoId,
    opcoes.avaliadorId,
    "baixa",
    opcoes.referencia
  )
  return {}
}

/** Reverte uma baixa por desconto em diária (rollback de corrida na aprovação). */
export async function reverterBaixaCobrancaDiaria(
  infracaoId: string
): Promise<void> {
  const admin = await createAdminClient()
  await admin
    .from("veiculos_infracoes")
    .update({
      cobranca_situacao: "pendente",
      reembolso: false,
      reembolso_quando: null,
      baixa_usuario_id: null,
      baixa_em: null,
      baixa_observacao: null,
    })
    .eq("id", infracaoId)
}

/** Baixa da cobrança pelo Financeiro (comprovante + histórico p/ auditoria). */
export async function baixarCobranca(
  infracaoId: string,
  usuarioId: string,
  dados: { observacao: string; comprovante_url: string | null }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .update({
      cobranca_situacao: "baixada",
      reembolso: true,
      reembolso_quando: hojeSP(),
      baixa_usuario_id: usuarioId,
      baixa_em: new Date().toISOString(),
      baixa_observacao: dados.observacao,
      baixa_comprovante_url: dados.comprovante_url,
    })
    .eq("id", infracaoId)
    .eq("cobranca_situacao", "pendente")
    .select("condutor_infrator_id, cobranca_valor")
  if (error) return { erro: `Não foi possível dar baixa: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "Cobrança não encontrada ou já baixada." }

  await registrarEventoInfracao(
    infracaoId,
    usuarioId,
    "baixa",
    `Cobrança de ${formatarMoeda(numero(linha.cobranca_valor))} baixada pelo Financeiro. ${dados.observacao}`
  )
  if (linha.condutor_infrator_id) {
    await notificarUsuario(
      String(linha.condutor_infrator_id),
      "Cobrança de multa quitada",
      `A cobrança da sua infração de trânsito (${formatarMoeda(numero(linha.cobranca_valor))}) foi registrada como quitada.`,
      "/painel/veiculos/infracoes"
    )
  }
  return {}
}

/**
 * Desfaz a baixa feita pelo Financeiro (02/12/2026): a cobrança volta a
 * pendente, com o motivo no histórico. A descontada em diária não volta por
 * aqui (o valor já saiu do pagamento), nem o reembolso legado do Bubble.
 */
export async function desfazerBaixaCobranca(
  infracaoId: string,
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: atual, error: erroLer } = await admin
    .from("veiculos_infracoes")
    .select("cobranca_situacao, baixa_em, baixa_observacao")
    .eq("id", infracaoId)
    .maybeSingle()
  if (erroLer) return { erro: `Não foi possível carregar a cobrança: ${mensagemErro(erroLer)}` }
  if (!atual || atual.cobranca_situacao !== "baixada") return { erro: "Cobrança não encontrada ou não baixada." }
  if (!podeDesfazerBaixaMulta({ baixaEm: texto(atual.baixa_em), observacao: texto(atual.baixa_observacao) })) {
    return { erro: "Esta baixa não se desfaz por aqui: foi descontada numa diária ou veio do sistema anterior." }
  }
  const { data, error } = await admin
    .from("veiculos_infracoes")
    .update({
      cobranca_situacao: "pendente",
      reembolso: false,
      reembolso_quando: null,
      baixa_usuario_id: null,
      baixa_em: null,
      baixa_observacao: null,
      baixa_comprovante_url: null,
    })
    .eq("id", infracaoId)
    .eq("cobranca_situacao", "baixada")
    .eq("baixa_em", atual.baixa_em as string)
    .select("condutor_infrator_id, cobranca_valor")
  if (error) return { erro: `Não foi possível desfazer a baixa: ${mensagemErro(error)}` }
  const linha = (data ?? [])[0]
  if (!linha) return { erro: "A cobrança mudou enquanto a tela estava aberta. Recarregue e confira." }

  const valor = formatarMoeda(numero(linha.cobranca_valor))
  await registrarEventoInfracao(
    infracaoId,
    usuarioId,
    "baixa_desfeita",
    `Baixa da cobrança de ${valor} desfeita pelo Financeiro. Motivo: ${motivo} (baixa anterior: ${texto(atual.baixa_observacao) ?? "sem observação"})`
  )
  if (linha.condutor_infrator_id) {
    await notificarUsuario(
      String(linha.condutor_infrator_id),
      "Baixa da cobrança de multa desfeita",
      `A baixa da cobrança da sua infração de trânsito (${valor}) foi desfeita: ela voltou a pendente. Motivo: ${motivo}`,
      "/painel/veiculos/infracoes"
    )
  }
  return {}
}

// ── Contratos de aluguel ───────────────────────────────────────────────────

export type UsoLocacao = "dedicado" | "coletivo"

export const USOS_LOCACAO: { valor: UsoLocacao; rotulo: string; ajuda: string }[] = [
  { valor: "dedicado", rotulo: "Dedicado", ajuda: "fica com um condutor; não é oferecido a quem pede carro na recepção" },
  { valor: "coletivo", rotulo: "Coletivo", ajuda: "sem condutor fixo; entra na escala, em lista própria na página de Veículos" },
]

export type ContratoLinha = {
  id: string
  numero: string | null
  fornecedor_id: string | null
  fornecedorNome: string | null
  responsavelNome: string | null
  vigencia_inicio: string | null
  vigencia_termino: string | null
  valor_mensal: number | null
  finalidade: string | null
  finalizado: boolean
  arquivo_contrato_url: string | null
  qtdVeiculos: number
  /** Só os veículos no contrato agora (sem o histórico). */
  qtdVeiculosAtuais: number
  legado: boolean
  /** dedicado | coletivo; nulo nos contratos antigos. */
  uso: UsoLocacao | null
  uso_justificativa: string | null
  condutor_dedicado_id: string | null
  condutorDedicadoNome: string | null
}

export async function listarContratos(filtros: {
  situacao?: "vigentes" | "finalizados" | "todos"
  ids?: string[]
}): Promise<{ disponivel: boolean; contratos: ContratoLinha[] }> {
  const admin = await createAdminClient()
  let q = admin
    .from("veiculo_contratos_aluguel")
    .select("*")
    .eq("emp_proprietaria_id", await tenantAtual())
  const situacao = filtros.situacao ?? "todos"
  // finalizado nulo (legado do Bubble) é vigente — como no resumo diário.
  if (situacao === "vigentes") q = q.not("finalizado", "is", true)
  if (situacao === "finalizados") q = q.eq("finalizado", true)
  if (filtros.ids?.length) q = q.in("id", filtros.ids)
  const { data, error } = await q.order("vigencia_inicio", { ascending: false })
  if (error) throw new Error(`Falha ao listar contratos: ${mensagemErro(error)}`)
  const brutos = (data ?? []) as Record<string, unknown>[]

  const nomes = await nomesDosUsuarios(
    brutos
      .flatMap((c) => [String(c.responsavel_id ?? ""), String(c.condutor_dedicado_id ?? "")])
      .filter(Boolean)
  )
  const fornecedorIds = [
    ...new Set(brutos.map((c) => String(c.fornecedor_id ?? "")).filter(Boolean)),
  ]
  const fornecedores = fornecedorIds.length
    ? await admin
        .from("empresa")
        .select("id, nome_fantasia, nome_razao")
        .in("id", fornecedorIds)
    : { data: [] }
  const fornecedorPorId = new Map(
    ((fornecedores.data ?? []) as Record<string, unknown>[]).map((f) => [
      String(f.id),
      [f.nome_fantasia, f.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
    ])
  )

  // Veículos de cada contrato: os que estão nele agora e os do histórico
  // (finalizado também conta — o contrato retém os veículos que teve).
  const porContrato = new Map<string, Set<string>>()
  const somar = (contrato: unknown, veiculo: unknown) => {
    const chave = String(contrato)
    if (!porContrato.has(chave)) porContrato.set(chave, new Set())
    porContrato.get(chave)!.add(String(veiculo))
  }
  const { data: vinculos, error: erroVinculos } = await admin
    .from("veiculos")
    .select("id, contrato_aluguel_id")
    .not("contrato_aluguel_id", "is", null)
  const atuais = new Map<string, number>()
  for (const v of (vinculos ?? []) as Record<string, unknown>[]) {
    somar(v.contrato_aluguel_id, v.id)
    const k = String(v.contrato_aluguel_id)
    atuais.set(k, (atuais.get(k) ?? 0) + 1)
  }
  const historico = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin
      .from("veiculo_contrato_aluguel_vinculo")
      .select("id, contrato_id, veiculo_id")
      .order("id")
      .range(de, ate)
  ).catch(() => [])
  for (const v of historico) if (v.contrato_id && v.veiculo_id) somar(v.contrato_id, v.veiculo_id)
  const contagem = new Map([...porContrato].map(([k, v]) => [k, v.size]))

  return {
    disponivel: !(erroVinculos && esquemaAusente(erroVinculos)),
    contratos: brutos.map((c) => ({
      id: String(c.id),
      numero: texto(c.numero_contrato_locadora),
      fornecedor_id: texto(c.fornecedor_id),
      fornecedorNome: c.fornecedor_id
        ? (fornecedorPorId.get(String(c.fornecedor_id)) ?? null)
        : null,
      responsavelNome: c.responsavel_id
        ? (nomes.get(String(c.responsavel_id)) ?? null)
        : null,
      vigencia_inicio: texto(c.vigencia_inicio),
      vigencia_termino: texto(c.vigencia_termino),
      valor_mensal: numero(c.valor_mensal),
      finalidade: texto(c.finalidade),
      finalizado: c.finalizado === true,
      arquivo_contrato_url: texto(c.arquivo_contrato_url),
      qtdVeiculos: contagem.get(String(c.id)) ?? 0,
      qtdVeiculosAtuais: atuais.get(String(c.id)) ?? 0,
      legado: Boolean(c.bubble_id),
      uso: c.uso === "dedicado" || c.uso === "coletivo" ? c.uso : null,
      uso_justificativa: texto(c.uso_justificativa),
      condutor_dedicado_id: texto(c.condutor_dedicado_id),
      condutorDedicadoNome: c.condutor_dedicado_id
        ? (nomes.get(String(c.condutor_dedicado_id)) ?? null)
        : null,
    })),
  }
}

export type ContratoDetalhe = ContratoLinha & {
  centro_custo_id: string | null
  departamento_id: string | null
  responsavel_id: string | null
  /** Veículos que passaram pelo contrato — atuais primeiro, depois o histórico. */
  veiculos: {
    id: string
    placa: string | null
    marca_modelo: string | null
    inicio: string | null
    termino: string | null
    /** Tirado do contrato antes do fim. */
    desvinculado: boolean
    /** Está no contrato agora (vínculo aberto / contrato atual do veículo). */
    atual: boolean
    kmFranquia: number | null
  }[]
  ordens: {
    id: string
    codigo: string | null
    descricao: string | null
    situacao: string | null
    valor: number | null
    vencimento: string | null
    /** Para a trava de edição (ordemMexivelPeloContrato). */
    tipo: string | null
    processo_compra_id: string | null
    data_pagamento: string | null
    /** TAG, infração, seguro… (nulo = locação). */
    categoria: string | null
    /** Links assinados (1 h) da fatura e do boleto, no bucket das ordens. */
    faturaUrl: string | null
    boletoUrl: string | null
  }[]
}

/** Junta o contrato atual dos veículos com o histórico de vínculos. */
async function veiculosDoContrato(
  atuais: Record<string, unknown>[],
  vinculos: Record<string, unknown>[]
): Promise<ContratoDetalhe["veiculos"]> {
  const ids = [...new Set([...atuais.map((v) => String(v.id)), ...vinculos.map((v) => String(v.veiculo_id))])]
  if (ids.length === 0) return []
  const admin = await createAdminClient()
  const { data } = await admin.from("veiculos").select("id, placa, marca_modelo").in("id", ids)
  const dados = new Map(((data ?? []) as Record<string, unknown>[]).map((v) => [String(v.id), v]))
  const idsAtuais = new Set(atuais.map((v) => String(v.id)))
  const vistos = new Set<string>()
  const lista: ContratoDetalhe["veiculos"] = []
  for (const v of vinculos) {
    const vid = String(v.veiculo_id)
    const d = dados.get(vid)
    const aberto = !texto(v.termino)
    lista.push({
      id: vid,
      placa: texto(d?.placa),
      marca_modelo: texto(d?.marca_modelo),
      inicio: texto(v.inicio),
      termino: texto(v.termino),
      desvinculado: v.desvinculado === true,
      atual: aberto && idsAtuais.has(vid),
      kmFranquia: numero(v.km_mensal_franquia),
    })
    vistos.add(vid)
  }
  // Ligado ao contrato sem vínculo registrado (antes do histórico): entra como atual.
  for (const v of atuais) {
    if (vistos.has(String(v.id))) continue
    lista.push({
      id: String(v.id),
      placa: texto(v.placa),
      marca_modelo: texto(v.marca_modelo),
      inicio: null,
      termino: null,
      desvinculado: false,
      atual: true,
      kmFranquia: null,
    })
  }
  return lista.sort((a, b) => Number(b.atual) - Number(a.atual))
}

export async function buscarContrato(
  id: string
): Promise<ContratoDetalhe | null> {
  const { contratos } = await listarContratos({ ids: [id] })
  const contrato = contratos[0]
  if (!contrato) return null

  const admin = await createAdminClient()
  const [bruto, veiculosRes, vinculosRes, ordensRes] = await Promise.all([
    admin
      .from("veiculo_contratos_aluguel")
      .select("centro_custo_id, departamento_id, responsavel_id")
      .eq("id", id)
      .maybeSingle(),
    admin
      .from("veiculos")
      .select("id, placa, marca_modelo")
      .eq("contrato_aluguel_id", id)
      .order("placa", { ascending: true }),
    admin
      .from("veiculo_contrato_aluguel_vinculo")
      .select("veiculo_id, inicio, termino, desvinculado, km_mensal_franquia")
      .eq("contrato_id", id)
      .order("inicio", { ascending: false, nullsFirst: false }),
    admin
      .from("ordens_pagamento")
      .select("id, codigo, descricao, situacao, valor_inicial_cobranca, vencimento, tipo, processo_compra_id, data_pagamento, arquivo_nota_fiscal, arquivo_boleto, categoria_locacao")
      .eq("contrato_aluguel_id", id)
      .not("excluido", "is", true)
      .order("vencimento", { ascending: false }),
  ])

  return {
    ...contrato,
    centro_custo_id: texto(bruto.data?.centro_custo_id),
    departamento_id: texto(bruto.data?.departamento_id),
    responsavel_id: texto(bruto.data?.responsavel_id),
    veiculos: await veiculosDoContrato(
      (veiculosRes.data ?? []) as Record<string, unknown>[],
      vinculosRes.error ? [] : ((vinculosRes.data ?? []) as Record<string, unknown>[])
    ),
    ordens: ordensRes.error
      ? []
      : await Promise.all(((ordensRes.data ?? []) as Record<string, unknown>[]).map(async (o) => ({
          id: String(o.id),
          codigo: texto(o.codigo),
          descricao: texto(o.descricao),
          situacao: texto(o.situacao),
          valor: numero(o.valor_inicial_cobranca),
          vencimento: texto(o.vencimento),
          tipo: texto(o.tipo),
          processo_compra_id: texto(o.processo_compra_id),
          data_pagamento: texto(o.data_pagamento),
          categoria: texto(o.categoria_locacao),
          faturaUrl: await urlArquivoCompras(texto(o.arquivo_nota_fiscal)),
          boletoUrl: await urlArquivoCompras(texto(o.arquivo_boleto)),
        }))),
  }
}

export type NovoContrato = {
  numero: string
  fornecedor_id: string
  responsavel_id: string
  vigencia_inicio: string
  vigencia_termino: string | null
  valor_mensal: number | null
  finalidade: string | null
  centro_custo_id: string | null
  departamento_id: string | null
  arquivo_contrato_url: string | null
  uso: UsoLocacao
  uso_justificativa: string
  /** Só no uso dedicado. */
  condutor_dedicado_id: string | null
}

/** Regras do uso: justificativa sempre; condutor só (e obrigatório) no dedicado. */
export function validarUso(d: { uso: string | null; uso_justificativa: string | null; condutor_dedicado_id: string | null }): string | null {
  if (d.uso !== "dedicado" && d.uso !== "coletivo") return "Escolha o uso do carro: dedicado ou coletivo."
  if (!d.uso_justificativa || d.uso_justificativa.trim().length < 10) {
    return "Justifique a necessidade do carro (o porquê do uso dedicado ou coletivo)."
  }
  if (d.uso === "dedicado" && !d.condutor_dedicado_id) return "No uso dedicado, escolha o condutor."
  return null
}

export async function criarContrato(
  novo: NovoContrato
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculo_contratos_aluguel")
    .insert({
      numero_contrato_locadora: novo.numero,
      fornecedor_id: novo.fornecedor_id,
      responsavel_id: novo.responsavel_id,
      vigencia_inicio: novo.vigencia_inicio,
      vigencia_termino: novo.vigencia_termino,
      valor_mensal: novo.valor_mensal,
      finalidade: novo.finalidade,
      centro_custo_id: novo.centro_custo_id,
      departamento_id: novo.departamento_id,
      arquivo_contrato_url: novo.arquivo_contrato_url,
      uso: novo.uso,
      uso_justificativa: novo.uso_justificativa.trim(),
      condutor_dedicado_id: novo.uso === "dedicado" ? novo.condutor_dedicado_id : null,
      finalizado: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível registrar o contrato: ${mensagemErro(error)}` }
  }
  return { id: data.id }
}

// ── Edição e prorrogação (trilha em veiculos_contratos_historico) ───────────

/** Colunas do contrato que a edição mexe, com o rótulo do histórico. */
const CAMPOS_CONTRATO: Record<string, string> = {
  numero_contrato_locadora: "Nº do contrato",
  fornecedor_id: "Locadora",
  responsavel_id: "Responsável",
  vigencia_inicio: "Início da vigência",
  vigencia_termino: "Término da vigência",
  valor_mensal: "Valor mensal",
  finalidade: "Finalidade",
  centro_custo_id: "Centro de custo",
  departamento_id: "Departamento",
  arquivo_contrato_url: "Contrato assinado",
  finalizado: "Situação",
  uso: "Uso",
  uso_justificativa: "Justificativa do uso",
  condutor_dedicado_id: "Condutor dedicado",
}

export type EdicaoContrato = Omit<NovoContrato, "arquivo_contrato_url" | "responsavel_id" | "uso" | "uso_justificativa"> & {
  responsavel_id: string | null
  /** Nulo só em contrato antigo (Bubble) que segue sem uso informado. */
  uso: UsoLocacao | null
  uso_justificativa: string | null
  /** Nulo = mantém o arquivo atual. */
  arquivo_contrato_url: string | null
}

type Mudanca = { antes: Record<string, unknown>; depois: Record<string, unknown> }

/** Valor comparável: datas pelo dia, dinheiro em centavos, vazio = nulo. */
function normalizado(coluna: string, v: unknown): string | null {
  if (v === null || v === undefined || v === "") return null
  if (coluna === "valor_mensal") return Number(v).toFixed(2)
  if (coluna.startsWith("vigencia_")) return String(v).slice(0, 10)
  return String(v)
}

function diferencas(atual: Record<string, unknown>, novo: Record<string, unknown>): Mudanca {
  const antes: Record<string, unknown> = {}
  const depois: Record<string, unknown> = {}
  for (const [coluna, valor] of Object.entries(novo)) {
    if (normalizado(coluna, atual[coluna]) !== normalizado(coluna, valor)) {
      antes[coluna] = atual[coluna] ?? null
      depois[coluna] = valor ?? null
    }
  }
  return { antes, depois }
}

/**
 * Grava a mudança e a trilha juntas: se a trilha não grava, a mudança é
 * desfeita — alteração de contrato sem rastro não fica.
 */
async function aplicarComHistorico(
  contratoId: string,
  evento: "editado" | "prorrogado",
  mudanca: Mudanca,
  extra: { usuarioId: string; motivo: string | null; aditivo?: string | null }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("veiculo_contratos_aluguel")
    .update({ ...mudanca.depois, updated_at: new Date().toISOString() })
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", emp)
    .select("id")
  if (error) return { erro: `Não foi possível salvar o contrato: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Contrato não encontrado." }
  const { error: erroTrilha } = await admin.from("veiculos_contratos_historico").insert({
    contrato_id: contratoId,
    evento,
    usuario_id: extra.usuarioId,
    motivo: extra.motivo,
    antes: mudanca.antes,
    depois: mudanca.depois,
    arquivo_aditivo_url: extra.aditivo ?? null,
    emp_proprietaria_id: emp,
  })
  if (erroTrilha) {
    await admin.from("veiculo_contratos_aluguel").update(mudanca.antes).eq("id", contratoId)
    if (esquemaAusente(erroTrilha)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível registrar o histórico: ${mensagemErro(erroTrilha)}` }
  }
  return {}
}

async function contratoBruto(id: string): Promise<Record<string, unknown> | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("veiculo_contratos_aluguel")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return (data as Record<string, unknown> | null) ?? null
}

/** Corrige os dados cadastrais do contrato, com motivo e antes/depois na trilha. */
export async function editarContrato(
  id: string,
  nova: EdicaoContrato,
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string }> {
  if (!motivo.trim()) return { erro: "Informe o motivo da alteração." }
  const atual = await contratoBruto(id)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (nova.vigencia_termino && nova.vigencia_termino < nova.vigencia_inicio) {
    return { erro: "O término é anterior ao início da vigência." }
  }
  const novo: Record<string, unknown> = {
    numero_contrato_locadora: nova.numero,
    fornecedor_id: nova.fornecedor_id,
    responsavel_id: nova.responsavel_id,
    vigencia_inicio: nova.vigencia_inicio,
    vigencia_termino: nova.vigencia_termino,
    valor_mensal: nova.valor_mensal,
    finalidade: nova.finalidade,
    centro_custo_id: nova.centro_custo_id,
    departamento_id: nova.departamento_id,
    ...(nova.arquivo_contrato_url ? { arquivo_contrato_url: nova.arquivo_contrato_url } : {}),
    uso: nova.uso,
    uso_justificativa: nova.uso_justificativa?.trim() || null,
    condutor_dedicado_id: nova.uso === "dedicado" ? nova.condutor_dedicado_id : null,
  }
  const mudanca = diferencas(atual, novo)
  if (Object.keys(mudanca.depois).length === 0) return { erro: "Nada foi alterado." }
  return aplicarComHistorico(id, "editado", mudanca, { usuarioId, motivo: motivo.trim() })
}

/**
 * Troca o condutor do contrato de uso dedicado, com motivo na trilha
 * ("Condutor dedicado: antes → depois").
 */
export async function trocarCondutorDedicado(
  id: string,
  novoCondutorId: string,
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string }> {
  if (!motivo.trim()) return { erro: "Informe o motivo da troca." }
  const atual = await contratoBruto(id)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (atual.finalizado === true) return { erro: "O contrato está finalizado." }
  if (atual.uso !== "dedicado") return { erro: "Só o contrato de uso dedicado tem condutor." }
  if (texto(atual.condutor_dedicado_id) === novoCondutorId) return { erro: "Esse já é o condutor do contrato." }
  return aplicarComHistorico(
    id,
    "editado",
    { antes: { condutor_dedicado_id: atual.condutor_dedicado_id ?? null }, depois: { condutor_dedicado_id: novoCondutorId } },
    { usuarioId, motivo: motivo.trim() }
  )
}

/**
 * Prorroga o contrato vigente: novo término (depois do atual) e, se mudou, novo
 * valor mensal, com o aditivo assinado anexado quando houver.
 */
export async function prorrogarContrato(
  id: string,
  dados: { termino: string; valorMensal: number | null; aditivo: File | null },
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string }> {
  const atual = await contratoBruto(id)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (atual.finalizado === true) return { erro: "O contrato está finalizado." }
  const inicio = texto(atual.vigencia_inicio)
  const termino = texto(atual.vigencia_termino)
  if (termino && dados.termino <= termino.slice(0, 10)) {
    return { erro: `O novo término precisa ser depois do atual (${formatarData(termino)}).` }
  }
  if (inicio && dados.termino < inicio.slice(0, 10)) {
    return { erro: "O novo término é anterior ao início da vigência." }
  }
  let aditivo: string | null = null
  if (dados.aditivo) {
    const r = await subirArquivoVeiculos("contratos/aditivos", dados.aditivo)
    if (r.erro) return { erro: `Aditivo: ${r.erro}` }
    aditivo = r.caminho ?? null
  }
  const mudanca = diferencas(atual, {
    vigencia_termino: dados.termino,
    ...(dados.valorMensal !== null ? { valor_mensal: dados.valorMensal } : {}),
  })
  const r = await aplicarComHistorico(id, "prorrogado", mudanca, {
    usuarioId,
    motivo: motivo.trim() || null,
    aditivo,
  })
  if (r.erro && aditivo) {
    const admin = await createAdminClient()
    await admin.storage.from("veiculos").remove([aditivo])
  }
  return r
}

export type EventoContrato = {
  id: string
  evento: "editado" | "prorrogado"
  /** "Prorrogado", "Finalizado", "Reaberto" ou "Editado" — para a tela. */
  titulo: string
  quando: string
  autor: string | null
  motivo: string | null
  /** "Rótulo: antes → depois", já formatado para a tela. */
  mudancas: string[]
  aditivoUrl: string | null
}

/** Trilha do contrato, mais recente primeiro (vazia antes da migração). */
export async function historicoDoContrato(id: string): Promise<EventoContrato[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos_contratos_historico")
    .select("id, evento, usuario_id, motivo, antes, depois, arquivo_aditivo_url, created_at")
    .eq("contrato_id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
  if (error) return []
  const linhas = (data ?? []) as Record<string, unknown>[]

  // Ids (locadora, pessoas, centro, depto) viram nomes na trilha.
  const objeto = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {})
  const ids = (coluna: string) =>
    [...new Set(linhas.flatMap((l) => [objeto(l.antes)[coluna], objeto(l.depois)[coluna]]).filter((v): v is string => typeof v === "string"))]
  const [autores, responsaveis, empresas, centros, deptos] = await Promise.all([
    nomesDosUsuarios(linhas.map((l) => String(l.usuario_id ?? "")).filter(Boolean)),
    nomesDosUsuarios([...ids("responsavel_id"), ...ids("condutor_dedicado_id")]),
    ids("fornecedor_id").length
      ? admin.from("empresa").select("id, nome_fantasia, nome_razao").in("id", ids("fornecedor_id"))
      : Promise.resolve({ data: [] }),
    ids("centro_custo_id").length
      ? admin.from("centros_de_custo").select("id, acesso, nome_da_conta").in("id", ids("centro_custo_id"))
      : Promise.resolve({ data: [] }),
    ids("departamento_id").length
      ? admin.from("empresa_departamentos").select("id, nome").in("id", ids("departamento_id"))
      : Promise.resolve({ data: [] }),
  ])
  const nomePor = (rows: unknown, rotulo: (r: Record<string, unknown>) => string) =>
    new Map(((rows ?? []) as Record<string, unknown>[]).map((r) => [String(r.id), rotulo(r)]))
  const empresaNome = nomePor(empresas.data, (r) => String(r.nome_fantasia || r.nome_razao || "(sem nome)"))
  const centroNome = nomePor(centros.data, rotuloCentroCusto)
  const deptoNome = nomePor(deptos.data, (r) => String(r.nome ?? ""))

  const mostrar = (coluna: string, v: unknown): string => {
    if (v === null || v === undefined || v === "") return "—"
    const s = String(v)
    if (coluna === "vigencia_inicio" || coluna === "vigencia_termino") return formatarData(s)
    if (coluna === "valor_mensal") return formatarMoeda(Number(v))
    if (coluna === "fornecedor_id") return empresaNome.get(s) ?? "(locadora)"
    if (coluna === "responsavel_id") return responsaveis.get(s) ?? "(pessoa)"
    if (coluna === "centro_custo_id") return centroNome.get(s) ?? "(centro)"
    if (coluna === "departamento_id") return deptoNome.get(s) ?? "(departamento)"
    if (coluna === "arquivo_contrato_url") return "novo arquivo"
    if (coluna === "finalizado") return v === true ? "Finalizado" : "Vigente"
    if (coluna === "uso") return v === "dedicado" ? "Dedicado" : v === "coletivo" ? "Coletivo" : s
    if (coluna === "condutor_dedicado_id") return responsaveis.get(s) ?? "(pessoa)"
    return s
  }

  return Promise.all(
    linhas.map(async (l) => {
      const antes = objeto(l.antes)
      const depois = objeto(l.depois)
      return {
        id: String(l.id),
        evento: l.evento === "prorrogado" ? ("prorrogado" as const) : ("editado" as const),
        // Finalizar e reabrir gravam como edição só da Situação.
        titulo:
          l.evento === "prorrogado"
            ? "Prorrogado"
            : Object.keys(depois).join() === "finalizado"
              ? depois.finalizado === true
                ? "Finalizado"
                : "Reaberto"
              : "Editado",
        quando: String(l.created_at),
        autor: l.usuario_id ? (autores.get(String(l.usuario_id)) ?? null) : null,
        motivo: texto(l.motivo),
        mudancas: Object.keys(depois).map(
          (c) => `${CAMPOS_CONTRATO[c] ?? c}: ${mostrar(c, antes[c])} → ${mostrar(c, depois[c])}`
        ),
        aditivoUrl: await urlArquivoVeiculos(texto(l.arquivo_aditivo_url)),
      }
    })
  )
}

/**
 * Encerra o contrato. Os veículos FICAM no contrato, no histórico de
 * vínculos (o período fecha hoje, sem marcar "desvinculado"); deixam só de
 * ter este como contrato atual, para poderem ir a outro. Fica na trilha como
 * "Situação: Vigente → Finalizado", com as placas.
 */
export async function finalizarContrato(
  id: string,
  usuarioId: string
): Promise<{ erro?: string }> {
  const atual = await contratoBruto(id)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (atual.finalizado === true) return { erro: "O contrato já está finalizado." }
  const admin = await createAdminClient()
  const { data: vinculados } = await admin
    .from("veiculos")
    .select("placa")
    .eq("contrato_aluguel_id", id)
  const placas = (vinculados ?? []).map((v) => texto(v.placa)).filter(Boolean)
  const r = await aplicarComHistorico(
    id,
    "editado",
    { antes: { finalizado: false }, depois: { finalizado: true } },
    {
      usuarioId,
      motivo: placas.length ? `Finalizado; veículos mantidos no contrato: ${placas.join(", ")}.` : "Finalizado.",
    }
  )
  if (r.erro) return r
  // Os vínculos fecham no término da vigência, se ele já passou — finalizar
  // dois meses depois não estica o período dos carros no contrato.
  const terminoVigencia = texto(atual.vigencia_termino)?.slice(0, 10) ?? null
  const hoje = terminoVigencia && terminoVigencia < hojeSP() ? terminoVigencia : hojeSP()
  // Veículo ligado sem vínculo registrado (de antes do histórico): registra o
  // período agora, para o contrato não perdê-lo.
  const { data: abertos } = await admin
    .from("veiculo_contrato_aluguel_vinculo")
    .select("veiculo_id")
    .eq("contrato_id", id)
    .is("termino", null)
  const comVinculo = new Set((abertos ?? []).map((v) => String(v.veiculo_id)))
  const { data: ligados } = await admin.from("veiculos").select("id").eq("contrato_aluguel_id", id)
  const semVinculo = (ligados ?? []).map((v) => String(v.id)).filter((v) => !comVinculo.has(v))
  if (semVinculo.length) {
    const emp = await tenantAtual()
    await admin.from("veiculo_contrato_aluguel_vinculo").insert(
      semVinculo.map((veiculo_id) => ({
        veiculo_id,
        contrato_id: id,
        inicio: texto(atual.vigencia_inicio)?.slice(0, 10) ?? null,
        termino: hoje,
        desvinculado: false,
        emp_proprietaria_id: emp,
      }))
    )
  }
  await admin
    .from("veiculo_contrato_aluguel_vinculo")
    .update({ termino: hoje })
    .eq("contrato_id", id)
    .is("termino", null)
  await admin
    .from("veiculos")
    .update({ contrato_aluguel_id: null, eh_alugado: false, updated_at: new Date().toISOString() })
    .eq("contrato_aluguel_id", id)
  return {}
}

/**
 * Desfaz a finalização (finalizado por engano ou a locação voltou), com
 * motivo na trilha. Os veículos que estavam no contrato quando ele foi
 * finalizado voltam com ele — menos os que já foram para outro contrato.
 */
export async function reabrirContrato(
  id: string,
  usuarioId: string,
  motivo: string
): Promise<{ erro?: string }> {
  if (!motivo.trim()) return { erro: "Informe o motivo da reabertura." }
  const atual = await contratoBruto(id)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (atual.finalizado !== true) return { erro: "O contrato não está finalizado." }
  const r = await aplicarComHistorico(
    id,
    "editado",
    { antes: { finalizado: true }, depois: { finalizado: false } },
    { usuarioId, motivo: motivo.trim() }
  )
  if (r.erro) return r
  // Os vínculos que a finalização fechou: os de término mais recente, sem
  // "desvinculado" (quem saiu antes do fim não volta).
  const admin = await createAdminClient()
  const { data: fechados } = await admin
    .from("veiculo_contrato_aluguel_vinculo")
    .select("id, veiculo_id, termino")
    .eq("contrato_id", id)
    .eq("desvinculado", false)
    .not("termino", "is", null)
  const ultimo = (fechados ?? []).map((v) => String(v.termino)).sort().pop()
  for (const v of (fechados ?? []).filter((v) => String(v.termino) === ultimo)) {
    const { data: veic } = await admin
      .from("veiculos")
      .select("contrato_aluguel_id")
      .eq("id", String(v.veiculo_id))
      .maybeSingle()
    if (texto(veic?.contrato_aluguel_id)) continue
    await admin.from("veiculo_contrato_aluguel_vinculo").update({ termino: null }).eq("id", String(v.id))
    await admin
      .from("veiculos")
      .update({ contrato_aluguel_id: id, eh_alugado: true, updated_at: new Date().toISOString() })
      .eq("id", String(v.veiculo_id))
  }
  return {}
}

// ── Veículos do contrato (vínculo pela tela do contrato) ────────────────────

export type VeiculoParaVincular = {
  id: string
  rotulo: string
  /** Está em outro contrato: vincular aqui o tira de lá. */
  outroContrato: boolean
}

/** Veículos ativos que ainda não estão neste contrato. */
export async function veiculosParaVincular(contratoId: string): Promise<VeiculoParaVincular[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("veiculos")
    .select("id, placa, marca_modelo, contrato_aluguel_id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("inativo", false)
    .order("placa", { ascending: true })
  return ((data ?? []) as Record<string, unknown>[])
    .filter((v) => texto(v.contrato_aluguel_id) !== contratoId)
    .map((v) => ({
      id: String(v.id),
      rotulo: [texto(v.placa) ?? "s/ placa", texto(v.marca_modelo)].filter(Boolean).join(" — "),
      outroContrato: Boolean(texto(v.contrato_aluguel_id)),
    }))
}

/** Liga o veículo ao contrato vigente (e o marca como alugado). */
export async function vincularVeiculoAoContrato(
  contratoId: string,
  veiculoId: string
): Promise<{ erro?: string }> {
  const atual = await contratoBruto(contratoId)
  if (!atual) return { erro: "Contrato não encontrado." }
  if (atual.finalizado === true) return { erro: "O contrato está finalizado — reabra antes de vincular." }
  return atualizarVeiculo(veiculoId, { contrato_aluguel_id: contratoId, eh_alugado: true })
}

/** Tira o veículo do contrato (só se estiver neste contrato). */
export async function desvincularVeiculoDoContrato(
  contratoId: string,
  veiculoId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("veiculos")
    .update({ contrato_aluguel_id: null, eh_alugado: false, updated_at: new Date().toISOString() })
    .eq("id", veiculoId)
    .eq("contrato_aluguel_id", contratoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: `Não foi possível desvincular: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "O veículo não está neste contrato." }
  await registrarVinculoContrato(veiculoId, null)
  return {}
}

/** Ordem mensal do aluguel ('Em autorização', tipo legado). */
export async function gerarOrdemAluguel(
  contratoId: string,
  dados: {
    /** Período cobrado, "dd/mm/aaaa a dd/mm/aaaa" — não é o mês: uma locação
     *  curta e a prorrogação podem ser cobradas à parte no mesmo mês. */
    periodo: string
    valor: number
    vencimento: string | null
    fatura?: File | null
    boleto?: File | null
    /** Só dígitos; com ela (ou o arquivo do boleto) a forma vira Boleto. */
    linhaDigitavel?: string | null
    /** Padrão: locação (mensalidade/diárias). */
    categoria?: CategoriaLocacao
  }
): Promise<{ erro?: string; id?: string }> {
  const contrato = await buscarContrato(contratoId)
  if (!contrato) return { erro: "Contrato não encontrado." }
  if (contrato.finalizado) return { erro: "O contrato está finalizado." }
  if (!contrato.fornecedor_id) {
    return { erro: "O contrato não tem fornecedor definido." }
  }
  if (dados.valor <= 0) return { erro: "Informe o valor da mensalidade." }

  const admin = await createAdminClient()
  const categoria = dados.categoria ?? "locacao"
  // Categoria no meio da descrição: a mesma TAG e a mensalidade do mesmo
  // período são cobranças diferentes (a trava de repetição compara o texto).
  const descricao = `Locação de veículos — ${categoria === "locacao" ? "" : `${rotuloCategoria(categoria)} — `}contrato ${contrato.numero ?? ""} (${dados.periodo})`
  // O mesmo período não pode ser cobrado duas vezes. Locação, TAG e seguro
  // não se sobrepõem (dois lançamentos do mesmo mês com datas diferentes são a
  // mesma cobrança); infração e outras taxas podem repetir o período — aí só o
  // texto idêntico é repetição. Cancelada e estornada não contam.
  const periodoNovo = periodoDaDescricao(`(${dados.periodo})`)
  const semSobreposicao = categoria === "locacao" || categoria === "tag" || categoria === "seguro"
  /** Cobranças deste contrato que batem com a nova (exceto `ignorar`), com a mensagem. */
  const conflitos = async (ignorar?: string) => {
    const { data: existentes } = await admin
      .from("ordens_pagamento")
      .select("id, created_at, descricao, categoria_locacao")
      .eq("contrato_aluguel_id", contratoId)
      .not("situacao", "in", '("Cancelada","Estornado")')
      .not("excluido", "is", true)
    const achados: { id: string; criadaEm: string; erro: string }[] = []
    for (const o of existentes ?? []) {
      if (ignorar && String(o.id) === ignorar) continue
      const cat = (texto(o.categoria_locacao) ?? "locacao") as CategoriaLocacao
      if (cat !== categoria) continue
      const base = { id: String(o.id), criadaEm: String(o.created_at ?? "") }
      if (o.descricao === descricao) {
        achados.push({ ...base, erro: `Já existe ordem deste contrato para o período ${dados.periodo}.` })
        continue
      }
      if (!semSobreposicao || !periodoNovo) continue
      const p = periodoDaDescricao(o.descricao)
      if (p && p.de <= periodoNovo.ate && periodoNovo.de <= p.ate) {
        achados.push({
          ...base,
          erro: `Este período encosta numa cobrança que já existe (${p.rotulo.replace(/^Período /, "")}) — o mesmo dia não pode ser cobrado duas vezes. Ajuste as datas.`,
        })
      }
    }
    return achados
  }
  const antes = await conflitos()
  if (antes.length > 0) return { erro: antes[0].erro }
  // Fatura = documento fiscal da locação; boleto, quando houver, define a forma.
  // Ficam no bucket das ordens (compras), onde o Financeiro os abre. Boleto só
  // em PDF, como em Documentos da ordem.
  const subidos: string[] = []
  const subir = async (pasta: "notas" | "boletos", arquivo: File | null | undefined) => {
    if (!arquivo || arquivo.size === 0) return { caminho: null as string | null }
    const r = await (pasta === "boletos" ? subirPdfCompras : subirComprovanteCompras)(
      `${pasta}/locacao/${contratoId}`,
      arquivo
    )
    if (r.caminho) subidos.push(r.caminho)
    return { caminho: r.caminho ?? null, erro: r.erro }
  }
  const descartar = async () => {
    if (subidos.length) await admin.storage.from("compras").remove(subidos)
  }
  const fatura = await subir("notas", dados.fatura)
  if (fatura.erro) return { erro: `Fatura: ${fatura.erro}` }
  const boleto = await subir("boletos", dados.boleto)
  if (boleto.erro) {
    await descartar()
    return { erro: `Boleto: ${boleto.erro}` }
  }

  // Mensalidade no valor do contrato é pagamento ordinário fixo, aprovado na
  // assinatura; valor diferente passa pela alçada.
  // Só um mês cheio (28 a 31 dias) é a parcela ordinária: locação curta ou
  // período quebrado pelo valor cheio passa pela alçada.
  const diasPeriodo = periodoNovo
    ? Math.round((Date.parse(`${periodoNovo.ate}T12:00:00Z`) - Date.parse(`${periodoNovo.de}T12:00:00Z`)) / 86_400_000) + 1
    : 0
  const ordinariaFixa =
    categoria === "locacao" &&
    diasPeriodo >= 28 && diasPeriodo <= 31 &&
    contrato.valor_mensal !== null && Math.abs(contrato.valor_mensal - dados.valor) < 0.005
  const { data: criada, error } = await inserirOrdemVerificada({
    codigo: gerarCodigoProcesso(),
    tipo: TIPO_ORDEM_ALUGUEL,
    categoria_locacao: categoria,
    descricao,
    ...camposAutorizacaoInicial(
      ordinariaFixa ? motivoDispensaContrato(contrato.numero ?? null) : null
    ),
    valor_inicial_cobranca: dados.valor,
    vencimento: dados.vencimento,
    ...(fatura.caminho ? { arquivo_nota_fiscal: fatura.caminho } : {}),
    ...(boleto.caminho ? { arquivo_boleto: boleto.caminho } : {}),
    ...(dados.linhaDigitavel ? { boleto_linha_digitavel: dados.linhaDigitavel } : {}),
    ...(boleto.caminho || dados.linhaDigitavel ? { forma_pagamento: "Boleto" } : {}),
    beneficiario_fornecedor_id: contrato.fornecedor_id,
    departamento_id: contrato.departamento_id,
    centro_custo_despesa_id: contrato.centro_custo_id,
    contrato_aluguel_id: contratoId,
    excluido: false,
    emp_proprietaria_id: await tenantAtual(),
  }, {})
  if (error || !criada) {
    await descartar()
    if (error && esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível gerar a ordem: ${mensagemErro(error)}` }
  }
  // Clique duplo ou duas pessoas ao mesmo tempo passam juntas pela conferência
  // acima. Conferida de novo depois de gravar: entre as que batem, fica a mais
  // antiga (data de criação, depois o id) — as duas chamadas chegam à mesma
  // conclusão, e a outra é excluída antes de alguém vê-la.
  const minha = { id: String(criada.id), criadaEm: String((criada as Record<string, unknown>).created_at ?? "") }
  if (!minha.criadaEm) {
    const { data: lida } = await admin.from("ordens_pagamento").select("created_at").eq("id", minha.id).maybeSingle()
    minha.criadaEm = String(lida?.created_at ?? "")
  }
  const depois = await conflitos(minha.id)
  const anterior = depois.find((o) => o.criadaEm < minha.criadaEm || (o.criadaEm === minha.criadaEm && o.id < minha.id))
  if (anterior) {
    await admin.from("ordens_pagamento").update({ excluido: true }).eq("id", minha.id)
    await descartar()
    return { erro: "Esta cobrança acabou de ser gerada (clique duplo ou outra pessoa ao mesmo tempo) — ela já está na lista." }
  }
  await registrarEvento(String(criada.id), "criada", await usuarioDaTrilha(), `${rotuloCategoria(categoria)}: cobrança do período ${dados.periodo} do contrato de locação.`)
  return { id: minha.id }
}

/**
 * Quem estava com o carro no dia (29/11/2026) — para a multa que chega pela
 * locadora virar infração do condutor certo: a saída que cobre a data (saiu
 * até o dia e voltou no dia ou depois, ou ainda não voltou); sem saída, o
 * condutor dedicado do contrato de locação do carro.
 */
export async function condutorDoDia(
  veiculoId: string,
  data: string
): Promise<{ condutorId: string | null; origem: "uso" | "dedicado" | null }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: usos } = await admin
    .from("veiculos_disponibilidade")
    .select("condutor_id, data_retirada, data_devolucao")
    .eq("emp_proprietaria_id", emp)
    .eq("veiculo_id", veiculoId)
    .lte("data_retirada", data)
    .order("data_retirada", { ascending: false })
    .limit(5)
  const uso = (usos ?? []).find(
    (u) => u.condutor_id && (!u.data_devolucao || String(u.data_devolucao).slice(0, 10) >= data)
  )
  if (uso) return { condutorId: String(uso.condutor_id), origem: "uso" }
  const { data: carro } = await admin.from("veiculos").select("contrato_aluguel_id").eq("id", veiculoId).maybeSingle()
  const contrato = texto(carro?.contrato_aluguel_id)
  if (contrato) {
    const u = (await usoDosContratos([contrato])).get(contrato)
    if (u?.usoLocacao === "dedicado" && u.condutorDedicadoId) return { condutorId: u.condutorDedicadoId, origem: "dedicado" }
  }
  return { condutorId: null, origem: null }
}

// ── Alertas da locação (painel de Veículos) ─────────────────────────────────

export type AlertaLocacao = {
  chave: string
  texto: string
  href: string
  /** Já passou do ponto (contrato vencido, fatura atrasada) — em destaque. */
  grave: boolean
}

/**
 * O que pede atenção nos contratos de locação vigentes: contrato que já
 * terminou sem prorrogação nem finalização, trecho da vigência sem cobrança
 * há mais de 30 dias (mesmo cálculo do resumo do contrato) e cobrança não
 * paga sem a fatura anexada. "Termina em breve" continua em resumoVeiculos.
 */
export async function alertasLocacao(): Promise<AlertaLocacao[]> {
  const { contratos } = await listarContratos({ situacao: "vigentes" })
  if (contratos.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const ordens = await lerEmLotesPorIds<Record<string, unknown>>(
    contratos.map((c) => c.id),
    (fatia, de, ate) =>
      admin
        .from("ordens_pagamento")
        .select("id, contrato_aluguel_id, descricao, situacao, valor_inicial_cobranca, data_pagamento, arquivo_nota_fiscal, categoria_locacao")
        .eq("emp_proprietaria_id", emp)
        .in("contrato_aluguel_id", fatia)
        .not("excluido", "is", true)
        .order("vencimento", { ascending: true })
        .order("id")
        .range(de, ate)
  )
  const porContrato = new Map<string, Record<string, unknown>[]>()
  for (const o of ordens) {
    const chave = String(o.contrato_aluguel_id)
    porContrato.set(chave, [...(porContrato.get(chave) ?? []), o])
  }

  const hoje = hojeSP()
  const alertas: AlertaLocacao[] = []
  for (const c of contratos) {
    const nome = `Contrato de aluguel ${c.numero ?? ""}${c.fornecedorNome ? ` (${c.fornecedorNome})` : ""}`
    const href = `/painel/veiculos/contratos/${c.id}`
    const termino = c.vigencia_termino?.slice(0, 10) ?? null
    if (termino && termino < hoje) {
      alertas.push({
        chave: `locacao-vencido-${c.id}`,
        texto: `${nome} terminou em ${formatarData(termino)} e não foi prorrogado nem finalizado`,
        href: `${href}?prorrogar=1`,
        grave: true,
      })
    }
    // Contrato antigo (Bubble) ou reaberto sem o uso: o carro dele segue
    // oferecido na recepção como se fosse coletivo, até alguém definir.
    if (!c.uso) {
      alertas.push({
        chave: `locacao-sem-uso-${c.id}`,
        texto: `${nome}: uso não definido (dedicado ou coletivo)${c.qtdVeiculosAtuais > 0 ? " — enquanto isso, o carro é oferecido na recepção" : ""}`,
        href: `${href}?uso=1`,
        grave: c.qtdVeiculosAtuais > 0,
      })
    }
    const lista = porContrato.get(c.id) ?? []
    const resumo = resumoLocacao(
      c,
      lista.map((o) => ({
        descricao: texto(o.descricao),
        situacao: texto(o.situacao),
        valor: numero(o.valor_inicial_cobranca),
        data_pagamento: texto(o.data_pagamento),
        categoria: texto(o.categoria_locacao),
      })),
      hoje
    )
    for (const t of resumo.semCobranca.filter((t) => t.atrasado)) {
      alertas.push({
        chave: `locacao-lacuna-${c.id}-${t.de}`,
        texto: `${nome}: ${formatarData(t.de)} a ${formatarData(t.ate)} sem cobrança (${t.dias} dia${t.dias === 1 ? "" : "s"}) — a fatura chegou?`,
        href,
        grave: true,
      })
    }
    const semFatura = lista.filter(
      (o) =>
        !["Cancelada", "Estornado", "Paga"].includes(String(o.situacao ?? "")) &&
        !o.data_pagamento &&
        !texto(o.arquivo_nota_fiscal)
    ).length
    if (semFatura > 0) {
      alertas.push({
        chave: `locacao-sem-fatura-${c.id}`,
        texto: `${nome}: ${semFatura} cobrança${semFatura === 1 ? "" : "s"} sem fatura anexada`,
        href,
        grave: false,
      })
    }
  }
  return alertas
}

// ── Resumo (dashboard) ─────────────────────────────────────────────────────

export type ResumoVeiculos = {
  frotaAtiva: number
  emUso: number | null
  solicitacoesPendentes: number | null
  cobrancasPendentes: number | null
  cnhsVencendo: Condutor[]
  segurosVencendo: { id: string; placa: string | null; vencimento: string }[]
  /** Licenciamento e IPVA dos carros próprios (o de locação é da locadora). */
  obrigacoesVencendo: { id: string; placa: string | null; tipo: "licenciamento" | "ipva"; vencimento: string }[]
  contratosVencendo: ContratoLinha[]
  emManutencao: number
  /** false = rodar supabase/veiculos.sql. */
  disponivel: boolean
}

export async function resumoVeiculos(): Promise<ResumoVeiculos> {
  const admin = await createAdminClient()
  const hoje = hojeSP()
  const em30dias = new Date(Date.parse(`${hoje}T12:00:00Z`) + 30 * 86_400_000)
    .toISOString()
    .slice(0, 10)

  const [frota, manutencao, solicitacoes, cobrancas, seguros, condutoresRes, contratosRes] =
    await Promise.all([
      admin
        .from("veiculos")
        .select("id", { count: "exact", head: true })
        .eq("emp_proprietaria_id", await tenantAtual())
        .eq("inativo", false),
      admin
        .from("veiculos")
        .select("id", { count: "exact", head: true })
        .eq("emp_proprietaria_id", await tenantAtual())
        .eq("inativo", false)
        .eq("manutencao", true),
      admin
        .from("veiculos_agendamentos")
        .select("id", { count: "exact", head: true })
        .eq("situacao", "solicitada"),
      admin
        .from("veiculos_infracoes")
        .select("id", { count: "exact", head: true })
        .eq("cobranca_situacao", "pendente"),
      admin
        .from("veiculos")
        .select("id, placa, seguro_vencimento, licenciamento_vencimento, ipva_vencimento, contrato_aluguel_id, eh_alugado")
        .eq("emp_proprietaria_id", await tenantAtual())
        .eq("inativo", false)
        .or(`seguro_vencimento.lte.${em30dias},licenciamento_vencimento.lte.${em30dias},ipva_vencimento.lte.${em30dias}`),
      listarCondutores(),
      listarContratos({ situacao: "vigentes" }),
    ])

  const [ultimas, ativos] = await Promise.all([
    ultimasMovimentacoes(),
    admin.from("veiculos").select("id").eq("emp_proprietaria_id", await tenantAtual()).eq("inativo", false),
  ])
  const idsAtivos = new Set((ativos.data ?? []).map((v) => String(v.id)))
  const emUsoAgora =
    ultimas === null ? null : [...ultimas].filter(([id, u]) => u.aberta && idsAtivos.has(id)).length

  const cnhsVencendo = condutoresRes.condutores.filter(
    (c) =>
      c.autorizado &&
      c.cnh_validade !== null &&
      c.cnh_validade <= em30dias
  )
  const contratosVencendo = contratosRes.contratos.filter(
    (c) =>
      c.vigencia_termino !== null &&
      c.vigencia_termino >= hoje &&
      c.vigencia_termino <= em30dias
  )

  return {
    frotaAtiva: frota.count ?? 0,
    emUso: emUsoAgora,
    // Head-count com coluna ausente volta count null — sinal de rodar o SQL.
    solicitacoesPendentes: solicitacoes.error
      ? null
      : (solicitacoes.count ?? null),
    cobrancasPendentes: cobrancas.error ? null : (cobrancas.count ?? null),
    cnhsVencendo,
    segurosVencendo: ((seguros.data ?? []) as Record<string, unknown>[])
      .filter((v) => v.seguro_vencimento && String(v.seguro_vencimento) <= em30dias)
      .map((v) => ({
        id: String(v.id),
        placa: texto(v.placa),
        vencimento: String(v.seguro_vencimento),
      })),
    obrigacoesVencendo: ((seguros.data ?? []) as Record<string, unknown>[])
      .filter((v) => !v.contrato_aluguel_id && v.eh_alugado !== true)
      .flatMap((v) =>
        (["licenciamento", "ipva"] as const)
          .map((tipo) => ({ tipo, data: texto(v[`${tipo}_vencimento`]) }))
          .filter((o) => o.data !== null && o.data <= em30dias)
          .map((o) => ({ id: String(v.id), placa: texto(v.placa), tipo: o.tipo, vencimento: o.data! }))
      )
      .sort((a, b) => a.vencimento.localeCompare(b.vencimento)),
    contratosVencendo,
    emManutencao: manutencao.count ?? 0,
    disponivel: condutoresRes.disponivel && ultimas !== null,
  }
}

// ── Arquivos (bucket 'veiculos') ───────────────────────────────────────────

/** URL assinada (1h); caminhos http(s) legados do Bubble passam direto. */
export async function urlArquivoVeiculos(
  caminho: string | null
): Promise<string | null> {
  if (!caminho) return null
  if (/^(https?:)?\/\//.test(caminho)) {
    return caminho.startsWith("//") ? `https:${caminho}` : caminho
  }
  const admin = await createAdminClient()
  const { data } = await admin.storage
    .from("veiculos")
    .createSignedUrl(caminho, 3600)
  return data?.signedUrl ?? null
}

const TIPOS_ARQUIVO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  // A leitura da CNH por IA aceita foto WEBP; o arquivo tem de poder ser salvo.
  "image/webp": "webp",
}

/** Sobe PDF/JPG/PNG/WEBP no bucket 'veiculos' e devolve o caminho gravável. */
export async function subirArquivoVeiculos(
  prefixo: string,
  arquivo: File
): Promise<{ caminho?: string; erro?: string }> {
  const extensao = TIPOS_ARQUIVO[arquivo.type]
  if (!extensao) return { erro: "O arquivo deve ser PDF, JPG, PNG ou WEBP." }
  if (arquivo.size > 5 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 5 MB." }
  }
  const caminho = `${prefixo}/${Date.now()}.${extensao}`
  const admin = await createAdminClient()
  const { error } = await admin.storage
    .from("veiculos")
    .upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { erro: `Falha ao subir o arquivo: ${mensagemErro(error)}` }
  return { caminho }
}

// ── Lookups ────────────────────────────────────────────────────────────────

export type OpcaoUsuario = { id: string; nome: string }

/** Usuários ativos da entidade para os combos (condutor, responsável). */
export async function listarUsuariosAtivos(): Promise<OpcaoUsuario[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("permissoes")
    .select("usuario_id")
    .eq("emp_proprietaria_id", emp)
  if (error) throw new Error(`Falha ao listar usuários: ${mensagemErro(error)}`)
  const ids = [
    ...new Set(
      ((data ?? []) as Record<string, unknown>[])
        .map((p) => String(p.usuario_id ?? ""))
        .filter(Boolean)
    ),
  ]
  if (ids.length === 0) return []
  const { data: usuarios } = await admin
    .from("usuarios")
    .select("id, nome_completo, nome_guerra, inativo, deletado")
    .eq("emp_proprietaria_id", emp)
    .in("id", ids)
  return ((usuarios ?? []) as Record<string, unknown>[])
    .filter((u) => u.inativo !== true && u.deletado !== true)
    .map((u) => ({
      id: String(u.id),
      nome:
        [u.nome_completo, u.nome_guerra].find(
          (v): v is string => typeof v === "string" && v.trim() !== ""
        ) ?? "(sem nome)",
    }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
