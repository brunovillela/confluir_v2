import "server-only"

/**
 * Congressos — eleições com urnas e paridade (Fase 8B).
 *
 * Direção, conselho fiscal, delegação por segmento entre pares e outras: cada
 * eleição é uma linha de `congresso_eleicoes`; as candidaturas reaproveitam
 * `congresso_chapas` com `eleicao_id` (a individual é uma chapa de uma pessoa),
 * para que voto, fiscal e eleito tenham uma forma só. A eleição da delegação
 * da Fase 6 (eleicao_id nulo) continua em congressos-encerramento.
 *
 * Urna: o mesário registra quem votou (uma vez por eleição, em qualquer urna);
 * na apuração, lança cédulas, brancos, nulos e votos por chapa, e a conferência
 * aponta diferença entre cédulas, votantes e votos. O resultado soma as urnas.
 */

import { normalizarDireitos } from "@/lib/congressos/regras"
import { conferirChapa, janelaDeChapas } from "@/lib/congressos/encerramento"
import {
  apurar,
  conferirParidadeDaChapa,
  conferirUrna,
  eleitosComParidade,
  podeVotarNaUrna,
  somarUrnas,
  type Apuracao,
  type Candidatura,
  type ObjetoEleicao,
} from "@/lib/congressos/eleicoes"
import { lerEmLotes } from "@/lib/db/comum"
import { listarUnidades, type Congresso } from "@/lib/db/congressos"
import { buscarNaMesa, dadosDoDia, type DadosDoDia } from "@/lib/db/congressos-dia"
import { suspensosDoVoto } from "@/lib/db/congressos-poderes"
import type { ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Contexto = ContextoRelatoria
const agoraIso = () => new Date().toISOString()

export type Eleicao = {
  id: string
  nome: string
  objeto: ObjetoEleicao
  candidatura: Candidatura
  porSegmento: boolean
  vagasSegmento: Record<string, number>
  vagas: number
  suplentes: number
  apuracao: Apuracao
  barreira: number
  paridade: number
  chapaCompleta: boolean
  quemCompoe: "delegados_credenciados" | "credenciados" | "participantes"
  chapaUnica: "votacao" | "aclamacao"
  formaVoto: "urna" | "cracha"
  inscricaoInicio: string | null
  inscricaoFim: string | null
  posse: "imediata" | "data"
  posseEm: string | null
  apuradaEm: string | null
  aclamadaEm: string | null
  aclamacaoObs: string | null
  brancos: number | null
  nulos: number | null
  ordem: number
}

const CAMPOS =
  "id, nome, objeto, candidatura, por_segmento, vagas_segmento, vagas, suplentes, apuracao, barreira, paridade, chapa_completa, quem_compoe, chapa_unica, forma_voto, inscricao_inicio, inscricao_fim, posse, posse_em, apurada_em, aclamada_em, aclamacao_obs, brancos, nulos, ordem"

function paraEleicao(r: Record<string, unknown>): Eleicao {
  const vs = (r.vagas_segmento && typeof r.vagas_segmento === "object" ? r.vagas_segmento : {}) as Record<string, unknown>
  return {
    id: r.id as string,
    nome: r.nome as string,
    objeto: r.objeto as ObjetoEleicao,
    candidatura: r.candidatura as Candidatura,
    porSegmento: r.por_segmento === true,
    vagasSegmento: Object.fromEntries(Object.entries(vs).map(([k, v]) => [k, Math.max(0, Math.floor(Number(v) || 0))])),
    vagas: Number(r.vagas),
    suplentes: Number(r.suplentes),
    apuracao: r.apuracao as Apuracao,
    barreira: Number(r.barreira ?? 0),
    paridade: Number(r.paridade ?? 0),
    chapaCompleta: r.chapa_completa !== false,
    quemCompoe: r.quem_compoe as Eleicao["quemCompoe"],
    chapaUnica: r.chapa_unica as Eleicao["chapaUnica"],
    formaVoto: r.forma_voto as Eleicao["formaVoto"],
    inscricaoInicio: (r.inscricao_inicio as string | null) ?? null,
    inscricaoFim: (r.inscricao_fim as string | null) ?? null,
    posse: r.posse as Eleicao["posse"],
    posseEm: (r.posse_em as string | null) ?? null,
    apuradaEm: (r.apurada_em as string | null) ?? null,
    aclamadaEm: (r.aclamada_em as string | null) ?? null,
    aclamacaoObs: (r.aclamacao_obs as string | null) ?? null,
    brancos: (r.brancos as number | null) ?? null,
    nulos: (r.nulos as number | null) ?? null,
    ordem: Number(r.ordem ?? 0),
  }
}

export async function listarEleicoes(c: Congresso): Promise<(Eleicao & { candidaturas: number })[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data }, { data: chs }] = await Promise.all([
    admin.from("congresso_eleicoes").select(CAMPOS).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("ordem").order("created_at"),
    admin.from("congresso_chapas").select("eleicao_id").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).not("eleicao_id", "is", null).in("situacao", ["inscrita", "homologada"]),
  ])
  const conta = new Map<string, number>()
  for (const x of chs ?? []) conta.set(x.eleicao_id as string, (conta.get(x.eleicao_id as string) ?? 0) + 1)
  return (data ?? []).map((r) => ({ ...paraEleicao(r), candidaturas: conta.get(r.id as string) ?? 0 }))
}

async function obterEleicao(tenantId: string, congressoId: string, id: string): Promise<Eleicao | null> {
  const admin = await createAdminClient()
  const { data } = await admin.from("congresso_eleicoes").select(CAMPOS).eq("emp_proprietaria_id", tenantId).eq("congresso_id", congressoId).eq("id", id).maybeSingle()
  return data ? paraEleicao(data) : null
}

export type DadosNovaEleicao = {
  nome: string
  objeto: ObjetoEleicao
  candidatura: Candidatura
  porSegmento: boolean
  vagasSegmento: Record<string, number>
  vagas: number
  suplentes: number
  apuracao: Apuracao
  barreira: number
  paridade: number
  chapaCompleta: boolean
  quemCompoe: Eleicao["quemCompoe"]
  chapaUnica: Eleicao["chapaUnica"]
  formaVoto: Eleicao["formaVoto"]
  inscricaoInicio: string | null
  inscricaoFim: string | null
  posse: Eleicao["posse"]
  posseEm: string | null
}

const inteiro = (v: unknown, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number(v) || 0)))

/** Cria ou altera a eleição. Depois de apurada, as regras ficam travadas. */
export async function salvarEleicao(ctx: Contexto, id: string | null, d: DadosNovaEleicao): Promise<{ erro?: string; id?: string }> {
  const nome = d.nome.trim()
  if (nome.length < 2) return { erro: "Dê um nome à eleição (ex.: Direção executiva)." }
  const porSegmento = d.porSegmento === true
  const vagasSegmento: Record<string, number> = Object.fromEntries(
    Object.entries(d.vagasSegmento ?? {})
      .map(([k, v]) => [k, inteiro(v, 0, 500)] as const)
      .filter(([, v]) => v > 0)
  )
  const totalSeg = Object.values(vagasSegmento).reduce((s, v) => s + v, 0)
  if (porSegmento && !totalSeg) return { erro: "Diga quantas vagas tem cada segmento." }
  if (d.inscricaoInicio && d.inscricaoFim && d.inscricaoFim < d.inscricaoInicio) return { erro: "A inscrição fecha antes de abrir." }
  if (d.posse === "data" && !d.posseEm) return { erro: "Informe a data da posse." }
  const linha = {
    nome,
    objeto: d.objeto,
    candidatura: porSegmento ? "individual" : d.candidatura,
    por_segmento: porSegmento,
    vagas_segmento: porSegmento ? vagasSegmento : {},
    vagas: porSegmento ? Math.max(1, totalSeg) : inteiro(d.vagas, 1, 500),
    suplentes: inteiro(d.suplentes, 0, 500),
    apuracao: porSegmento || d.candidatura === "individual" ? "majoritaria" : d.apuracao,
    barreira: Math.min(100, Math.max(0, Number(d.barreira) || 0)),
    paridade: Math.min(50, Math.max(0, Number(d.paridade) || 0)),
    chapa_completa: d.chapaCompleta,
    quem_compoe: d.quemCompoe,
    chapa_unica: d.chapaUnica,
    forma_voto: d.formaVoto,
    inscricao_inicio: d.inscricaoInicio || null,
    inscricao_fim: d.inscricaoFim || null,
    posse: d.posse,
    posse_em: d.posse === "data" ? d.posseEm : null,
    updated_at: agoraIso(),
  }
  const admin = await createAdminClient()
  if (id) {
    const atual = await obterEleicao(ctx.tenantId, ctx.c.id, id)
    if (!atual) return { erro: "Eleição não encontrada." }
    if (atual.apuradaEm) return { erro: "A eleição já foi apurada: desfaça a apuração para mudar as regras." }
    const { error } = await admin.from("congresso_eleicoes").update(linha).eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).eq("id", id)
    return error ? { erro: mensagemErro(error) } : { id }
  }
  const { count } = await admin.from("congresso_eleicoes").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id)
  const { data, error } = await admin
    .from("congresso_eleicoes")
    .insert({ ...linha, emp_proprietaria_id: ctx.tenantId, congresso_id: ctx.c.id, ordem: (count ?? 0) + 1, criada_por: ctx.autor.nome })
    .select("id")
    .single()
  return error ? { erro: mensagemErro(error) } : { id: data.id as string }
}

export async function excluirEleicao(ctx: Contexto, id: string): Promise<{ erro?: string }> {
  const e = await obterEleicao(ctx.tenantId, ctx.c.id, id)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apuradaEm) return { erro: "A eleição já foi apurada: desfaça a apuração antes de excluir." }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_eleicoes").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).eq("id", id)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Dados da eleição ────────────────────────────────────────────────────────

export type MembroB = {
  id: string
  participanteId: string
  nome: string
  genero: string | null
  unidadeId: string | null
  base: string | null
  condicao: "titular" | "suplente"
  ordem: number
  cargo: string | null
  eleito: boolean | null
}
export type CandidaturaB = {
  id: string
  numero: number
  nome: string
  situacao: "inscrita" | "homologada" | "impugnada" | "retirada"
  motivo: string | null
  votos: number | null
  vagasTitulares: number | null
  vagasSuplentes: number | null
  inscritaEm: string
  inscritaPor: string | null
  membros: MembroB[]
}
export type UrnaB = {
  id: string
  nome: string
  local: string | null
  unidadeId: string | null
  segmento: string | null
  coordenadorNome: string | null
  situacao: "preparada" | "aberta" | "encerrada" | "apurada"
  abertaEm: string | null
  encerradaEm: string | null
  apuradaEm: string | null
  cedulas: number | null
  brancos: number | null
  nulos: number | null
  ocorrencias: string | null
  votantes: number
  votos: Record<string, number>
  problemas: string[]
}
export type FiscalB = { id: string; chapaId: string; urnaId: string | null; nome: string }

export type DadosEleicaoB = {
  eleicao: Eleicao
  candidaturas: CandidaturaB[]
  urnas: UrnaB[]
  fiscais: FiscalB[]
  segmentos: { id: string; nome: string }[]
  candidatos: { id: string; nome: string; base: string | null; unidadeId: string | null; genero: string | null; podeCompor: boolean; chapa: number | null }[]
  janela: { aberta: boolean; motivo?: string }
  apurada: boolean
  /** Votos por candidatura somados das urnas apuradas (prévia antes de apurar a eleição). */
  parcial: Map<string, number>
  votantes: number
  aptos: number
}

function regraCompor(regra: string, d: DadosDoDia) {
  return (p: DadosDoDia["participantes"][number]) => {
    const valida = p.situacao === "confirmado" || p.situacao === "inscrito"
    if (!valida) return false
    if (regra === "participantes") return true
    if (!p.credenciadoEm) return false
    if (regra === "credenciados") return true
    const papel = p.papelId ? d.papelPorId.get(p.papelId) : undefined
    const dir = papel ? normalizarDireitos(papel.categoria, papel.direitos) : null
    return !!dir?.candidatar
  }
}

/** Direito de voto em eleição agora: papel, exercício (trocas) e credenciamento. */
function direitoDeVoto(d: DadosDoDia, p: DadosDoDia["participantes"][number]) {
  const papel = p.papelId ? d.papelPorId.get(p.papelId) : undefined
  const dir = papel ? normalizarDireitos(papel.categoria, papel.direitos) : null
  const valida = p.situacao === "confirmado" || p.situacao === "inscrito"
  const substituido = d.trocas.some((t) => t.titularId === p.id)
  const assumiu = d.trocas.some((t) => t.suplenteId === p.id)
  return {
    votaEleicao: valida && !!dir?.votar_eleicao && !dir?.voto_so_substituindo,
    votoSoSubstituindo: valida && !!dir?.voto_so_substituindo && !!dir?.votar_eleicao,
    emExercicio: valida && (dir?.voto_so_substituindo ? assumiu : !substituido),
    credenciado: !!p.credenciadoEm,
  }
}

export async function dadosDaEleicaoB(c: Congresso, eleicaoId: string): Promise<DadosEleicaoB | null> {
  const emp = await tenantAtual()
  const eleicao = await obterEleicao(emp, c.id, eleicaoId)
  if (!eleicao) return null
  const admin = await createAdminClient()
  const [d, unidades, { data: chs }, { data: urs }, { data: fis }, suspensos] = await Promise.all([
    dadosDoDia(c.id),
    listarUnidades(c.id),
    admin
      .from("congresso_chapas")
      .select("id, numero, nome, situacao, motivo, votos, vagas_titulares, vagas_suplentes, inscrita_em, inscrita_por")
      .eq("emp_proprietaria_id", emp)
      .eq("congresso_id", c.id)
      .eq("eleicao_id", eleicaoId)
      .order("numero"),
    admin
      .from("congresso_urnas")
      .select("id, nome, local, unidade_id, coordenador_nome, situacao, aberta_em, encerrada_em, apurada_em, cedulas, brancos, nulos, ocorrencias")
      .eq("emp_proprietaria_id", emp)
      .eq("eleicao_id", eleicaoId)
      .order("created_at"),
    admin.from("congresso_fiscais").select("id, chapa_id, urna_id, nome").eq("emp_proprietaria_id", emp).eq("eleicao_id", eleicaoId).order("created_at"),
    // Mesma regra da mesa da urna (buscarNaUrna/registrarVotante): voto suspenso por impugnação não conta como apto.
    suspensosDoVoto(c, emp),
  ])
  const ids = (chs ?? []).map((x) => x.id as string)
  const urnaIds = (urs ?? []).map((u) => u.id as string)
  const [ms, votos, votantes] = await Promise.all([
    ids.length
      ? lerEmLotes<Record<string, unknown>>((de, ate) =>
          admin.from("congresso_chapa_membros").select("id, chapa_id, participante_id, unidade_id, condicao, ordem, cargo, eleito").eq("emp_proprietaria_id", emp).in("chapa_id", ids).order("id").range(de, ate)
        )
      : Promise.resolve([]),
    urnaIds.length
      ? lerEmLotes<Record<string, unknown>>((de, ate) => admin.from("congresso_urna_votos").select("urna_id, chapa_id, votos").eq("emp_proprietaria_id", emp).in("urna_id", urnaIds).order("id").range(de, ate))
      : Promise.resolve([]),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin.from("congresso_eleicao_votantes").select("participante_id, urna_id").eq("emp_proprietaria_id", emp).eq("eleicao_id", eleicaoId).order("id").range(de, ate)
    ),
  ])
  const pessoa = new Map(d.participantes.map((p) => [p.id, p]))
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]))
  const candidaturas: CandidaturaB[] = (chs ?? []).map((ch) => ({
    id: ch.id as string,
    numero: ch.numero as number,
    nome: ch.nome as string,
    situacao: ch.situacao as CandidaturaB["situacao"],
    motivo: (ch.motivo as string | null) ?? null,
    votos: (ch.votos as number | null) ?? null,
    vagasTitulares: (ch.vagas_titulares as number | null) ?? null,
    vagasSuplentes: (ch.vagas_suplentes as number | null) ?? null,
    inscritaEm: ch.inscrita_em as string,
    inscritaPor: (ch.inscrita_por as string | null) ?? null,
    membros: ms
      .filter((m) => m.chapa_id === ch.id)
      .map((m) => {
        const p = pessoa.get(m.participante_id as string)
        const u = (m.unidade_id as string | null) ?? null
        return {
          id: m.id as string,
          participanteId: m.participante_id as string,
          nome: p ? (p.nomeSocial ?? p.nome) : "—",
          genero: p?.genero ?? null,
          unidadeId: u,
          base: u ? (nomeUnidade.get(u) ?? null) : null,
          condicao: m.condicao as "titular" | "suplente",
          ordem: m.ordem as number,
          cargo: (m.cargo as string | null) ?? null,
          eleito: (m.eleito as boolean | null) ?? null,
        }
      })
      .sort((a, b) => (a.condicao === b.condicao ? a.ordem - b.ordem : a.condicao === "titular" ? -1 : 1)),
  }))
  const votantesPorUrna = new Map<string, number>()
  for (const v of votantes) if (v.urna_id) votantesPorUrna.set(v.urna_id as string, (votantesPorUrna.get(v.urna_id as string) ?? 0) + 1)
  const urnas: UrnaB[] = (urs ?? []).map((u) => {
    const vs = Object.fromEntries(votos.filter((v) => v.urna_id === u.id).map((v) => [v.chapa_id as string, Number(v.votos)]))
    const cedulas = (u.cedulas as number | null) ?? null
    const brancos = (u.brancos as number | null) ?? null
    const nulos = (u.nulos as number | null) ?? null
    const n = votantesPorUrna.get(u.id as string) ?? 0
    return {
      id: u.id as string,
      nome: u.nome as string,
      local: (u.local as string | null) ?? null,
      unidadeId: (u.unidade_id as string | null) ?? null,
      segmento: u.unidade_id ? (nomeUnidade.get(u.unidade_id as string) ?? null) : null,
      coordenadorNome: (u.coordenador_nome as string | null) ?? null,
      situacao: u.situacao as UrnaB["situacao"],
      abertaEm: (u.aberta_em as string | null) ?? null,
      encerradaEm: (u.encerrada_em as string | null) ?? null,
      apuradaEm: (u.apurada_em as string | null) ?? null,
      cedulas,
      brancos,
      nulos,
      ocorrencias: (u.ocorrencias as string | null) ?? null,
      votantes: n,
      votos: vs,
      problemas:
        u.situacao === "apurada" && cedulas !== null
          ? conferirUrna({ cedulas, votantes: n, votosNasChapas: Object.values(vs).reduce((s, x) => s + x, 0), brancos: brancos ?? 0, nulos: nulos ?? 0 })
          : [],
    }
  })
  const ativa = candidaturas.filter((ch) => ch.situacao !== "retirada" && ch.situacao !== "impugnada")
  const naChapa = new Map(ativa.flatMap((ch) => ch.membros.map((m) => [m.participanteId, ch.numero] as const)))
  const pode = regraCompor(eleicao.quemCompoe, d)
  const segmentos = unidades.filter((u) => u.tipo === "segmento").map((u) => ({ id: u.id, nome: u.nome }))
  const aptos = d.participantes.filter((p) => {
    const r = direitoDeVoto(d, p)
    return (r.votaEleicao || r.votoSoSubstituindo) && r.emExercicio && r.credenciado && !suspensos.has(p.id)
  }).length
  return {
    eleicao,
    candidaturas,
    urnas,
    fiscais: (fis ?? []).map((f) => ({ id: f.id as string, chapaId: f.chapa_id as string, urnaId: (f.urna_id as string | null) ?? null, nome: f.nome as string })),
    segmentos,
    candidatos: d.participantes
      .filter((p) => p.situacao === "confirmado" || p.situacao === "inscrito")
      .map((p) => ({
        id: p.id,
        nome: p.nomeSocial ?? p.nome,
        base: p.unidadeId ? (nomeUnidade.get(p.unidadeId) ?? null) : null,
        unidadeId: p.unidadeId,
        genero: p.genero,
        podeCompor: pode(p),
        chapa: naChapa.get(p.id) ?? null,
      }))
      .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    janela: janelaDeChapas(eleicao.inscricaoInicio, eleicao.inscricaoFim),
    apurada: !!eleicao.apuradaEm,
    parcial: somarUrnas(
      votos.map((v) => ({ urnaId: v.urna_id as string, chapaId: v.chapa_id as string, votos: Number(v.votos) })),
      new Set(urnas.filter((u) => u.situacao === "apurada").map((u) => u.id))
    ),
    votantes: votantes.length,
    aptos,
  }
}

// ── Candidaturas ────────────────────────────────────────────────────────────

/**
 * Inscreve a chapa (ou a candidatura individual) com a hora. Confere a janela,
 * o tamanho, quem pode compor, a paridade (a chapa pode levar todas as vagas)
 * e, por segmento, se a pessoa é de um segmento com vagas.
 */
export async function inscreverCandidatura(
  ctx: Contexto,
  eleicaoId: string,
  d: { nome: string; membros: { participanteId: string; condicao: "titular" | "suplente"; cargo: string | null }[] }
): Promise<{ erro?: string; numero?: number; problemas?: string[] }> {
  const e = await dadosDaEleicaoB(ctx.c, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (!e.janela.aberta) return { erro: e.janela.motivo }
  if (e.apurada) return { erro: "A eleição já foi apurada." }
  const individual = e.eleicao.candidatura === "individual"
  const membros = individual ? d.membros.slice(0, 1).map((m) => ({ ...m, condicao: "titular" as const })) : d.membros
  if (!membros.length) return { erro: individual ? "Escolha a pessoa candidata." : "Inclua as pessoas da chapa." }
  const cand = new Map(e.candidatos.map((x) => [x.id, x]))
  const nome = individual ? (cand.get(membros[0].participanteId)?.nome ?? "") : d.nome.trim()
  if (nome.length < 2) return { erro: "Dê um nome à chapa." }
  const problemas: string[] = []
  if (individual) {
    const x = cand.get(membros[0].participanteId)
    if (!x?.podeCompor) problemas.push(`${x?.nome ?? "A pessoa"} não pode se candidatar pela regra desta eleição.`)
    if (x?.chapa) problemas.push(`${x.nome} já é a candidatura ${x.chapa}.`)
    if (e.eleicao.porSegmento && !(x?.unidadeId && e.eleicao.vagasSegmento[x.unidadeId]))
      problemas.push(`${x?.nome ?? "A pessoa"} não é de um segmento com vagas nesta eleição.`)
  } else {
    // Tamanho e repetição vêm de `conferirChapa` (Fase 6, que segue com a sua
    // redação para a delegação). Quem pode compor e quem já concorre levam a
    // redação desta eleição, a mesma da busca de candidatos.
    const conf = conferirChapa({
      membros: membros.map((m) => ({ participanteId: m.participanteId, nome: cand.get(m.participanteId)?.nome ?? "Participante", condicao: m.condicao, podeCompor: true, outraChapa: null })),
      vagas: e.eleicao.vagas,
      suplentes: e.eleicao.suplentes,
      completa: e.eleicao.chapaCompleta,
    })
    problemas.push(...conf.problemas)
    for (const m of new Map(membros.map((m) => [m.participanteId, m])).values()) {
      const x = cand.get(m.participanteId)
      if (!x?.podeCompor) problemas.push(`${x?.nome ?? "Participante"} não pode se candidatar pela regra desta eleição.`)
      if (x?.chapa) problemas.push(`${x.nome} já está na chapa ${x.chapa}.`)
    }
    const par = conferirParidadeDaChapa(
      membros.filter((m) => m.condicao === "titular").map((m) => cand.get(m.participanteId)?.genero ?? null),
      e.eleicao.vagas,
      e.eleicao.paridade
    )
    if (par) problemas.push(par)
  }
  if (problemas.length) return { erro: individual ? "A candidatura não pode ser inscrita assim." : "A chapa não pode ser inscrita assim.", problemas }

  const admin = await createAdminClient()
  for (let t = 0; t < 4; t++) {
    const numero = Math.max(0, ...e.candidaturas.map((ch) => ch.numero)) + 1 + t
    const { data: ch, error } = await admin
      .from("congresso_chapas")
      .insert({ emp_proprietaria_id: ctx.tenantId, congresso_id: ctx.c.id, eleicao_id: eleicaoId, numero, nome, inscrita_por: ctx.autor.nome })
      .select("id, numero")
      .single()
    if (error?.code === "23505") continue
    if (error) return { erro: mensagemErro(error) }
    const ordem = { titular: 0, suplente: 0 }
    const { error: e2 } = await admin.from("congresso_chapa_membros").insert(
      membros.map((m) => ({
        emp_proprietaria_id: ctx.tenantId,
        congresso_id: ctx.c.id,
        chapa_id: ch.id,
        participante_id: m.participanteId,
        unidade_id: cand.get(m.participanteId)?.unidadeId ?? null,
        condicao: m.condicao,
        ordem: ++ordem[m.condicao],
        cargo: m.cargo?.trim() || null,
      }))
    )
    if (e2) {
      await admin.from("congresso_chapas").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("id", ch.id)
      return { erro: mensagemErro(e2) }
    }
    return { numero: ch.numero as number }
  }
  return { erro: "Não foi possível numerar a candidatura agora. Tente de novo." }
}

export async function situacaoDaCandidatura(ctx: Contexto, eleicaoId: string, chapaId: string, situacao: CandidaturaB["situacao"], motivo: string | null): Promise<{ erro?: string }> {
  if ((situacao === "impugnada" || situacao === "retirada") && !motivo?.trim()) return { erro: "Informe o motivo." }
  const e = await obterEleicao(ctx.tenantId, ctx.c.id, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apuradaEm) return { erro: "A eleição já foi apurada: desfaça a apuração antes." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_chapas")
    .update({ situacao, motivo: motivo?.trim() || null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("eleicao_id", eleicaoId)
    .eq("id", chapaId)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Fiscais ─────────────────────────────────────────────────────────────────

export async function adicionarFiscal(ctx: Contexto, eleicaoId: string, d: { chapaId: string; urnaId: string | null; participanteId: string | null; nome: string }): Promise<{ erro?: string }> {
  const e = await dadosDaEleicaoB(ctx.c, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (!e.candidaturas.some((ch) => ch.id === d.chapaId)) return { erro: "Chapa não encontrada." }
  if (d.urnaId && !e.urnas.some((u) => u.id === d.urnaId)) return { erro: "Urna não encontrada." }
  const p = d.participanteId ? e.candidatos.find((x) => x.id === d.participanteId) : null
  const nome = (p?.nome ?? d.nome).trim()
  if (nome.length < 3) return { erro: "Informe o nome do fiscal." }
  if (e.fiscais.some((f) => f.chapaId === d.chapaId && (f.urnaId ?? "") === (d.urnaId ?? "") && f.nome.toLowerCase() === nome.toLowerCase())) return { erro: "Este fiscal já está registrado." }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_fiscais").insert({
    emp_proprietaria_id: ctx.tenantId,
    congresso_id: ctx.c.id,
    eleicao_id: eleicaoId,
    chapa_id: d.chapaId,
    urna_id: d.urnaId,
    participante_id: p?.id ?? null,
    nome,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

export async function removerFiscal(ctx: Contexto, eleicaoId: string, fiscalId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_fiscais").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("eleicao_id", eleicaoId).eq("id", fiscalId)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Urnas ───────────────────────────────────────────────────────────────────

export async function criarUrna(ctx: Contexto, eleicaoId: string, d: { nome: string; local: string | null; unidadeId: string | null; coordenadorNome: string | null }): Promise<{ erro?: string }> {
  const e = await obterEleicao(ctx.tenantId, ctx.c.id, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apuradaEm) return { erro: "A eleição já foi apurada." }
  const nome = d.nome.trim()
  if (nome.length < 1) return { erro: "Dê um nome à urna (ex.: Urna 1)." }
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_urnas").insert({
    emp_proprietaria_id: ctx.tenantId,
    congresso_id: ctx.c.id,
    eleicao_id: eleicaoId,
    nome,
    local: d.local?.trim() || null,
    unidade_id: e.porSegmento ? d.unidadeId : null,
    coordenador_nome: d.coordenadorNome?.trim() || null,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

export async function excluirUrna(ctx: Contexto, eleicaoId: string, urnaId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { count } = await admin.from("congresso_eleicao_votantes").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", ctx.tenantId).eq("urna_id", urnaId)
  if (count) return { erro: "Já há votos registrados nesta urna: ela não pode ser excluída." }
  const { error } = await admin.from("congresso_urnas").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("eleicao_id", eleicaoId).eq("id", urnaId)
  return error ? { erro: mensagemErro(error) } : {}
}

/** Abre, encerra ou reabre a urna (apurada só volta desfazendo a apuração dela). */
export async function situacaoDaUrna(ctx: Contexto, eleicaoId: string, urnaId: string, situacao: "aberta" | "encerrada"): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: u } = await admin.from("congresso_urnas").select("situacao, aberta_em").eq("emp_proprietaria_id", ctx.tenantId).eq("eleicao_id", eleicaoId).eq("id", urnaId).maybeSingle()
  if (!u) return { erro: "Urna não encontrada." }
  if (u.situacao === "apurada") return { erro: "A urna já foi apurada." }
  const agora = agoraIso()
  const { error } = await admin
    .from("congresso_urnas")
    .update(situacao === "aberta" ? { situacao, aberta_em: u.aberta_em ?? agora, encerrada_em: null, updated_at: agora } : { situacao, encerrada_em: agora, updated_at: agora })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", urnaId)
  return error ? { erro: mensagemErro(error) } : {}
}

/** Lança a apuração da urna e devolve as diferenças da conferência (que vão para a ata). */
export async function apurarUrna(
  ctx: Contexto,
  eleicaoId: string,
  urnaId: string,
  d: { cedulas: number; brancos: number; nulos: number; votos: Record<string, number>; ocorrencias: string | null }
): Promise<{ erro?: string; problemas?: string[] }> {
  const e = await dadosDaEleicaoB(ctx.c, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apurada) return { erro: "A eleição já foi apurada: desfaça a apuração antes." }
  const urna = e.urnas.find((u) => u.id === urnaId)
  if (!urna) return { erro: "Urna não encontrada." }
  if (urna.situacao === "aberta") return { erro: "Encerre a urna antes de apurar." }
  const concorrem = e.candidaturas.filter((ch) => ch.situacao === "inscrita" || ch.situacao === "homologada")
  const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0))
  const votos = concorrem.map((ch) => ({ chapaId: ch.id, votos: n(d.votos[ch.id]) }))
  const admin = await createAdminClient()
  await admin.from("congresso_urna_votos").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("urna_id", urnaId)
  const { error } = await admin.from("congresso_urna_votos").insert(
    votos.map((v) => ({ emp_proprietaria_id: ctx.tenantId, congresso_id: ctx.c.id, urna_id: urnaId, chapa_id: v.chapaId, votos: v.votos }))
  )
  if (error) return { erro: mensagemErro(error) }
  const problemas = conferirUrna({
    cedulas: n(d.cedulas),
    votantes: e.eleicao.formaVoto === "urna" ? urna.votantes : null,
    votosNasChapas: votos.reduce((s, v) => s + v.votos, 0),
    brancos: n(d.brancos),
    nulos: n(d.nulos),
  })
  const agora = agoraIso()
  const { error: e2 } = await admin
    .from("congresso_urnas")
    .update({ situacao: "apurada", apurada_em: agora, encerrada_em: urna.encerradaEm ?? agora, cedulas: n(d.cedulas), brancos: n(d.brancos), nulos: n(d.nulos), ocorrencias: d.ocorrencias?.trim() || null, updated_at: agora })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", urnaId)
  return e2 ? { erro: mensagemErro(e2) } : { problemas }
}

export async function desfazerApuracaoDaUrna(ctx: Contexto, eleicaoId: string, urnaId: string): Promise<{ erro?: string }> {
  const e = await obterEleicao(ctx.tenantId, ctx.c.id, eleicaoId)
  if (e?.apuradaEm) return { erro: "A eleição já foi apurada: desfaça a apuração da eleição antes." }
  const admin = await createAdminClient()
  await admin.from("congresso_urna_votos").delete().eq("emp_proprietaria_id", ctx.tenantId).eq("urna_id", urnaId)
  const { error } = await admin
    .from("congresso_urnas")
    .update({ situacao: "encerrada", apurada_em: null, cedulas: null, brancos: null, nulos: null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("eleicao_id", eleicaoId)
    .eq("id", urnaId)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Mesa da urna: quem votou ────────────────────────────────────────────────

export type PessoaNaUrna = { id: string; nome: string; base: string | null; papel: string | null; pode: boolean; motivo?: string; votouEm: string | null }

/** Busca para o mesário (nome, CPF ou QR do crachá) com o direito de votar nesta urna. */
export async function buscarNaUrna(c: Congresso, eleicaoId: string, urnaId: string, termo: string): Promise<{ pessoas: PessoaNaUrna[]; aviso?: string }> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ pessoas, aviso }, d, { data: urna }, suspensos] = await Promise.all([
    buscarNaMesa(c, termo),
    dadosDoDia(c.id),
    admin.from("congresso_urnas").select("situacao, unidade_id").eq("emp_proprietaria_id", emp).eq("eleicao_id", eleicaoId).eq("id", urnaId).maybeSingle(),
    suspensosDoVoto(c, emp),
  ])
  if (!urna) return { pessoas: [], aviso: "Urna não encontrada." }
  const ids = pessoas.map((p) => p.id)
  const { data: votaram } = ids.length
    ? await admin.from("congresso_eleicao_votantes").select("participante_id, created_at").eq("emp_proprietaria_id", emp).eq("eleicao_id", eleicaoId).in("participante_id", ids)
    : { data: [] }
  const quando = new Map((votaram ?? []).map((v) => [v.participante_id as string, v.created_at as string]))
  const porId = new Map(d.participantes.map((p) => [p.id, p]))
  return {
    aviso,
    pessoas: pessoas.map((pm) => {
      const p = porId.get(pm.id)
      if (!p) return { id: pm.id, nome: pm.nome, base: pm.base, papel: pm.papel, pode: false, motivo: "Participante não encontrado.", votouEm: null }
      const r = direitoDeVoto(d, p)
      const resp = podeVotarNaUrna({
        ...r,
        jaVotou: quando.has(p.id),
        segmentoUrna: (urna.unidade_id as string | null) ?? null,
        segmentoPessoa: p.unidadeId,
        urnaAberta: urna.situacao === "aberta",
        suspenso: suspensos.get(p.id) ?? null,
      })
      return { id: p.id, nome: pm.nome, base: pm.base, papel: pm.papel, pode: resp.pode, motivo: resp.motivo, votouEm: quando.get(p.id) ?? null }
    }),
  }
}

/** Registra que a pessoa votou nesta urna (uma vez por eleição). */
export async function registrarVotante(ctx: Contexto, eleicaoId: string, urnaId: string, participanteId: string): Promise<{ erro?: string; nome?: string }> {
  const d = await dadosDoDia(ctx.c.id)
  const p = d.participantes.find((x) => x.id === participanteId)
  if (!p) return { erro: "Participante não encontrado." }
  const admin = await createAdminClient()
  const { data: urna } = await admin.from("congresso_urnas").select("situacao, unidade_id").eq("emp_proprietaria_id", ctx.tenantId).eq("eleicao_id", eleicaoId).eq("id", urnaId).maybeSingle()
  if (!urna) return { erro: "Urna não encontrada." }
  const resp = podeVotarNaUrna({
    ...direitoDeVoto(d, p),
    jaVotou: false,
    segmentoUrna: (urna.unidade_id as string | null) ?? null,
    segmentoPessoa: p.unidadeId,
    urnaAberta: urna.situacao === "aberta",
    suspenso: (await suspensosDoVoto(ctx.c, ctx.tenantId)).get(p.id) ?? null,
  })
  if (!resp.pode) return { erro: resp.motivo }
  const { error } = await admin.from("congresso_eleicao_votantes").insert({
    emp_proprietaria_id: ctx.tenantId,
    congresso_id: ctx.c.id,
    eleicao_id: eleicaoId,
    participante_id: participanteId,
    urna_id: urnaId,
    registrado_por: ctx.autor.nome,
  })
  if (error?.code === "23505") return { erro: "Já votou nesta eleição." }
  return error ? { erro: mensagemErro(error) } : { nome: p.nomeSocial ?? p.nome }
}

/** Desfaz o registro (engano do mesário), só com a urna ainda aberta. */
export async function desfazerVotante(ctx: Contexto, eleicaoId: string, urnaId: string, participanteId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: urna } = await admin.from("congresso_urnas").select("situacao").eq("emp_proprietaria_id", ctx.tenantId).eq("id", urnaId).maybeSingle()
  if (urna?.situacao !== "aberta") return { erro: "Só dá para desfazer com a urna aberta." }
  const { error } = await admin
    .from("congresso_eleicao_votantes")
    .delete()
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("eleicao_id", eleicaoId)
    .eq("urna_id", urnaId)
    .eq("participante_id", participanteId)
  return error ? { erro: mensagemErro(error) } : {}
}

export async function ultimosVotantes(c: Congresso, eleicaoId: string, urnaId: string): Promise<{ id: string; nome: string; quando: string }[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data }, d] = await Promise.all([
    admin.from("congresso_eleicao_votantes").select("participante_id, created_at").eq("emp_proprietaria_id", emp).eq("eleicao_id", eleicaoId).eq("urna_id", urnaId).order("created_at", { ascending: false }).limit(10),
    dadosDoDia(c.id),
  ])
  const porId = new Map(d.participantes.map((p) => [p.id, p]))
  return (data ?? []).map((v) => {
    const p = porId.get(v.participante_id as string)
    return { id: v.participante_id as string, nome: p ? (p.nomeSocial ?? p.nome) : "—", quando: v.created_at as string }
  })
}

// ── Apuração da eleição ─────────────────────────────────────────────────────

async function gravarResultado(
  ctx: Contexto,
  e: DadosEleicaoB,
  concorrem: CandidaturaB[],
  votos: Map<string, number>,
  vagas: Map<string, { titulares: number; suplentes: number }>,
  eleitos: Map<string, "titular" | "suplente">,
  extra: Record<string, unknown>
) {
  const admin = await createAdminClient()
  for (const ch of concorrem) {
    const v = vagas.get(ch.id) ?? { titulares: 0, suplentes: 0 }
    await admin
      .from("congresso_chapas")
      .update({ votos: votos.has(ch.id) ? (votos.get(ch.id) ?? 0) : null, vagas_titulares: v.titulares, vagas_suplentes: v.suplentes, updated_at: agoraIso() })
      .eq("emp_proprietaria_id", ctx.tenantId)
      .eq("id", ch.id)
    for (const m of ch.membros) {
      const cond = eleitos.get(m.participanteId)
      await admin.from("congresso_chapa_membros").update({ eleito: !!cond && cond === m.condicao }).eq("emp_proprietaria_id", ctx.tenantId).eq("id", m.id)
    }
  }
  await admin
    .from("congresso_eleicoes")
    .update({ apurada_em: agoraIso(), updated_at: agoraIso(), ...extra })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("id", e.eleicao.id)
}

/**
 * Apura a eleição: por urna, soma as urnas apuradas (todas precisam estar);
 * por crachá, usa a contagem lançada. Empate na majoritária não grava eleitos.
 */
export async function apurarEleicaoB(
  ctx: Contexto,
  eleicaoId: string,
  lancado: { votos: Record<string, number>; brancos: number; nulos: number } | null
): Promise<{ erro?: string; avisos?: string[] }> {
  const e = await dadosDaEleicaoB(ctx.c, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apurada) return { erro: "A eleição já foi apurada." }
  const concorrem = e.candidaturas.filter((ch) => ch.situacao === "inscrita" || ch.situacao === "homologada")
  if (!concorrem.length) return { erro: "Nenhuma candidatura concorrendo." }
  let votos: Map<string, number>
  let brancos = 0
  let nulos = 0
  if (e.eleicao.formaVoto === "urna") {
    if (!e.urnas.length) return { erro: "Cadastre e apure as urnas antes." }
    const faltam = e.urnas.filter((u) => u.situacao !== "apurada")
    if (faltam.length) return { erro: `Falta apurar: ${faltam.map((u) => u.nome).join(", ")}.` }
    votos = e.parcial
    brancos = e.urnas.reduce((s, u) => s + (u.brancos ?? 0), 0)
    nulos = e.urnas.reduce((s, u) => s + (u.nulos ?? 0), 0)
  } else {
    if (!lancado) return { erro: "Lance a contagem." }
    const n = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0))
    votos = new Map(concorrem.map((ch) => [ch.id, n(lancado.votos[ch.id])]))
    brancos = n(lancado.brancos)
    nulos = n(lancado.nulos)
  }
  const nomeSeg = new Map(e.segmentos.map((s) => [s.id, s.nome]))
  const r = apurar(
    e.eleicao,
    concorrem.map((ch) => ({
      id: ch.id,
      votos: votos.get(ch.id) ?? 0,
      inscritaEm: ch.inscritaEm,
      membros: ch.membros.map((m) => ({ participanteId: m.participanteId, condicao: m.condicao, ordem: m.ordem, genero: m.genero, unidadeId: m.unidadeId })),
    })),
    (id) => nomeSeg.get(id) ?? "Segmento"
  )
  if (r.empate) return { erro: r.avisos[r.avisos.length - 1] ?? "Empate: o regimento decide." }
  await gravarResultado(ctx, e, concorrem, votos, r.vagas, r.eleitos, { brancos, nulos, aclamada_em: null, aclamacao_obs: null })
  return { avisos: r.avisos }
}

/** Chapa única aclamada com a autorização da plenária: leva todas as vagas, sem contagem. */
export async function aclamarChapa(ctx: Contexto, eleicaoId: string, obs: string): Promise<{ erro?: string; avisos?: string[] }> {
  const e = await dadosDaEleicaoB(ctx.c, eleicaoId)
  if (!e) return { erro: "Eleição não encontrada." }
  if (e.apurada) return { erro: "A eleição já foi apurada." }
  if (e.eleicao.candidatura !== "chapa" || e.eleicao.chapaUnica !== "aclamacao") return { erro: "Esta eleição não prevê aclamação." }
  const concorrem = e.candidaturas.filter((ch) => ch.situacao === "inscrita" || ch.situacao === "homologada")
  if (concorrem.length !== 1) return { erro: "Aclamação só com uma chapa concorrendo." }
  if (obs.trim().length < 5) return { erro: "Registre a autorização da plenária (ex.: aprovada por contraste às 15h)." }
  const ch = concorrem[0]
  const ordem = (c: "titular" | "suplente") => ch.membros.filter((m) => m.condicao === c).map((m) => ({ ...m, id: m.participanteId }))
  const t = eleitosComParidade(ordem("titular"), e.eleicao.vagas, e.eleicao.paridade)
  const s = eleitosComParidade(ordem("suplente"), e.eleicao.suplentes, e.eleicao.paridade)
  const eleitos = new Map<string, "titular" | "suplente">([...t.eleitos.map((m) => [m.participanteId, "titular"] as const), ...s.eleitos.map((m) => [m.participanteId, "suplente"] as const)])
  await gravarResultado(ctx, e, concorrem, new Map(), new Map([[ch.id, { titulares: t.eleitos.length, suplentes: s.eleitos.length }]]), eleitos, {
    aclamada_em: agoraIso(),
    aclamacao_obs: obs.trim(),
    brancos: null,
    nulos: null,
  })
  return { avisos: [t.aviso, s.aviso].filter((x): x is string => !!x) }
}

export async function desfazerApuracaoB(ctx: Contexto, eleicaoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: chs } = await admin
    .from("congresso_chapas")
    .update({ votos: null, vagas_titulares: null, vagas_suplentes: null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("eleicao_id", eleicaoId)
    .select("id")
  const ids = (chs ?? []).map((c) => c.id as string)
  if (ids.length) await admin.from("congresso_chapa_membros").update({ eleito: null }).eq("emp_proprietaria_id", ctx.tenantId).in("chapa_id", ids)
  const { error } = await admin
    .from("congresso_eleicoes")
    .update({ apurada_em: null, aclamada_em: null, aclamacao_obs: null, brancos: null, nulos: null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", ctx.tenantId)
    .eq("congresso_id", ctx.c.id)
    .eq("id", eleicaoId)
  return error ? { erro: mensagemErro(error) } : {}
}
