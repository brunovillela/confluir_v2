import "server-only"

import { esquemaAusente, lerEmLotes, nomesDosUsuarios } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { type ConfigEventos, type ModoFoto } from "@/lib/eventos-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Módulo Eventos — inscrição e confirmação de presença.
 *
 * A FOTO tem três modos, e é o modo que define o regime legal:
 *   • 'nenhuma'    — não se pede.
 *   • 'visual'     — a recepção confere com o olho humano (dado comum).
 *   • 'biometrica' — alimenta reconhecimento facial (DADO SENSÍVEL, art. 11).
 * É configuração POR TENANT porque muitas entidades não têm catraca. O evento
 * pode pedir menos que o tenant permite, nunca mais.
 *
 * SQL: supabase/eventos.sql e supabase/eventos-termo-foto.sql
 */

export type { ConfigEventos, ModoFoto } from "@/lib/eventos-constantes"

export type SituacaoEvento =
  | "rascunho"
  | "publicado"
  | "encerrado"
  | "cancelado"
  | "adiado"

export type SituacaoInscricao =
  | "pendente"
  | "confirmada"
  | "recusada"
  | "cancelada"
  | "lista_espera"

export const SITUACOES_EVENTO: { valor: SituacaoEvento; rotulo: string }[] = [
  { valor: "rascunho", rotulo: "Rascunho" },
  { valor: "publicado", rotulo: "Publicado" },
  { valor: "encerrado", rotulo: "Encerrado" },
  { valor: "adiado", rotulo: "Adiado" },
  { valor: "cancelado", rotulo: "Cancelado" },
]

export const SITUACOES_INSCRICAO: {
  valor: SituacaoInscricao
  rotulo: string
}[] = [
  { valor: "pendente", rotulo: "Pendente" },
  { valor: "confirmada", rotulo: "Confirmada" },
  { valor: "lista_espera", rotulo: "Lista de espera" },
  { valor: "recusada", rotulo: "Recusada" },
  { valor: "cancelada", rotulo: "Cancelada" },
]

const CONFIG_PADRAO: ConfigEventos = {
  modo_foto: "nenhuma",
  retencao_foto_dias: 30,
  controle_acesso_nome: null,
  controle_acesso_exclusao_manual: true,
}

export type Evento = {
  id: string
  slug: string
  titulo: string | null
  descricao: string | null
  card_url: string | null
  local: string | null
  endereco: string | null
  inicio: string | null
  termino: string | null
  lotacao_maxima: number | null
  overbooking_percentual: number
  inscricoes_abrem_em: string | null
  inscricoes_fecham_em: string | null
  /** Fechadas à mão por quem organiza (antes do prazo); null = não fechadas. */
  inscricoes_encerradas_em: string | null
  inscricoes_encerradas_por: string | null
  /** Recado de quem fechou, mostrado a quem tenta se inscrever. */
  inscricoes_encerradas_mensagem: string | null
  limite_inscricoes: number | null
  cota_convidados: number | null
  exige_aprovacao: boolean
  confirma_filiado_automatico: boolean
  exige_foto: boolean
  exige_rsvp: boolean
  rsvp_abre_em: string | null
  rsvp_enviado_lote_em: string | null
  /** Lembrete aos confirmados na véspera (29/11/2026; padrão ligado). */
  lembrete_vespera: boolean
  /** Emite certificado de participação a quem teve presença (29/11/2026). */
  certificado: boolean
  situacao: SituacaoEvento
  adiado_para: string | null
  motivo_situacao: string | null
  agenda_id: string | null
  criadoPorNome: string | null
  created_at: string
}

export type DiaEvento = {
  id: string
  data: string
  hora_inicio: string | null
  hora_fim: string | null
  rotulo: string | null
  ordem: number
}

/**
 * Contas de lotação. `vagas` já inclui o overbooking; `excedeLotacao` avisa
 * quando os confirmados passaram da lotação REAL do local — que é limitada
 * pelas normas de prevenção e combate a incêndio e pânico e não pode ser
 * ultrapassada no dia.
 */
export type Capacidade = {
  lotacao: number | null
  overbookingPercentual: number
  vagas: number | null
  confirmadas: number
  pendentes: number
  listaEspera: number
  restantes: number | null
  lotado: boolean
  excedeLotacao: boolean
  /** Vagas guardadas para convidados lançados de dentro. */
  cotaConvidados: number
  convidadosConfirmados: number
  /** Quanto da cota ainda não foi usado. */
  cotaRestante: number
  /** O que o link público pode vender: vagas menos a cota. */
  vagasPublicas: number | null
  publicasRestantes: number | null
  lotadoPublico: boolean
}

// ── Configuração ─────────────────────────────────────────────────────────────

export async function obterConfig(): Promise<{
  ativo: boolean
  config: ConfigEventos
}> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("eventos_config")
    .select(
      "modo_foto, retencao_foto_dias, controle_acesso_nome, controle_acesso_exclusao_manual"
    )
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return { ativo: false, config: CONFIG_PADRAO }
    throw new Error(`Falha ao ler a configuração: ${mensagemErro(error)}`)
  }
  if (!data) return { ativo: true, config: CONFIG_PADRAO }
  return {
    ativo: true,
    config: {
      modo_foto: (data.modo_foto as ModoFoto) ?? "nenhuma",
      retencao_foto_dias: Number(data.retencao_foto_dias ?? 30),
      controle_acesso_nome: (data.controle_acesso_nome as string | null) ?? null,
      controle_acesso_exclusao_manual:
        data.controle_acesso_exclusao_manual !== false,
    },
  }
}

export type Termo = {
  id: string
  tipo: "inscricao" | "foto_visual" | "foto_biometrica"
  versao: number
  texto: string
}

/** Termos EM VIGOR do tenant — a inscrição guarda qual versão foi aceita. */
export async function termosEmVigor(): Promise<Termo[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("eventos_termos")
    .select("id, tipo, versao, texto")
    .eq("emp_proprietaria_id", emp)
    .eq("em_vigor", true)
    .order("versao", { ascending: false })
  if (error) return []
  return (data ?? []).map((t) => ({
    id: t.id as string,
    tipo: t.tipo as Termo["tipo"],
    versao: Number(t.versao ?? 1),
    texto: (t.texto as string) ?? "",
  }))
}

// ── Eventos ──────────────────────────────────────────────────────────────────

const CAMPOS_EVENTO =
  "id, slug, titulo, descricao, card_url, local, endereco, inicio, termino, lotacao_maxima, overbooking_percentual, inscricoes_abrem_em, inscricoes_fecham_em, inscricoes_encerradas_em, inscricoes_encerradas_por, inscricoes_encerradas_mensagem, limite_inscricoes, cota_convidados, exige_aprovacao, confirma_filiado_automatico, exige_foto, exige_rsvp, rsvp_abre_em, rsvp_enviado_lote_em, lembrete_vespera, certificado, situacao, adiado_para, motivo_situacao, agenda_id, criado_por, created_at"

function mapEvento(e: Record<string, unknown>, nome: string | null): Evento {
  return {
    id: e.id as string,
    slug: (e.slug as string) ?? "",
    titulo: (e.titulo as string | null) ?? null,
    descricao: (e.descricao as string | null) ?? null,
    card_url: (e.card_url as string | null) ?? null,
    local: (e.local as string | null) ?? null,
    endereco: (e.endereco as string | null) ?? null,
    inicio: (e.inicio as string | null) ?? null,
    termino: (e.termino as string | null) ?? null,
    lotacao_maxima: (e.lotacao_maxima as number | null) ?? null,
    overbooking_percentual: Number(e.overbooking_percentual ?? 0),
    inscricoes_abrem_em: (e.inscricoes_abrem_em as string | null) ?? null,
    inscricoes_fecham_em: (e.inscricoes_fecham_em as string | null) ?? null,
    inscricoes_encerradas_em: (e.inscricoes_encerradas_em as string | null) ?? null,
    inscricoes_encerradas_por: (e.inscricoes_encerradas_por as string | null) ?? null,
    inscricoes_encerradas_mensagem: (e.inscricoes_encerradas_mensagem as string | null) ?? null,
    limite_inscricoes: (e.limite_inscricoes as number | null) ?? null,
    cota_convidados: (e.cota_convidados as number | null) ?? null,
    exige_aprovacao: e.exige_aprovacao === true,
    confirma_filiado_automatico: e.confirma_filiado_automatico !== false,
    exige_foto: e.exige_foto === true,
    exige_rsvp: e.exige_rsvp === true,
    rsvp_abre_em: (e.rsvp_abre_em as string | null) ?? null,
    rsvp_enviado_lote_em: (e.rsvp_enviado_lote_em as string | null) ?? null,
    lembrete_vespera: e.lembrete_vespera !== false,
    certificado: e.certificado === true,
    situacao: (e.situacao as SituacaoEvento) ?? "rascunho",
    adiado_para: (e.adiado_para as string | null) ?? null,
    motivo_situacao: (e.motivo_situacao as string | null) ?? null,
    agenda_id: (e.agenda_id as string | null) ?? null,
    criadoPorNome: nome,
    created_at: e.created_at as string,
  }
}

export async function listarEventos(filtro: {
  situacao?: SituacaoEvento | "todos"
} = {}): Promise<{ ativo: boolean; eventos: Evento[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin
    .from("eventos")
    .select(CAMPOS_EVENTO)
    .eq("emp_proprietaria_id", emp)
  if (filtro.situacao && filtro.situacao !== "todos") {
    q = q.eq("situacao", filtro.situacao)
  }
  const { data, error } = await q.order("inicio", {
    ascending: false,
    nullsFirst: false,
  })
  if (error) {
    if (esquemaAusente(error)) return { ativo: false, eventos: [] }
    throw new Error(`Falha ao listar eventos: ${mensagemErro(error)}`)
  }
  const linhas = data ?? []
  const nomes = await nomesDosUsuarios(
    linhas.map((e) => e.criado_por).filter((v): v is string => !!v)
  )
  return {
    ativo: true,
    eventos: linhas.map((e) =>
      mapEvento(e, e.criado_por ? (nomes.get(e.criado_por as string) ?? null) : null)
    ),
  }
}

export async function obterEvento(id: string): Promise<Evento | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("eventos")
    .select(CAMPOS_EVENTO)
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .maybeSingle()
  if (!data) return null
  const nomes = await nomesDosUsuarios(
    data.criado_por ? [data.criado_por as string] : []
  )
  return mapEvento(
    data,
    data.criado_por ? (nomes.get(data.criado_por as string) ?? null) : null
  )
}

/**
 * Evento pela URL pública. Usa SERVICE ROLE de propósito: a página
 * `/evento/<slug>` é aberta a quem não tem sessão, e o tenant vem do
 * subdomínio (header injetado pelo proxy), não de um JWT.
 */
export async function obterEventoPublico(
  slug: string,
  tenantId: string
): Promise<Evento | null> {
  const service = await createAdminClient()
  const { data } = await service
    .from("eventos")
    .select(CAMPOS_EVENTO)
    .eq("emp_proprietaria_id", tenantId)
    .eq("slug", slug)
    .maybeSingle()
  if (!data) return null
  return mapEvento(data, null)
}

export async function listarDias(eventoId: string): Promise<DiaEvento[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("eventos_dias")
    .select("id, data, hora_inicio, hora_fim, rotulo, ordem")
    .eq("emp_proprietaria_id", emp)
    .eq("evento_id", eventoId)
    .order("ordem")
    .order("data")
  return (data ?? []).map((d) => ({
    id: d.id as string,
    data: d.data as string,
    hora_inicio: (d.hora_inicio as string | null) ?? null,
    hora_fim: (d.hora_fim as string | null) ?? null,
    rotulo: (d.rotulo as string | null) ?? null,
    ordem: Number(d.ordem ?? 0),
  }))
}

// ── Capacidade ───────────────────────────────────────────────────────────────

/** Vagas ofertadas = lotação + overbooking, arredondado para baixo. */
export function vagasOfertadas(
  lotacao: number | null,
  overbookingPercentual: number,
  limiteProprio: number | null
): number | null {
  if (lotacao === null) return limiteProprio
  const comOverbooking =
    lotacao + Math.floor((lotacao * (overbookingPercentual || 0)) / 100)
  if (limiteProprio === null) return comOverbooking
  return Math.min(comOverbooking, limiteProprio)
}

export async function capacidadeDoEvento(
  evento: Evento
): Promise<Capacidade> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // PostgREST corta em 1.000 linhas: contar só o primeiro lote subestimava
  // as confirmadas e abria vagas que não existem (overbooking).
  let linhas: LinhaCapacidade[] = []
  try {
    linhas = await lerEmLotes<LinhaCapacidade>((de, ate) =>
      admin
        .from("eventos_inscricoes")
        .select("situacao, reservada_por")
        .eq("emp_proprietaria_id", emp)
        .eq("evento_id", evento.id)
        .order("id")
        .range(de, ate)
    )
  } catch {
    linhas = []
  }

  return calcularCapacidade(evento, linhas)
}

type LinhaCapacidade = { situacao: string; reservada_por: string | null }

/** A conta em si, sem banco — para servir a um evento ou a uma lista. */
function calcularCapacidade(
  evento: Evento,
  linhas: LinhaCapacidade[]
): Capacidade {
  const confirmadas = linhas.filter((i) => i.situacao === "confirmada").length
  const pendentes = linhas.filter((i) => i.situacao === "pendente").length
  const listaEspera = linhas.filter((i) => i.situacao === "lista_espera").length
  const convidadosConfirmados = linhas.filter(
    (i) => i.situacao === "confirmada" && i.reservada_por !== null
  ).length

  const vagas = vagasOfertadas(
    evento.lotacao_maxima,
    evento.overbooking_percentual,
    evento.limite_inscricoes
  )
  const restantes = vagas === null ? null : Math.max(0, vagas - confirmadas)

  // A cota é uma reserva: o público não pode ocupá-la. Os convidados, em
  // compensação, podem transbordar para as vagas públicas que sobrarem — o
  // limite duro é sempre o total.
  const cotaConvidados = Math.max(0, evento.cota_convidados ?? 0)
  const cotaRestante = Math.max(0, cotaConvidados - convidadosConfirmados)
  const vagasPublicas = vagas === null ? null : Math.max(0, vagas - cotaRestante)
  const publicasUsadas = confirmadas - convidadosConfirmados
  // Duas travas, e vale a mais apertada: a reserva de convidados e o total.
  // Sem a segunda, uma cota já consumida pelos convidados devolveria ao
  // público vagas que o auditório não tem mais.
  const publicasRestantes =
    vagasPublicas === null
      ? null
      : Math.min(
          Math.max(0, vagasPublicas - publicasUsadas),
          restantes ?? Number.MAX_SAFE_INTEGER
        )

  return {
    lotacao: evento.lotacao_maxima,
    overbookingPercentual: evento.overbooking_percentual,
    vagas,
    confirmadas,
    pendentes,
    listaEspera,
    restantes,
    lotado: vagas !== null && confirmadas >= vagas,
    excedeLotacao:
      evento.lotacao_maxima !== null && confirmadas > evento.lotacao_maxima,
    cotaConvidados,
    convidadosConfirmados,
    cotaRestante,
    vagasPublicas,
    publicasRestantes,
    lotadoPublico:
      (vagas !== null && confirmadas >= vagas) ||
      (vagasPublicas !== null && publicasUsadas >= vagasPublicas),
  }
}

/**
 * As inscrições estão abertas? Reúne TODAS as travas num lugar só — situação
 * do evento, janela de datas e vagas — para a página pública e a validação da
 * action darem sempre a mesma resposta.
 */
export function inscricoesAbertas(
  evento: Evento,
  capacidade: Capacidade,
  agora = new Date()
): { aberta: boolean; motivo?: string } {
  if (evento.situacao === "cancelado") {
    return { aberta: false, motivo: "Este evento foi cancelado." }
  }
  if (evento.situacao === "adiado") {
    return {
      aberta: false,
      motivo: evento.adiado_para
        ? "Este evento foi adiado. As inscrições ficam fechadas até a organização confirmar a nova data."
        : "Este evento foi adiado e ainda não tem nova data.",
    }
  }
  if (evento.situacao === "encerrado") {
    return { aberta: false, motivo: "Este evento foi encerrado. As inscrições estão fechadas." }
  }
  if (evento.situacao !== "publicado") {
    return { aberta: false, motivo: "As inscrições ainda não estão abertas." }
  }
  if (evento.inscricoes_encerradas_em) {
    const recado = evento.inscricoes_encerradas_mensagem?.trim()
    return { aberta: false, motivo: recado ? `As inscrições foram encerradas. ${recado}` : "As inscrições foram encerradas." }
  }
  if (evento.inscricoes_abrem_em && new Date(evento.inscricoes_abrem_em) > agora) {
    return { aberta: false, motivo: "As inscrições ainda não começaram." }
  }
  if (
    evento.inscricoes_fecham_em &&
    new Date(evento.inscricoes_fecham_em) < agora
  ) {
    return { aberta: false, motivo: "O prazo de inscrição terminou." }
  }
  // O público esbarra nas vagas PÚBLICAS: as guardadas para convidados não
  // estão à venda, mesmo quando ainda estão vazias.
  if (capacidade.lotadoPublico) {
    return { aberta: false, motivo: "As vagas se esgotaram." }
  }
  return { aberta: true }
}

/** O prazo configurado em "Inscrições fecham em" já passou. */
export function prazoDeInscricaoTerminou(evento: Evento, agora = new Date()): boolean {
  return !!evento.inscricoes_fecham_em && new Date(evento.inscricoes_fecham_em) < agora
}

/**
 * Fechar à mão (26/11/2026): só evento publicado, ainda não fechado, com o
 * prazo configurado em aberto — passado o prazo, já está fechado sozinho.
 * Reabrir: fechado à mão, publicado e prazo em aberto; o prazo configurado é
 * o limite, e mudá-lo é tarefa do Editar.
 */
export function podeFecharInscricoes(evento: Evento, agora = new Date()): boolean {
  return evento.situacao === "publicado" && !evento.inscricoes_encerradas_em && !prazoDeInscricaoTerminou(evento, agora)
}

export function podeReabrirInscricoes(evento: Evento, agora = new Date()): boolean {
  return evento.situacao === "publicado" && !!evento.inscricoes_encerradas_em && !prazoDeInscricaoTerminou(evento, agora)
}

/** Fecha (true) ou reabre (false) as inscrições do evento à mão. */
export async function marcarInscricoesEncerradas(
  eventoId: string,
  encerrar: boolean,
  usuarioId: string | null,
  mensagem: string | null = null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  const { error } = await admin
    .from("eventos")
    .update(
      encerrar
        ? { inscricoes_encerradas_em: agora, inscricoes_encerradas_por: usuarioId, inscricoes_encerradas_mensagem: mensagem }
        : { inscricoes_encerradas_em: null, inscricoes_encerradas_por: null, inscricoes_encerradas_mensagem: null }
    )
    .eq("emp_proprietaria_id", emp)
    .eq("id", eventoId)
  if (error) return { erro: `Falha ao ${encerrar ? "fechar" : "reabrir"} as inscrições: ${mensagemErro(error)}` }
  // Histórico (26/11/2026): o evento só guarda o último fechamento; a trilha
  // guarda o vaivém. Falha aqui não desfaz o fechamento — só fica registrada.
  const { error: erroHistorico } = await admin.from("eventos_inscricoes_fechamentos").insert({
    emp_proprietaria_id: emp,
    evento_id: eventoId,
    acao: encerrar ? "fechou" : "reabriu",
    mensagem: encerrar ? mensagem : null,
    usuario_id: usuarioId,
    created_at: agora,
  })
  if (erroHistorico) console.error("eventos_inscricoes_fechamentos:", erroHistorico.message)
  return {}
}

export type FechamentoInscricoes = {
  id: string
  acao: "fechou" | "reabriu"
  mensagem: string | null
  usuarioNome: string | null
  em: string
}

/** Fechamentos e reaberturas à mão, do mais recente para o mais antigo. */
export async function listarFechamentosInscricoes(eventoId: string): Promise<FechamentoInscricoes[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("eventos_inscricoes_fechamentos")
    .select("id, acao, mensagem, usuario_id, created_at")
    .eq("emp_proprietaria_id", emp)
    .eq("evento_id", eventoId)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao ler o histórico de fechamentos: ${mensagemErro(error)}`)
  }
  const linhas = data ?? []
  const nomes = await nomesDosUsuarios(linhas.map((l) => l.usuario_id as string | null).filter((id): id is string => !!id))
  return linhas.map((l) => ({
    id: l.id as string,
    acao: l.acao as "fechou" | "reabriu",
    mensagem: (l.mensagem as string | null) ?? null,
    usuarioNome: l.usuario_id ? (nomes.get(l.usuario_id as string) ?? null) : null,
    em: l.created_at as string,
  }))
}

// ── Inscrições ───────────────────────────────────────────────────────────────

export type Inscricao = {
  id: string
  evento_id: string
  titular_id: string | null
  titularNome: string | null
  reservada_por: string | null
  convidado_por: string | null
  nome: string | null
  cpf: string | null
  email: string | null
  telefone: string | null
  email_confirmado_em: string | null
  foto_url: string | null
  foto_expurgada_em: string | null
  situacao: SituacaoInscricao
  origem: string
  motivo: string | null
  rsvp_confirmado: boolean | null
  rsvp_enviado_em: string | null
  rsvp_respondido_em: string | null
  acesso_situacao: string
  anonimizada_em: string | null
  filiacao_id: string | null
  presencas: number
  created_at: string
}

const CAMPOS_INSCRICAO =
  "id, evento_id, titular_id, reservada_por, convidado_por, nome, cpf, email, telefone, email_confirmado_em, foto_url, foto_expurgada_em, situacao, origem, motivo, rsvp_confirmado, rsvp_enviado_em, rsvp_respondido_em, acesso_situacao, anonimizada_em, filiacao_id, created_at"

export async function listarInscricoes(filtro: {
  eventoId: string
  situacao?: SituacaoInscricao | "todas"
  busca?: string
}): Promise<Inscricao[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const busca = (filtro.busca ?? "").trim()
  // Consulta montada de novo a cada lote: o builder é mutável, e reaproveitá-lo
  // empilharia os `order` na URL.
  const montar = () => {
    let q = admin
      .from("eventos_inscricoes")
      .select(CAMPOS_INSCRICAO)
      .eq("emp_proprietaria_id", emp)
      .eq("evento_id", filtro.eventoId)
    if (filtro.situacao && filtro.situacao !== "todas") {
      q = q.eq("situacao", filtro.situacao)
    }
    if (busca) {
      const digitos = busca.replace(/\D/g, "")
      q = q.or(
        [
          `nome.ilike.%${busca}%`,
          `email.ilike.%${busca}%`,
          digitos ? `cpf.like.%${digitos}%` : null,
        ]
          .filter(Boolean)
          .join(",")
      )
    }
    return q
  }
  // PostgREST corta em 1.000 linhas: a lista (e os indicadores feitos sobre
  // ela) precisa de todas as inscrições.
  let linhas: Record<string, unknown>[]
  try {
    linhas = await lerEmLotes((de, ate) =>
      montar()
        .order("created_at", { ascending: false })
        .order("id")
        .range(de, ate)
    )
  } catch (error) {
    if (esquemaAusente(error as { code?: string })) return []
    throw new Error(`Falha ao listar inscrições: ${mensagemErro(error)}`)
  }

  // Presenças e nome do titular numa consulta cada, não uma por linha.
  const ids = linhas.map((i) => i.id as string)
  const presencas = await contarPresencas(ids)
  const titulares = new Map(
    linhas.map((i) => [i.id as string, (i.nome as string | null) ?? null])
  )

  return linhas.map((i) => ({
    id: i.id as string,
    evento_id: i.evento_id as string,
    titular_id: (i.titular_id as string | null) ?? null,
    titularNome: i.titular_id
      ? (titulares.get(i.titular_id as string) ?? null)
      : null,
    reservada_por: (i.reservada_por as string | null) ?? null,
    convidado_por: (i.convidado_por as string | null) ?? null,
    nome: (i.nome as string | null) ?? null,
    cpf: (i.cpf as string | null) ?? null,
    email: (i.email as string | null) ?? null,
    telefone: (i.telefone as string | null) ?? null,
    email_confirmado_em: (i.email_confirmado_em as string | null) ?? null,
    foto_url: (i.foto_url as string | null) ?? null,
    foto_expurgada_em: (i.foto_expurgada_em as string | null) ?? null,
    situacao: (i.situacao as SituacaoInscricao) ?? "pendente",
    origem: (i.origem as string) ?? "publica",
    motivo: (i.motivo as string | null) ?? null,
    rsvp_confirmado: (i.rsvp_confirmado as boolean | null) ?? null,
    rsvp_enviado_em: (i.rsvp_enviado_em as string | null) ?? null,
    rsvp_respondido_em: (i.rsvp_respondido_em as string | null) ?? null,
    acesso_situacao: (i.acesso_situacao as string) ?? "nao_aplica",
    anonimizada_em: (i.anonimizada_em as string | null) ?? null,
    filiacao_id: (i.filiacao_id as string | null) ?? null,
    presencas: presencas.get(i.id as string) ?? 0,
    created_at: i.created_at as string,
  }))
}

async function contarPresencas(
  inscricaoIds: string[]
): Promise<Map<string, number>> {
  const mapa = new Map<string, number>()
  if (inscricaoIds.length === 0) return mapa
  const admin = await createAdminClient()
  // PostgREST corta em 1.000 linhas, e um `.in` com milhares de ids estoura a
  // URL: lotes de 200 ids, cada um lido por inteiro.
  for (let i = 0; i < inscricaoIds.length; i += 200) {
    const lote = inscricaoIds.slice(i, i + 200)
    let data: { inscricao_id: string }[] = []
    try {
      data = await lerEmLotes<{ inscricao_id: string }>((de, ate) =>
        admin
          .from("eventos_presencas")
          .select("inscricao_id")
          .in("inscricao_id", lote)
          .order("id")
          .range(de, ate)
      )
    } catch {
      data = []
    }
    for (const p of data) {
      mapa.set(p.inscricao_id, (mapa.get(p.inscricao_id) ?? 0) + 1)
    }
  }
  return mapa
}

/**
 * Indicadores do evento. `comparecimento` é sobre os CONFIRMADOS, não sobre os
 * inscritos — é o número que diz se o overbooking foi bem calibrado.
 */
export type IndicadoresEvento = {
  capacidade: Capacidade
  totalInscricoes: number
  convidados: number
  rsvpSim: number
  rsvpNao: number
  rsvpSemResposta: number
  /** Quantos já receberam a pergunta — habilita o "cobrar quem não respondeu". */
  rsvpEnviados: number
  presencasPorDia: { dia: DiaEvento; presentes: number }[]
  comparecimentoPercentual: number | null
}

export async function indicadoresDoEvento(
  evento: Evento
): Promise<IndicadoresEvento> {
  const [capacidade, dias, inscricoes] = await Promise.all([
    capacidadeDoEvento(evento),
    listarDias(evento.id),
    listarInscricoes({ eventoId: evento.id, situacao: "todas" }),
  ])

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const presencasPorDia: { dia: DiaEvento; presentes: number }[] = []
  for (const dia of dias) {
    const { count } = await admin
      .from("eventos_presencas")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("dia_id", dia.id)
    presencasPorDia.push({ dia, presentes: count ?? 0 })
  }

  const confirmadas = inscricoes.filter((i) => i.situacao === "confirmada")
  const maiorPresenca = presencasPorDia.reduce(
    (m, p) => Math.max(m, p.presentes),
    0
  )

  return {
    capacidade,
    totalInscricoes: inscricoes.length,
    convidados: inscricoes.filter((i) => i.reservada_por !== null).length,
    rsvpSim: confirmadas.filter((i) => i.rsvp_confirmado === true).length,
    rsvpNao: confirmadas.filter((i) => i.rsvp_confirmado === false).length,
    rsvpSemResposta: confirmadas.filter((i) => i.rsvp_confirmado === null).length,
    rsvpEnviados: confirmadas.filter((i) => i.rsvp_enviado_em !== null).length,
    presencasPorDia,
    comparecimentoPercentual:
      confirmadas.length > 0
        ? Math.round((maiorPresenca / confirmadas.length) * 100)
        : null,
  }
}

/** URL assinada de um arquivo do bucket privado `eventos`. */
export async function urlArquivoEventos(
  caminho: string | null
): Promise<string | null> {
  if (!caminho) return null
  const admin = await createAdminClient()
  const { data } = await admin.storage
    .from("eventos")
    .createSignedUrl(caminho, 3600)
  return data?.signedUrl ?? null
}

/**
 * Em que ponto está a confirmação de presença.
 *
 * O RSVP não abre junto com a inscrição: confirmar presença um minuto depois
 * de se inscrever não acrescenta nada. Quem organiza escolhe a data em que a
 * pergunta faz sentido — perto do evento, depois de as inscrições fecharem.
 */
export type EstadoRsvp =
  | { situacao: "nao_usa" }
  | { situacao: "sem_data" }
  | { situacao: "aguardando"; abreEm: string }
  | { situacao: "aberto"; abreEm: string; enviadoEm: string | null }

export function estadoDoRsvp(evento: Evento, agora = new Date()): EstadoRsvp {
  if (!evento.exige_rsvp) return { situacao: "nao_usa" }
  if (!evento.rsvp_abre_em) return { situacao: "sem_data" }
  const abre = new Date(evento.rsvp_abre_em)
  if (abre > agora) {
    return { situacao: "aguardando", abreEm: evento.rsvp_abre_em }
  }
  return {
    situacao: "aberto",
    abreEm: evento.rsvp_abre_em,
    enviadoEm: evento.rsvp_enviado_lote_em,
  }
}

/** Vários eventos por id, numa consulta só. */
export async function obterEventos(ids: string[]): Promise<Evento[]> {
  if (ids.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("eventos")
    .select(CAMPOS_EVENTO)
    .eq("emp_proprietaria_id", emp)
    .in("id", ids)
    .order("inicio", { ascending: true, nullsFirst: false })
  if (error) return []
  const linhas = data ?? []
  const nomes = await nomesDosUsuarios(
    linhas.map((e) => e.criado_por).filter((v): v is string => !!v)
  )
  return linhas.map((e) =>
    mapEvento(e, e.criado_por ? (nomes.get(e.criado_por as string) ?? null) : null)
  )
}

/**
 * Capacidade de VÁRIOS eventos numa consulta só.
 *
 * `capacidadeDoEvento` faz uma ida ao banco por evento; numa lista isso vira
 * um N+1 que aparece na primeira tela com dez eventos. Aqui as inscrições de
 * todos vêm juntas e a conta é feita em memória.
 */
export async function capacidadesDosEventos(
  eventos: Evento[]
): Promise<Map<string, Capacidade>> {
  const mapa = new Map<string, Capacidade>()
  if (eventos.length === 0) return mapa

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // PostgREST corta em 1.000 linhas: somadas, as inscrições da página passam
  // disso fácil — lidas em lotes, ou as confirmadas saem subestimadas.
  let data: Record<string, unknown>[] = []
  try {
    data = await lerEmLotes((de, ate) =>
      admin
        .from("eventos_inscricoes")
        .select("evento_id, situacao, reservada_por")
        .eq("emp_proprietaria_id", emp)
        .in(
          "evento_id",
          eventos.map((e) => e.id)
        )
        .order("id")
        .range(de, ate)
    )
  } catch {
    data = []
  }

  const porEvento = new Map<
    string,
    { situacao: string; reservada_por: string | null }[]
  >()
  for (const i of data) {
    const id = i.evento_id as string
    const lista = porEvento.get(id) ?? []
    lista.push({
      situacao: i.situacao as string,
      reservada_por: (i.reservada_por as string | null) ?? null,
    })
    porEvento.set(id, lista)
  }

  for (const evento of eventos) {
    mapa.set(evento.id, calcularCapacidade(evento, porEvento.get(evento.id) ?? []))
  }
  return mapa
}

/** Quantas inscrições já receberam o lembrete da véspera para a data atual do evento. */
export async function lembradosNaVespera(evento: Pick<Evento, "id" | "inicio">): Promise<number> {
  if (!evento.inicio) return 0
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { count, error } = await admin
    .from("eventos_inscricoes")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("evento_id", evento.id)
    .eq("lembrete_vespera_para", evento.inicio)
  if (error) return 0
  return count ?? 0
}

/** O evento ainda não começou (o lembrete da véspera ainda pode sair). */
export function eventoAindaVaiComecar(evento: Pick<Evento, "inicio">, agora = new Date()): boolean {
  return !!evento.inicio && new Date(evento.inicio).getTime() > agora.getTime()
}
