import { cache as cacheReact } from "react"

import { abreCadastroAgora } from "@/lib/abre-cadastro"
import "server-only"
import { horaCurta,
  urnasQueImpedemEncerrar,
  type UrnaParaEncerrar,
} from "@/lib/assembleias-constantes"
import {
  colunasHorario,
  colunasSala,
  janelaDaAssembleia,
  situacaoDaAssembleia,
} from "@/lib/db/assembleias-horarios"
import { esquemaAusente, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { escopoAptos, filtroAptos } from "@/lib/db/votacao-escopo"
import { cadastroDosCpfs } from "@/lib/db/cadastro-dos-cpfs"
import { tenantAtual } from "@/lib/tenant"
import { semAcento } from "@/lib/texto"

import {
  conferirResultadoReuniao,
  derivarModalidade,
  janelaAssembleia,
  assembleiasForaDoPeriodo,
  MOTIVO_ASSEMBLEIAS_BLOQUEADAS,
  MOTIVO_PERGUNTAS_BLOQUEADAS,
  MOTIVO_PRORROGACAO_MIN,
  periodoTerminado,
  PRAZO_EM_BREVE_MS,
  PRORROGACAO_MAX_DIAS,
  PRORROGACOES_MAX,
  ROTULOS_MODALIDADE,
  temVotoOnline,
  type Modalidade,
  type SituacaoJanela,
} from "@/lib/assembleias-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Assembleias e votação (Fase 3D — painel interno, online primeiro).
 *
 * Hierarquia: `voto_campanha` (tema + fontes pagadoras via
 * `voto_campanha_fontes`) → `voto_rod_assembleias` (período; dona das
 * perguntas e da lista de aptos) → `voto_assembleias` (online, urna ou
 * reunião de trabalhadores).
 *
 * Legado: os vínculos vinham em campos `*_raw` (JSON de bubble_ids) —
 * `supabase/assembleias.sql` cria as colunas normalizadas
 * (`voto_assembleias.rod_assembleia_id`, `voto_rod_assembleias.inicio`),
 * a junção campanha↔fontes e roda o backfill (re-rodável — o Bubble segue
 * sincronizando até a virada). `eleitor_id` referencia `usuarios`.
 */

// ── Tipos ──────────────────────────────────────────────────────────────────

/**
 * A assembleia que faz a campanha merecer destaque na lista: a que está
 * votando agora ou a próxima a abrir dentro de `DIAS_EM_BREVE`.
 */
export type AtividadeCampanha = {
  tipo: "em_curso" | "em_breve"
  assembleia: string | null
  /** Abertura (ISO) — em "em breve", é a data que a lista mostra. */
  inicio: string | null
  /** Fechamento (ISO) — em "em curso", é até quando dá para votar. */
  termino: string | null
}

export type CampanhaLinha = {
  id: string
  tema: string | null
  finalizado: boolean
  fontes: string[]
  rodadas: number
  created_at: string | null
  atividade: AtividadeCampanha | null
}

/** Colunas da tabela de campanhas pelas quais dá para ordenar. */
export const ORDENS_CAMPANHA = [
  "atividade",
  "tema",
  "rodadas",
  "situacao",
  "registro",
] as const
export type OrdemCampanha = (typeof ORDENS_CAMPANHA)[number]

export const POR_PAGINA_OPCOES = [25, 50, 100] as const

export type CampanhaDetalhe = {
  id: string
  tema: string | null
  finalizado: boolean
  fonteIds: string[]
  fontes: { id: string; nome: string }[]
  created_at: string | null
}

export type RodadaLinha = {
  id: string
  nome: string | null
  codigo: string | null
  inicio: string | null
  termino: string | null
  apuracao_encerrada: boolean
  perguntas: number
  assembleias: number
  aptos: number
  votosOnline: number
}

export type RodadaDetalhe = {
  id: string
  /** Veio do Bubble (bubble_id): sem o aviso de cadastro incompleto. */
  legado: boolean
  nome: string | null
  descricao: string | null
  codigo: string | null
  inicio: string | null
  termino: string | null
  apuracao_encerrada: boolean
  edital_url: string | null
  card_grafico_url: string | null
  video_indicativo_url: string | null
  campanha_id: string | null
  campanhaTema: string | null
  /** Nomes das fontes pagadoras vinculadas à campanha da rodada. */
  fontes: string[]
  aptos: number
  votosOnline: number
  /** ACT em discussão tem cláusula de filiação coletiva (nascedouro). */
  clausula_filiacao_coletiva: boolean
  filiacao_coletiva_dias: number | null
}

export type OpcaoResposta = {
  id: string
  opcao_resposta: string | null
  votos: number
}

export type Pergunta = {
  id: string
  pergunta: string | null
  ordem: number | null
  opcoes: OpcaoResposta[]
  votos: number
}

export type AssembleiaLinha = {
  id: string
  nome: string | null
  descricao: string | null
  modalidade: Modalidade
  data_inicio: string | null
  data_termino: string | null
  /** Hora de abertura/encerramento (HH:MM); nulo = dia inteiro. */
  hora_inicio: string | null
  hora_termino: string | null
  voto_em_separado: boolean
  /** Pleito interno: só filiados votam, e a carência se aplica. */
  somente_filiados: boolean
  edital: string | null
  ata: string | null
  /** Sala da assembleia virtual (link + data + hora HH:MM); nulos = sem sala. */
  sala_link: string | null
  sala_data: string | null
  sala_hora: string | null
  apuracao_encerrada: boolean
}

export type AptoLinha = {
  id: string
  cpf: string | null
  /** Cadastro de filiado com este CPF (só na lista paginada da tela). */
  filiadoId?: string | null
  nome_completo: string | null
  matricula: string | null
  email_corporativo: string | null
  telefone?: string | null
  hora_voto: string | null
  /** CPF informado no primeiro acesso que colidiu com outro apto (gestão resolve). */
  cpf_conflito?: string | null
  conflito_motivo?: string | null
  /** Cadastro feito pelo link único de votação (/votar) e o e-mail confirmado. */
  cadastro_canal?: string | null
  email_contato?: string | null
  /** Situação do link pessoal (aviso por e-mail): ver votacao-sem-link.ts. */
  aviso_email_em?: string | null
  aviso_email_erro?: string | null
  /** Primeiro envio do link (não zera no reenvio). */
  aviso_primeiro_em?: string | null
}

/** Filtro da lista de aptos pela situação do link pessoal de voto. */
export type FiltroLinkApto = "sem_link" | "sem_email" | "falha" | "duplicado"

// ── Resumo (hub) ───────────────────────────────────────────────────────────

export type ResumoAssembleias = {
  campanhas: number
  campanhasAbertas: number
  rodadasAbertas: number
  votosOnline: number
  /** null = supabase/assembleias.sql ainda não rodado. */
  esquemaPronto: boolean
}

export async function resumoAssembleias(): Promise<ResumoAssembleias> {
  const admin = await createAdminClient()
  const conta = (q: PromiseLike<{ count: number | null }>) =>
    q.then((r) => r.count ?? 0)

  const [campanhas, campanhasAbertas, rodadasAbertas, votosOnline, junta] =
    await Promise.all([
      conta(
        admin
          .from("voto_campanha")
          .select("id", { count: "exact", head: true })
          .eq("emp_proprietaria_id", await tenantAtual())
      ),
      conta(
        admin
          .from("voto_campanha")
          .select("id", { count: "exact", head: true })
          .eq("emp_proprietaria_id", await tenantAtual())
          .not("finalizado", "is", true)
      ),
      conta(
        admin
          .from("voto_rod_assembleias")
          .select("id", { count: "exact", head: true })
          .eq("emp_proprietaria_id", await tenantAtual())
          .not("apuracao_encerrada", "is", true)
      ),
      conta(
        admin
          .from("voto_online")
          .select("id", { count: "exact", head: true })
          .eq("emp_proprietaria_id", await tenantAtual())
      ),
      // Sonda do esquema: precisa ser GET — respostas HEAD não trazem o
      // código de erro que esquemaAusente() lê.
      admin.from("voto_campanha_fontes").select("id").limit(1),
    ])

  return {
    campanhas,
    campanhasAbertas,
    rodadasAbertas,
    votosOnline,
    esquemaPronto: !esquemaAusente(junta.error),
  }
}

// ── Campanhas ──────────────────────────────────────────────────────────────

const POR_PAGINA = 25

/**
 * Teto de campanhas carregadas de uma vez quando a ordenação é por um dado
 * CALCULADO (rodadas, atividade) — esses não existem como coluna, então a
 * ordem precisa ser feita em memória sobre o conjunto inteiro. Hoje o maior
 * tenant tem 67 campanhas; o teto existe só para não crescer sem limite, e
 * `.range` explícito é obrigatório porque o PostgREST corta em 1.000 linhas.
 */
const TETO_ORDEM_EM_MEMORIA = 2000

/** Colunas reais do banco por trás de cada ordem (as demais são calculadas). */
const COLUNA_DA_ORDEM: Partial<Record<OrdemCampanha, string>> = {
  tema: "tema",
  situacao: "finalizado",
  registro: "created_at",
}

export async function listarCampanhas(filtros: {
  busca?: string
  situacao?: "abertas" | "finalizadas" | "todas"
  /** Só campanhas com esta empresa entre as fontes pagadoras. */
  empresaId?: string
  pagina?: number
  porPagina?: number
  ordem?: OrdemCampanha
  /** true = crescente. O padrão de cada ordem vale quando não vem nada. */
  asc?: boolean
}): Promise<{
  linhas: CampanhaLinha[]
  total: number
  pagina: number
  totalPaginas: number
  porPagina: number
  ordem: OrdemCampanha
  asc: boolean
}> {
  const admin = await createAdminClient()
  const pagina = filtros.pagina && filtros.pagina > 0 ? filtros.pagina : 1
  const porPagina = POR_PAGINA_OPCOES.includes(
    filtros.porPagina as (typeof POR_PAGINA_OPCOES)[number]
  )
    ? (filtros.porPagina as number)
    : POR_PAGINA
  // O padrão é por atividade: o que está em votação, e o que abre em breve,
  // sobe para o topo. Empate cai no mais recente, que é a ordem de sempre.
  const ordem: OrdemCampanha = ORDENS_CAMPANHA.includes(
    filtros.ordem as OrdemCampanha
  )
    ? (filtros.ordem as OrdemCampanha)
    : "atividade"
  // Padrões que fazem sentido em cada coluna: tema de A a Z; o resto do maior
  // para o menor (mais recente, mais rodadas, em curso primeiro).
  const asc = filtros.asc ?? ordem === "tema"

  let q = admin
    .from("voto_campanha")
    .select("id, tema, finalizado, created_at", { count: "exact" })
    .eq("emp_proprietaria_id", await tenantAtual())
  if (filtros.busca) q = q.ilike("tema", `%${filtros.busca}%`)
  if (filtros.empresaId) {
    // O vínculo com a empresa vive em voto_campanha_fontes.
    const { data: vinculos, error: erroVinculo } = await admin
      .from("voto_campanha_fontes")
      .select("campanha_id")
      .eq("empresa_id", filtros.empresaId)
    if (erroVinculo && !esquemaAusente(erroVinculo)) {
      throw new Error(`Falha ao filtrar por empresa: ${mensagemErro(erroVinculo)}`)
    }
    const ids = [...new Set((vinculos ?? []).map((v) => String(v.campanha_id)))]
    // Sem campanha alguma para a empresa: devolve vazio sem ir ao banco.
    if (ids.length === 0) {
      return { linhas: [], total: 0, pagina, totalPaginas: 1, porPagina, ordem, asc }
    }
    q = q.in("id", ids)
  }
  if (filtros.situacao === "abertas") q = q.not("finalizado", "is", true)
  if (filtros.situacao === "finalizadas") q = q.eq("finalizado", true)

  // Rodadas e atividade não são colunas: para ordenar por elas, carrega o
  // conjunto filtrado e ordena em memória. Nas colunas reais, o banco ordena e
  // pagina — é o caminho que escala.
  const colunaDb = COLUNA_DA_ORDEM[ordem]
  const de = (pagina - 1) * porPagina
  const { data, error, count } = colunaDb
    ? await q
        .order(colunaDb, { ascending: asc, nullsFirst: false })
        .range(de, de + porPagina - 1)
    : await q
        .order("created_at", { ascending: false })
        .range(0, TETO_ORDEM_EM_MEMORIA - 1)
  if (error) throw new Error(`Falha ao listar campanhas: ${mensagemErro(error)}`)

  const ids = (data ?? []).map((c) => c.id)
  const [fontesPorCampanha, rodadasPorCampanha, atividadePorCampanha] =
    await Promise.all([
      fontesDasCampanhas(ids),
      contarPorCampo("voto_rod_assembleias", "campanha_id", ids),
      atividadeDasCampanhas(ids),
    ])

  let linhas: CampanhaLinha[] = (data ?? []).map((c) => ({
    id: c.id,
    tema: c.tema,
    finalizado: c.finalizado === true,
    fontes: fontesPorCampanha.get(c.id) ?? [],
    rodadas: rodadasPorCampanha.get(c.id) ?? 0,
    created_at: c.created_at,
    atividade: atividadePorCampanha.get(c.id) ?? null,
  }))

  const total = count ?? linhas.length
  let totalPaginas = Math.max(1, Math.ceil(total / porPagina))
  if (!colunaDb) {
    linhas.sort(comparadorCalculado(ordem, asc))
    totalPaginas = Math.max(1, Math.ceil(linhas.length / porPagina))
    linhas = linhas.slice(de, de + porPagina)
  }

  return { linhas, total, pagina, totalPaginas, porPagina, ordem, asc }
}

/** Peso da atividade na ordenação: em curso vem antes de em breve, e do resto. */
function pesoAtividade(a: AtividadeCampanha | null): number {
  if (a?.tipo === "em_curso") return 2
  if (a?.tipo === "em_breve") return 1
  return 0
}

function comparadorCalculado(
  ordem: OrdemCampanha,
  asc: boolean
): (a: CampanhaLinha, b: CampanhaLinha) => number {
  const sinal = asc ? 1 : -1
  return (a, b) => {
    const diferenca =
      ordem === "rodadas"
        ? a.rodadas - b.rodadas
        : pesoAtividade(a.atividade) - pesoAtividade(b.atividade)
    if (diferenca !== 0) return sinal * diferenca
    // Empate: a mais recente primeiro, para a ordem não sair sorteada.
    return (b.created_at ?? "").localeCompare(a.created_at ?? "")
  }
}

/**
 * Para cada campanha, a assembleia que está votando AGORA ou a próxima a abrir
 * dentro de `DIAS_EM_BREVE`. Assembleia sem data de início não conta: o dado
 * migrado do Bubble tem muitas assim, e elas não estão "em curso" — só não têm
 * data. Sem término próprio, vale o término da rodada.
 */
async function atividadeDasCampanhas(
  campanhaIds: string[]
): Promise<Map<string, AtividadeCampanha>> {
  const porCampanha = new Map<string, AtividadeCampanha>()
  if (campanhaIds.length === 0) return porCampanha
  const admin = await createAdminClient()

  const { data: rodadas, error: erroRodadas } = await admin
    .from("voto_rod_assembleias")
    .select("id, campanha_id, termino")
    .in("campanha_id", campanhaIds)
  if (erroRodadas) {
    if (esquemaAusente(erroRodadas)) return porCampanha
    throw new Error(`Falha ao ler as rodadas: ${mensagemErro(erroRodadas)}`)
  }
  const campanhaDaRodada = new Map<string, string>()
  const terminoDaRodada = new Map<string, string | null>()
  for (const r of linhasBrutas(rodadas)) {
    const id = String(r.id)
    campanhaDaRodada.set(id, String(r.campanha_id))
    terminoDaRodada.set(id, (r.termino as string | null) ?? null)
  }
  const rodadaIds = [...campanhaDaRodada.keys()]
  if (rodadaIds.length === 0) return porCampanha

  const { data: assembleias, error } = await admin
    .from("voto_assembleias")
    .select(
      "nome_assembleia, rod_assembleia_id, data_inicio, data_termino" +
        (await colunasHorario())
    )
    .in("rod_assembleia_id", rodadaIds)
  if (error) {
    if (esquemaAusente(error)) return porCampanha
    throw new Error(`Falha ao ler as assembleias: ${mensagemErro(error)}`)
  }

  const agora = Date.now()
  for (const a of linhasBrutas(assembleias)) {
    const rodadaId = String(a.rod_assembleia_id)
    const campanhaId = campanhaDaRodada.get(rodadaId)
    if (!campanhaId) continue
    const janela = janelaDaAssembleia(a, terminoDaRodada.get(rodadaId))
    if (janela.inicio === null) continue

    let candidata: AtividadeCampanha | null = null
    if (janela.inicio <= agora) {
      // Em curso: começou e ainda não fechou. Sem término, não dá para afirmar
      // que está aberta — assembleia antiga sem data de fim cairia aqui para
      // sempre.
      if (janela.termino !== null && janela.termino >= agora) {
        candidata = {
          tipo: "em_curso",
          assembleia: (a.nome_assembleia as string | null) ?? null,
          inicio: new Date(janela.inicio).toISOString(),
          termino: new Date(janela.termino).toISOString(),
        }
      }
    } else if (janela.inicio - agora <= PRAZO_EM_BREVE_MS) {
      candidata = {
        tipo: "em_breve",
        assembleia: (a.nome_assembleia as string | null) ?? null,
        inicio: new Date(janela.inicio).toISOString(),
        termino: janela.termino === null ? null : new Date(janela.termino).toISOString(),
      }
    }
    if (!candidata) continue

    const atual = porCampanha.get(campanhaId)
    if (!atual || melhorAtividade(candidata, atual)) {
      porCampanha.set(campanhaId, candidata)
    }
  }
  return porCampanha
}

/** Em curso ganha de em breve; entre iguais, a que acontece primeiro. */
function melhorAtividade(nova: AtividadeCampanha, atual: AtividadeCampanha): boolean {
  if (pesoAtividade(nova) !== pesoAtividade(atual)) {
    return pesoAtividade(nova) > pesoAtividade(atual)
  }
  const chave = (a: AtividadeCampanha) =>
    a.tipo === "em_curso" ? (a.termino ?? "") : (a.inicio ?? "")
  return chave(nova) < chave(atual)
}

/** Nomes das fontes vinculadas, por campanha. Vazio se o SQL não rodou. */
async function fontesDasCampanhas(
  campanhaIds: string[]
): Promise<Map<string, string[]>> {
  const porCampanha = new Map<string, string[]>()
  if (campanhaIds.length === 0) return porCampanha
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_campanha_fontes")
    .select("campanha_id, empresa:empresa_id (nome_fantasia, nome_razao)")
    .in("campanha_id", campanhaIds)
  if (error) {
    if (esquemaAusente(error)) return porCampanha
    throw new Error(`Falha ao buscar fontes das campanhas: ${mensagemErro(error)}`)
  }
  for (const v of data ?? []) {
    const e = v.empresa as unknown as {
      nome_fantasia: string | null
      nome_razao: string | null
    } | null
    const nome = e?.nome_fantasia?.trim() || e?.nome_razao?.trim()
    if (!nome) continue
    const lista = porCampanha.get(v.campanha_id) ?? []
    lista.push(nome)
    porCampanha.set(v.campanha_id, lista)
  }
  return porCampanha
}

async function contarPorCampo(
  tabela: string,
  campo: string,
  ids: string[]
): Promise<Map<string, number>> {
  const contagens = new Map<string, number>()
  if (ids.length === 0) return contagens
  const admin = await createAdminClient()
  // Ler as linhas e contar aqui parava no teto de 1.000 do PostgREST — a
  // campanha mostrava 1.000 aptos numa rodada de 1.075 (10/10/2026; ver
  // confluir-postgrest-teto-1000). Poucos ids (rodadas de uma campanha):
  // contagem no banco, uma por id. Muitos (lista de campanhas): leitura
  // paginada, sem teto.
  if (ids.length <= 20) {
    const resultados = await Promise.all(
      ids.map((id) => admin.from(tabela).select(campo, { count: "exact", head: true }).eq(campo, id))
    )
    for (const [k, { count, error }] of resultados.entries()) {
      if (error) {
        if (esquemaAusente(error)) return contagens
        throw new Error(`Falha ao contar ${tabela}: ${mensagemErro(error)}`)
      }
      contagens.set(ids[k], count ?? 0)
    }
    return contagens
  }
  try {
    for (let de = 0; de < ids.length; de += 200) {
      const linhas = await lerEmLotes<Record<string, unknown>>((a, b) =>
        admin.from(tabela).select(`id, ${campo}`).in(campo, ids.slice(de, de + 200)).order("id").range(a, b)
      )
      for (const linha of linhas) {
        const id = String(linha[campo])
        contagens.set(id, (contagens.get(id) ?? 0) + 1)
      }
    }
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return contagens
    throw new Error(`Falha ao contar ${tabela}: ${e instanceof Error ? mensagemErro(e) : "?"}`)
  }
  return contagens
}

export async function obterCampanha(
  id: string
): Promise<CampanhaDetalhe | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_campanha")
    .select("id, tema, finalizado, created_at")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar campanha: ${mensagemErro(error)}`)
  if (!data) return null

  const { data: vinculos, error: erroVinculos } = await admin
    .from("voto_campanha_fontes")
    .select("empresa_id, empresa:empresa_id (nome_fantasia, nome_razao)")
    .eq("campanha_id", id)
  const fontes =
    erroVinculos && esquemaAusente(erroVinculos)
      ? []
      : (vinculos ?? []).map((v) => {
          const e = v.empresa as unknown as {
            nome_fantasia: string | null
            nome_razao: string | null
          } | null
          return {
            id: v.empresa_id as string,
            nome:
              e?.nome_fantasia?.trim() ||
              e?.nome_razao?.trim() ||
              "(sem nome)",
          }
        })

  return {
    id: data.id,
    tema: data.tema,
    finalizado: data.finalizado === true,
    fonteIds: fontes.map((f) => f.id),
    fontes,
    created_at: data.created_at,
  }
}

/**
 * NÃO HÁ VOTAÇÃO SEM FONTE PAGADORA (regra do usuário, 17/10/2026): a
 * campanha da rodada de 20/10 foi criada sem fonte e caiu em "Sem fonte
 * pagadora", sem o nome da empresa em lugar nenhum. A campanha exige ao menos
 * uma fonte, e rodada e assembleia não nascem nem mudam numa campanha sem ela.
 */
export const ERRO_SEM_FONTE =
  "Escolha ao menos uma fonte pagadora — não há votação sem fonte pagadora."

/** A campanha tem ao menos uma fonte pagadora vinculada? */
export async function campanhaTemFonte(campanhaId: string | null): Promise<boolean> {
  if (!campanhaId) return false
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("voto_campanha_fontes")
    .select("id", { count: "exact", head: true })
    .eq("campanha_id", campanhaId)
  if (error) return esquemaAusente(error)
  return (count ?? 0) > 0
}

/** Rodada e assembleia só numa campanha com fonte: o motivo, ou null. */
async function semFonteNaRodada(rodadaId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_rod_assembleias")
    .select("campanha_id")
    .eq("id", rodadaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return (await campanhaTemFonte((data?.campanha_id as string | null) ?? null))
    ? null
    : "A campanha desta rodada está sem fonte pagadora. Vincule a fonte na campanha antes — não há votação sem fonte pagadora."
}

export async function criarCampanha(dados: {
  tema: string
  fonteIds: string[]
}): Promise<{ id?: string; erro?: string }> {
  if (dados.fonteIds.length === 0) return { erro: ERRO_SEM_FONTE }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_campanha")
    .insert({
      tema: dados.tema,
      finalizado: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error || !data) {
    return { erro: `Falha ao criar a campanha: ${mensagemErro(error)}` }
  }
  const erroFontes = await sincronizarFontes(data.id, dados.fonteIds)
  if (erroFontes) return { id: data.id, erro: erroFontes }
  return { id: data.id }
}

export async function atualizarCampanha(
  id: string,
  dados: { tema: string; finalizado: boolean; fonteIds: string[] }
): Promise<{ erro?: string }> {
  if (dados.fonteIds.length === 0) return { erro: ERRO_SEM_FONTE }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_campanha")
    .update({ tema: dados.tema, finalizado: dados.finalizado })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao salvar a campanha: ${mensagemErro(error)}` }
  const erroFontes = await sincronizarFontes(id, dados.fonteIds)
  if (erroFontes) return { erro: erroFontes }
  // O título na agenda leva o empregador (as fontes): refaz as assembleias.
  await ressincronizarAgendaDaCampanha(id)
  return {}
}

/** Refaz o compromisso na agenda de todas as assembleias da campanha. */
async function ressincronizarAgendaDaCampanha(campanhaId: string): Promise<void> {
  const admin = await createAdminClient()
  const { data: rodadas } = await admin
    .from("voto_rod_assembleias")
    .select("id")
    .eq("campanha_id", campanhaId)
  const rodadaIds = (rodadas ?? []).map((r) => r.id as string)
  if (rodadaIds.length === 0) return
  const { data: assembleias } = await admin
    .from("voto_assembleias")
    .select("id")
    .in("rod_assembleia_id", rodadaIds)
  for (const a of assembleias ?? []) {
    await sincronizarAgendaDaAssembleia(a.id as string)
  }
}

/** Deixa a junção campanha↔fontes igual à seleção do formulário. */
async function sincronizarFontes(
  campanhaId: string,
  fonteIds: string[]
): Promise<string | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_campanha_fontes")
    .select("id, empresa_id")
    .eq("campanha_id", campanhaId)
  if (error) {
    return esquemaAusente(error)
      // SQL: supabase/assembleias.sql.
      ? "Campanha salva, mas o vínculo com as fontes ainda não está ativado nesta instalação. Avise o suporte do Confluir."
      : `Falha ao ler fontes vinculadas: ${mensagemErro(error)}`
  }

  const atuais = new Map((data ?? []).map((v) => [v.empresa_id as string, v.id]))
  const desejadas = new Set(fonteIds)
  const remover = [...atuais.entries()]
    .filter(([empresaId]) => !desejadas.has(empresaId))
    .map(([, vinculoId]) => vinculoId)
  const adicionar = fonteIds.filter((f) => !atuais.has(f))

  if (remover.length > 0) {
    const { error: e } = await admin
      .from("voto_campanha_fontes")
      .delete()
      .in("id", remover)
    if (e) return `Falha ao remover fontes: ${mensagemErro(e)}`
  }
  if (adicionar.length > 0) {
    const { error: e } = await admin.from("voto_campanha_fontes").insert(
      adicionar.map((empresaId) => ({
        campanha_id: campanhaId,
        empresa_id: empresaId,
      }))
    )
    if (e) return `Falha ao vincular fontes: ${mensagemErro(e)}`
  }
  return null
}

// ── Rodadas ────────────────────────────────────────────────────────────────

/** Código no padrão herdado do Bubble: AAAA.MMDD.HHMM.NNNN. */
function gerarCodigo(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, "0")
  const rand = String(Math.floor(Math.random() * 10_000)).padStart(4, "0")
  return `${d.getFullYear()}.${p(d.getMonth() + 1)}${p(d.getDate())}.${p(d.getHours())}${p(d.getMinutes())}.${rand}`
}

export async function listarRodadasDaCampanha(
  campanhaId: string
): Promise<RodadaLinha[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_rod_assembleias")
    .select("id, nome_assembleia, codigo, termino, apuracao_encerrada")
    .eq("campanha_id", campanhaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at", { ascending: false })
  if (error) throw new Error(`Falha ao listar rodadas: ${mensagemErro(error)}`)

  // `inicio` só existe após assembleias.sql — busca separada tolerante.
  const inicios = new Map<string, string | null>()
  if ((data ?? []).length > 0) {
    const { data: comInicio, error: erroInicio } = await admin
      .from("voto_rod_assembleias")
      .select("id, inicio")
      .in(
        "id",
        (data ?? []).map((r) => r.id)
      )
    if (!erroInicio) {
      for (const r of comInicio ?? []) inicios.set(r.id, r.inicio)
    } else if (!esquemaAusente(erroInicio)) {
      throw new Error(`Falha ao listar rodadas: ${mensagemErro(erroInicio)}`)
    }
  }

  const ids = (data ?? []).map((r) => r.id)
  const [perguntas, assembleias, aptos, votos] = await Promise.all([
    contarPorCampo("voto_assembleias_perguntas", "rod_assembleia_id", ids),
    contarPorCampo("voto_assembleias", "rod_assembleia_id", ids),
    contarPorCampo("voto_assembleias_aptos", "rod_assembleia_id", ids),
    contarPorCampo("voto_online", "rod_assembleia_id", ids),
  ])

  return (data ?? []).map((r) => ({
    id: r.id,
    nome: r.nome_assembleia,
    codigo: r.codigo,
    inicio: inicios.get(r.id) ?? null,
    termino: r.termino,
    apuracao_encerrada: r.apuracao_encerrada === true,
    perguntas: perguntas.get(r.id) ?? 0,
    assembleias: assembleias.get(r.id) ?? 0,
    aptos: aptos.get(r.id) ?? 0,
    votosOnline: votos.get(r.id) ?? 0,
  }))
}

export async function criarRodada(dados: {
  campanha_id: string
  nome: string
  descricao: string | null
  inicio: string | null
  termino: string | null
  /** Cláusula de filiação coletiva no ACT em discussão. */
  clausula_filiacao_coletiva?: boolean
  filiacao_coletiva_dias?: number | null
}): Promise<{ id?: string; erro?: string }> {
  if (!(await campanhaTemFonte(dados.campanha_id))) {
    return { erro: "Esta campanha está sem fonte pagadora. Edite a campanha e vincule a fonte antes de criar a rodada." }
  }
  const admin = await createAdminClient()
  const base = {
    campanha_id: dados.campanha_id,
    nome_assembleia: dados.nome,
    descricao: dados.descricao,
    termino: dados.termino,
    codigo: gerarCodigo(),
    apuracao_encerrada: false,
    clausula_filiacao_coletiva: dados.clausula_filiacao_coletiva === true,
    filiacao_coletiva_dias: dados.filiacao_coletiva_dias ?? null,
    emp_proprietaria_id: await tenantAtual(),
  }
  // Tenta com `inicio` (coluna de assembleias.sql); sem ela, grava o resto.
  let res = await admin
    .from("voto_rod_assembleias")
    .insert({ ...base, inicio: dados.inicio })
    .select("id")
    .single()
  if (res.error && esquemaAusente(res.error)) {
    res = await admin
      .from("voto_rod_assembleias")
      .insert(base)
      .select("id")
      .single()
  }
  if (res.error || !res.data) {
    return { erro: `Falha ao criar a rodada: ${mensagemErro(res.error)}` }
  }
  return { id: res.data.id }
}

/**
 * A rodada e a campanha de uma assembleia — só o que a trilha de breadcrumbs
 * precisa para voltar aos níveis de cima (as rotas são irmãs, não aninhadas).
 */
export async function paisDaAssembleia(
  assembleiaId: string
): Promise<{ rodadaId: string | null; campanhaId: string | null }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .select("rod_assembleia_id, campanha_id, rodada:rod_assembleia_id (campanha_id)")
    .eq("id", assembleiaId)
    .maybeSingle()
  if (error || !data) return { rodadaId: null, campanhaId: null }
  const linha = data as unknown as Record<string, unknown>
  const rodada = linha.rodada as { campanha_id?: string | null } | null
  return {
    rodadaId: (linha.rod_assembleia_id as string | null) ?? null,
    // A campanha da rodada manda; a coluna da assembleia é a reserva.
    campanhaId: rodada?.campanha_id ?? (linha.campanha_id as string | null) ?? null,
  }
}

export async function obterRodada(id: string): Promise<RodadaDetalhe | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_rod_assembleias")
    .select(
      "id, nome_assembleia, descricao, codigo, termino, apuracao_encerrada, edital_url, card_grafico_url, video_indicativo_url, campanha_id, clausula_filiacao_coletiva, filiacao_coletiva_dias, bubble_id, campanha:campanha_id (tema)"
    )
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar a rodada: ${mensagemErro(error)}`)
  if (!data) return null

  const [{ data: comInicio }, aptos, votos, fontesPorCampanha] =
    await Promise.all([
      admin
        .from("voto_rod_assembleias")
        .select("inicio")
        .eq("id", id)
        .maybeSingle(),
      admin
        .from("voto_assembleias_aptos")
        .select("id", { count: "exact", head: true })
        .eq("rod_assembleia_id", id),
      admin
        .from("voto_online")
        .select("id", { count: "exact", head: true })
        .eq("rod_assembleia_id", id),
      data.campanha_id
        ? fontesDasCampanhas([data.campanha_id])
        : Promise.resolve(new Map<string, string[]>()),
    ])

  const campanha = data.campanha as unknown as { tema: string | null } | null
  return {
    id: data.id,
    nome: data.nome_assembleia,
    descricao: data.descricao,
    codigo: data.codigo,
    inicio: (comInicio as { inicio?: string | null } | null)?.inicio ?? null,
    termino: data.termino,
    apuracao_encerrada: data.apuracao_encerrada === true,
    edital_url: data.edital_url,
    card_grafico_url: data.card_grafico_url,
    video_indicativo_url: data.video_indicativo_url,
    campanha_id: data.campanha_id,
    campanhaTema: campanha?.tema ?? null,
    fontes: data.campanha_id
      ? (fontesPorCampanha.get(data.campanha_id) ?? [])
      : [],
    aptos: aptos.count ?? 0,
    votosOnline: votos.count ?? 0,
    clausula_filiacao_coletiva: data.clausula_filiacao_coletiva === true,
    filiacao_coletiva_dias:
      (data.filiacao_coletiva_dias as number | null) ?? null,
    legado: !!data.bubble_id,
  }
}

export async function atualizarRodada(
  id: string,
  dados: {
    nome: string
    descricao: string | null
    inicio: string | null
    termino: string | null
    video_indicativo_url: string | null
    clausula_filiacao_coletiva?: boolean
    filiacao_coletiva_dias?: number | null
    edital_url?: string
    card_grafico_url?: string
  }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const base: Record<string, unknown> = {
    nome_assembleia: dados.nome,
    descricao: dados.descricao,
    termino: dados.termino,
    video_indicativo_url: dados.video_indicativo_url,
  }
  if (dados.clausula_filiacao_coletiva !== undefined) {
    base.clausula_filiacao_coletiva = dados.clausula_filiacao_coletiva
    base.filiacao_coletiva_dias = dados.filiacao_coletiva_dias ?? null
  }
  if (dados.edital_url !== undefined) base.edital_url = dados.edital_url
  if (dados.card_grafico_url !== undefined) {
    base.card_grafico_url = dados.card_grafico_url
  }

  let res = await admin
    .from("voto_rod_assembleias")
    .update({ ...base, inicio: dados.inicio })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (res.error && esquemaAusente(res.error)) {
    res = await admin
      .from("voto_rod_assembleias")
      .update(base)
      .eq("id", id)
      .eq("emp_proprietaria_id", await tenantAtual())
  }
  return res.error
    ? { erro: `Falha ao salvar a rodada: ${mensagemErro(res.error)}` }
    : {}
}

// ── Travas de edição da rodada ─────────────────────────────────────────────

/** `inicio`/`termino` da rodada tolerando a coluna `inicio` ausente. */
async function periodoDaRodada(
  rodadaId: string
): Promise<{ inicio: string | null; termino: string | null }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_rod_assembleias")
    .select("termino")
    .eq("id", rodadaId)
    .maybeSingle()
  const { data: comInicio, error } = await admin
    .from("voto_rod_assembleias")
    .select("inicio")
    .eq("id", rodadaId)
    .maybeSingle()
  if (error && !esquemaAusente(error)) {
    throw new Error(`Falha ao ler o período da rodada: ${mensagemErro(error)}`)
  }
  return {
    inicio: (comInicio as { inicio?: string | null } | null)?.inicio ?? null,
    termino: data?.termino ?? null,
  }
}

/**
 * Perguntas e opções só mudam enquanto a rodada não tem assembleias
 * cadastradas e o período não começou. `null` = liberado.
 */
export async function validarEdicaoPerguntas(
  rodadaId: string
): Promise<string | null> {
  const admin = await createAdminClient()
  const { termino } = await periodoDaRodada(rodadaId)

  // Voto registrado fecha a porta na hora, mesmo que a janela ainda pareça
  // aberta (urna, reunião, ajuste de horário depois do começo).
  const { count: votos } = await admin
    .from("voto_online")
    .select("id", { count: "exact", head: true })
    .eq("rod_assembleia_id", rodadaId)
  if ((votos ?? 0) > 0) return MOTIVO_PERGUNTAS_BLOQUEADAS.votos

  const { data, error } = await admin
    .from("voto_assembleias")
    .select(
      "id, data_inicio, data_termino, online, urnas_de_votacao, apuracao_encerrada" + (await colunasHorario())
    )
    .eq("rod_assembleia_id", rodadaId)
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao conferir as assembleias: ${mensagemErro(error)}`)
  }
  const linhas = linhasBrutas(data)
  // Rodada só de reuniões de trabalhadores (19/12/2026): não há cédula no
  // sistema, e a reunião costuma ser cadastrada depois de acontecer. As
  // perguntas mudam até o primeiro resultado lançado (ou apuração encerrada).
  if (linhas.length > 0 && linhas.every((a) => derivarModalidade(a) === "reuniao")) {
    if (linhas.some((a) => a.apuracao_encerrada === true)) return MOTIVO_PERGUNTAS_BLOQUEADAS.resultadoReuniao
    const { count: lancados, error: erroLancados } = await admin
      .from("voto_reuniao_contagem")
      .select("id", { count: "exact", head: true })
      .in("assembleia_id", linhas.map((a) => String(a.id)))
    if (erroLancados && !esquemaAusente(erroLancados)) {
      throw new Error(`Falha ao conferir o resultado das reuniões: ${mensagemErro(erroLancados)}`)
    }
    return (lancados ?? 0) > 0 ? MOTIVO_PERGUNTAS_BLOQUEADAS.resultadoReuniao : null
  }
  const agora = Date.now()
  const comecou = linhas.some(
    (a) => situacaoDaAssembleia(a, termino, agora) !== "antes"
  )
  return comecou ? MOTIVO_PERGUNTAS_BLOQUEADAS.assembleiaIniciada : null
}

/** A coluna de telefone existe? (supabase/aptos-telefone.sql) */
const temTelefone = cacheReact(async (): Promise<boolean> => {
  const admin = await createAdminClient()
  const { error } = await admin.from("voto_assembleias_aptos").select("telefone").limit(1)
  return !error
})

/** Só manda o telefone quando a coluna existe — senão o insert falha inteiro. */
async function telefoneSeExistir(telefone: string | null): Promise<Record<string, unknown>> {
  return (await temTelefone()) ? { telefone } : {}
}

/** Select montado (horários só depois do SQL): o tipo vem solto. */
function linhasBrutas(data: unknown): Record<string, unknown>[] {
  return (data ?? []) as Record<string, unknown>[]
}

/**
 * Assembleias só mudam com pelo menos uma pergunta com opções e enquanto o
 * período da rodada não terminou. `null` = liberado.
 */
export async function validarEdicaoAssembleias(
  rodadaId: string,
  opcoes: { reuniao?: boolean } = {}
): Promise<string | null> {
  const admin = await createAdminClient()
  const { termino } = await periodoDaRodada(rodadaId)
  // Corrigir uma reunião já realizada vale mesmo com o período encerrado
  // (19/12/2026): a janela dela continua tendo de caber na rodada.
  if (!opcoes.reuniao && periodoTerminado(termino)) return MOTIVO_ASSEMBLEIAS_BLOQUEADAS.periodo

  const { data: perguntas, error } = await admin
    .from("voto_assembleias_perguntas")
    .select("id")
    .eq("rod_assembleia_id", rodadaId)
  if (error) {
    throw new Error(`Falha ao conferir as perguntas: ${mensagemErro(error)}`)
  }
  if ((perguntas ?? []).length === 0) {
    return MOTIVO_ASSEMBLEIAS_BLOQUEADAS.semPerguntas
  }
  const { count } = await admin
    .from("voto_opcoes_resposta")
    .select("id", { count: "exact", head: true })
    .in(
      "pergunta_id",
      (perguntas ?? []).map((p) => p.id)
    )
  if ((count ?? 0) === 0) return MOTIVO_ASSEMBLEIAS_BLOQUEADAS.semPerguntas
  return null
}

// ── Perguntas e opções ─────────────────────────────────────────────────────

export async function listarPerguntas(
  rodadaId: string
): Promise<Pergunta[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias_perguntas")
    .select("id, pergunta, ordem")
    .eq("rod_assembleia_id", rodadaId)
    .order("ordem", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
  if (error) throw new Error(`Falha ao listar perguntas: ${mensagemErro(error)}`)
  const perguntaIds = (data ?? []).map((p) => p.id)

  const opcoesPorPergunta = new Map<string, OpcaoResposta[]>()
  const votosPorPergunta = new Map<string, number>()
  const votosPorOpcao = new Map<string, number>()
  if (perguntaIds.length > 0) {
    const [opcoes, votos] = await Promise.all([
      admin
        .from("voto_opcoes_resposta")
        .select("id, opcao_resposta, pergunta_id")
        .in("pergunta_id", perguntaIds)
        .order("created_at", { ascending: true }),
      // Todos os votos (paginado): o PostgREST corta em 1.000 linhas e a
      // contagem por opção parava aí (auditoria de 10/10/2026). Só os
      // válidos: anulado fora e voto em separado só se DEFERIDO — a mesma
      // régua da apuração (16/10/2026).
      Promise.all([
        lerEmLotes<{
          pergunta_id: string | null
          resposta_id: string | null
          em_separado_id: string | null
        }>((de, ate) =>
          admin
            .from("voto_online")
            .select("id, pergunta_id, resposta_id, em_separado_id")
            .in("pergunta_id", perguntaIds)
            .not("valido", "is", false)
            .order("id")
            .range(de, ate)
        ),
        lerEmLotes<{ id: string }>((de, ate) =>
          admin
            .from("voto_em_separado")
            .select("id")
            .eq("rod_assembleia_id", rodadaId)
            .eq("status", "deferido")
            .order("id")
            .range(de, ate)
        ).catch((): { id: string }[] => []),
      ]).then(([lidos, deferidos]) => {
        const valem = new Set(deferidos.map((d) => String(d.id)))
        return lidos.filter((v) => !v.em_separado_id || valem.has(String(v.em_separado_id)))
      }).then(
        (data) => ({ data, error: null as { message: string } | null }),
        (e: unknown) => ({ data: [], error: { message: e instanceof Error ? mensagemErro(e) : "?" } })
      ),
    ])
    if (opcoes.error) {
      throw new Error(`Falha ao listar opções: ${mensagemErro(opcoes.error)}`)
    }
    if (votos.error) {
      throw new Error(`Falha ao contar votos: ${mensagemErro(votos.error)}`)
    }
    for (const v of votos.data ?? []) {
      if (v.pergunta_id) {
        votosPorPergunta.set(
          v.pergunta_id,
          (votosPorPergunta.get(v.pergunta_id) ?? 0) + 1
        )
      }
      if (v.resposta_id) {
        votosPorOpcao.set(
          v.resposta_id,
          (votosPorOpcao.get(v.resposta_id) ?? 0) + 1
        )
      }
    }
    for (const o of opcoes.data ?? []) {
      const lista = opcoesPorPergunta.get(o.pergunta_id) ?? []
      lista.push({
        id: o.id,
        opcao_resposta: o.opcao_resposta,
        votos: votosPorOpcao.get(o.id) ?? 0,
      })
      opcoesPorPergunta.set(o.pergunta_id, lista)
    }
  }

  return (data ?? []).map((p) => ({
    id: p.id,
    pergunta: p.pergunta,
    ordem: p.ordem,
    opcoes: opcoesPorPergunta.get(p.id) ?? [],
    votos: votosPorPergunta.get(p.id) ?? 0,
  }))
}

export async function criarPergunta(dados: {
  rod_assembleia_id: string
  pergunta: string
  ordem: number | null
  /** Opções iniciais (uma por linha do formulário). */
  opcoes: string[]
}): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias_perguntas")
    .insert({
      rod_assembleia_id: dados.rod_assembleia_id,
      pergunta: dados.pergunta,
      ordem: dados.ordem,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error || !data) {
    return { erro: `Falha ao criar a pergunta: ${mensagemErro(error)}` }
  }
  if (dados.opcoes.length > 0) {
    const empId = await tenantAtual()
    const { error: e } = await admin.from("voto_opcoes_resposta").insert(
      dados.opcoes.map((opcao) => ({
        pergunta_id: data.id,
        opcao_resposta: opcao,
        emp_proprietaria_id: empId,
      }))
    )
    if (e) return { erro: `Pergunta criada, mas falhou uma opção: ${mensagemErro(e)}` }
  }
  return {}
}

export async function atualizarPergunta(
  id: string,
  dados: { pergunta: string; ordem: number | null }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_assembleias_perguntas")
    .update({ pergunta: dados.pergunta, ordem: dados.ordem })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao salvar a pergunta: ${mensagemErro(error)}` } : {}
}

/** Bloqueia exclusão quando a pergunta já tem voto registrado. */
export async function excluirPergunta(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { count } = await admin
    .from("voto_online")
    .select("id", { count: "exact", head: true })
    .eq("pergunta_id", id)
  if ((count ?? 0) > 0) {
    return { erro: "Esta pergunta já tem votos — não pode ser excluída." }
  }
  const { error: erroOpcoes } = await admin
    .from("voto_opcoes_resposta")
    .delete()
    .eq("pergunta_id", id)
  if (erroOpcoes) {
    return { erro: `Falha ao excluir as opções: ${mensagemErro(erroOpcoes)}` }
  }
  const { error } = await admin
    .from("voto_assembleias_perguntas")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao excluir a pergunta: ${mensagemErro(error)}` } : {}
}

export async function criarOpcao(dados: {
  pergunta_id: string
  opcao_resposta: string
}): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("voto_opcoes_resposta").insert({
    pergunta_id: dados.pergunta_id,
    opcao_resposta: dados.opcao_resposta,
    emp_proprietaria_id: await tenantAtual(),
  })
  return error ? { erro: `Falha ao criar a opção: ${mensagemErro(error)}` } : {}
}

/** Bloqueia exclusão quando a opção já recebeu voto. */
export async function excluirOpcao(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { count } = await admin
    .from("voto_online")
    .select("id", { count: "exact", head: true })
    .eq("resposta_id", id)
  if ((count ?? 0) > 0) {
    return { erro: "Esta opção já recebeu votos — não pode ser excluída." }
  }
  const { error } = await admin
    .from("voto_opcoes_resposta")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao excluir a opção: ${mensagemErro(error)}` } : {}
}

// ── Assembleias da rodada ──────────────────────────────────────────────────

export async function listarAssembleiasDaRodada(rodadaId: string): Promise<{
  linhas: AssembleiaLinha[]
  /** false = coluna rod_assembleia_id ausente (rodar assembleias.sql). */
  esquemaPronto: boolean
}> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .select(await colunasAssembleia())
    .eq("rod_assembleia_id", rodadaId)
    .order("data_inicio", { ascending: true, nullsFirst: false })
    .order("created_at", { ascending: true })
  if (error) {
    if (esquemaAusente(error)) return { linhas: [], esquemaPronto: false }
    throw new Error(`Falha ao listar assembleias: ${mensagemErro(error)}`)
  }
  // Select montado (horários só depois do SQL): tipo solto de propósito.
  const linhasBrutas = (data ?? []) as unknown as Record<string, unknown>[]
  return {
    esquemaPronto: true,
    linhas: linhasBrutas.map(mapearAssembleia),
  }
}

/** Colunas da AssembleiaLinha (horários e sala só depois dos SQLs deles). */
async function colunasAssembleia(): Promise<string> {
  return (
    "id, nome_assembleia, descricao, online, urnas_de_votacao, voto_em_separado, somente_filiados, data_inicio, data_termino, edital, ata, apuracao_encerrada" +
    (await colunasHorario()) +
    (await colunasSala())
  )
}

function mapearAssembleia(a: Record<string, unknown>): AssembleiaLinha {
  return {
    id: String(a.id),
    nome: (a.nome_assembleia as string | null) ?? null,
    descricao: (a.descricao as string | null) ?? null,
    modalidade: derivarModalidade(a),
    data_inicio: (a.data_inicio as string | null) ?? null,
    data_termino: (a.data_termino as string | null) ?? null,
    hora_inicio: horaCurta(a.hora_inicio as string | null),
    hora_termino: horaCurta(a.hora_termino as string | null),
    voto_em_separado: a.voto_em_separado === true,
    somente_filiados: a.somente_filiados === true,
    edital: (a.edital as string | null) ?? null,
    ata: (a.ata as string | null) ?? null,
    sala_link: (a.sala_link as string | null) ?? null,
    sala_data: (a.sala_data as string | null) ?? null,
    sala_hora: horaCurta(a.sala_hora as string | null),
    apuracao_encerrada: a.apuracao_encerrada === true,
  }
}

/**
 * Uma assembleia pelo id, com ou sem rodada — as do legado (Bubble) ficam
 * ligadas direto à campanha (reorganização de 17/10/2026).
 */
export async function obterAssembleia(id: string): Promise<AssembleiaLinha | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_assembleias")
    .select(await colunasAssembleia())
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return data ? mapearAssembleia(data as unknown as Record<string, unknown>) : null
}

/** Assembleias da campanha que não estão em rodada nenhuma (o legado do Bubble). */
export async function listarAssembleiasSemRodada(campanhaId: string): Promise<AssembleiaLinha[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .select(await colunasAssembleia())
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("campanha_id", campanhaId)
    .is("rod_assembleia_id", null)
    .order("data_inicio", { ascending: false, nullsFirst: false })
  if (error) return []
  return ((data ?? []) as unknown as Record<string, unknown>[]).map(mapearAssembleia)
}

/**
 * Horários só entram na gravação depois do SQL que cria as colunas
 * (supabase/voto-horarios-comprovante.sql) — antes disso o insert/update
 * falharia inteiro por causa de um campo extra.
 */
async function horariosSeExistirem(dados: {
  hora_inicio: string | null
  hora_termino: string | null
}): Promise<Record<string, unknown>> {
  if (!(await colunasHorario())) return {}
  return { hora_inicio: dados.hora_inicio, hora_termino: dados.hora_termino }
}

/** Sala virtual só entra na gravação depois de supabase/votacao-link-unico.sql. */
async function salaSeExistir(dados: {
  sala_link: string | null
  sala_data: string | null
  sala_hora: string | null
}): Promise<Record<string, unknown>> {
  if (!(await colunasSala())) return {}
  return { sala_link: dados.sala_link, sala_data: dados.sala_data, sala_hora: dados.sala_hora }
}

export async function criarAssembleia(dados: {
  rod_assembleia_id: string
  nome: string
  descricao: string | null
  online: boolean
  urnas_de_votacao: boolean
  voto_em_separado: boolean
  /** Pleito INTERNO: só filiados votam, e a carência se aplica. */
  somente_filiados: boolean
  data_inicio: string | null
  data_termino: string | null
  hora_inicio: string | null
  hora_termino: string | null
  sala_link: string | null
  sala_data: string | null
  sala_hora: string | null
}): Promise<{ id?: string; erro?: string }> {
  const semFonte = await semFonteNaRodada(dados.rod_assembleia_id)
  if (semFonte) return { erro: semFonte }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .insert({
      rod_assembleia_id: dados.rod_assembleia_id,
      nome_assembleia: dados.nome,
      descricao: dados.descricao,
      online: dados.online,
      urnas_de_votacao: dados.urnas_de_votacao,
      voto_em_separado: dados.voto_em_separado,
      somente_filiados: dados.somente_filiados,
      data_inicio: dados.data_inicio,
      data_termino: dados.data_termino,
      ...(await horariosSeExistirem(dados)),
      ...(await salaSeExistir(dados)),
      codigo: gerarCodigo(),
      apuracao_encerrada: false,
      contador_votos: 0,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error && esquemaAusente(error)) {
    return {
      // SQL: supabase/assembleias.sql (coluna de vínculo com a rodada).
      erro: "A criação de assembleias ainda não está ativada nesta instalação. Avise o suporte do Confluir.",
    }
  }
  if (error || !data) {
    return { erro: `Falha ao criar a assembleia: ${mensagemErro(error)}` }
  }
  await desmarcarEncerramentoDaRodada(dados.rod_assembleia_id)
  // Publica o evento na agenda do aplicativo (portal do associado).
  await sincronizarAgendaDaAssembleia(data.id)
  return { id: data.id }
}

export async function atualizarAssembleia(
  id: string,
  dados: {
    nome: string
    descricao: string | null
    online: boolean
    urnas_de_votacao: boolean
    voto_em_separado: boolean
    data_inicio: string | null
    data_termino: string | null
    hora_inicio: string | null
    hora_termino: string | null
    sala_link: string | null
    sala_data: string | null
    sala_hora: string | null
    edital?: string
    ata?: string
  }
): Promise<{ erro?: string }> {
  {
    const admin = await createAdminClient()
    const { data: atual } = await admin.from("voto_assembleias").select("rod_assembleia_id").eq("id", id).maybeSingle()
    const semFonte = atual?.rod_assembleia_id ? await semFonteNaRodada(String(atual.rod_assembleia_id)) : null
    if (semFonte) return { erro: semFonte }
  }
  const admin = await createAdminClient()
  const atualizacao: Record<string, unknown> = {
    nome_assembleia: dados.nome,
    descricao: dados.descricao,
    online: dados.online,
    urnas_de_votacao: dados.urnas_de_votacao,
    voto_em_separado: dados.voto_em_separado,
    data_inicio: dados.data_inicio,
    data_termino: dados.data_termino,
    ...(await horariosSeExistirem(dados)),
    ...(await salaSeExistir(dados)),
  }
  if (dados.edital !== undefined) atualizacao.edital = dados.edital
  if (dados.ata !== undefined) atualizacao.ata = dados.ata
  const { error } = await admin
    .from("voto_assembleias")
    .update(atualizacao)
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao salvar a assembleia: ${mensagemErro(error)}` }
  // Mantém o evento da agenda em dia com nome, datas e modalidade.
  await sincronizarAgendaDaAssembleia(id)
  return {}
}

/** Bloqueia exclusão quando a assembleia tem voto vinculado. */
export async function excluirAssembleia(
  id: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const [online, respostas] = await Promise.all([
    admin
      .from("voto_online")
      .select("id", { count: "exact", head: true })
      .eq("assembleia_id", id),
    admin
      .from("voto_votacao_respostas")
      .select("id", { count: "exact", head: true })
      .eq("assembleia_id", id),
  ])
  if ((online.count ?? 0) > 0 || (respostas.count ?? 0) > 0) {
    return { erro: "Esta assembleia já tem votos — não pode ser excluída." }
  }
  // Tira o evento da agenda antes de remover a assembleia.
  await removerAgendaDaAssembleia(id)
  const { error } = await admin
    .from("voto_assembleias")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error
    ? { erro: `Falha ao excluir a assembleia: ${mensagemErro(error)}` }
    : {}
}

// ── Janela em curso: travas de edição e prorrogação ────────────────────────

export type SituacaoAssembleia = {
  situacao: SituacaoJanela
  modalidade: Modalidade
  rodadaId: string | null
  terminoDaRodada: string | null
  apuracaoEncerrada: boolean
  data_inicio: string | null
  hora_inicio: string | null
  data_termino: string | null
  hora_termino: string | null
}

/**
 * Em que pé está a janela da assembleia (antes / aberta / encerrada). Regra do
 * usuário (09/10/2026): depois do início, a assembleia não se edita nem se
 * exclui — só o término pode ser prorrogado.
 */
export async function situacaoAssembleiaPorId(
  id: string
): Promise<SituacaoAssembleia | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("voto_assembleias")
    .select(
      "id, rod_assembleia_id, apuracao_encerrada, data_inicio, data_termino, online, urnas_de_votacao" +
        (await colunasHorario())
    )
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error || !data) return null
  const a = data as unknown as Record<string, unknown>
  const rodadaId = (a.rod_assembleia_id as string | null) ?? null
  const { termino } = rodadaId
    ? await periodoDaRodada(rodadaId)
    : { termino: null }
  return {
    situacao: situacaoDaAssembleia(a, termino),
    modalidade: derivarModalidade(a),
    rodadaId,
    terminoDaRodada: termino,
    apuracaoEncerrada: a.apuracao_encerrada === true,
    data_inicio: (a.data_inicio as string | null) ?? null,
    hora_inicio: horaCurta(a.hora_inicio as string | null),
    data_termino: (a.data_termino as string | null) ?? null,
    hora_termino: horaCurta(a.hora_termino as string | null),
  }
}

export const MOTIVO_ASSEMBLEIA_INICIADA =
  "A assembleia já começou — não pode mais ser editada nem excluída. Para estender o prazo, use Prorrogar."

/**
 * Prorroga o TÉRMINO da assembleia (data + hora) — a única mudança permitida
 * depois do início. O novo término precisa ser posterior ao atual e ao
 * momento presente, no máximo PRORROGACAO_MAX_DIAS além dele, e cada
 * assembleia aceita até PRORROGACOES_MAX prorrogações, sempre com motivo (R-5).
 * Se passar do término da rodada, a rodada é estendida junto: a janela da
 * assembleia tem de caber nela (regra de 23/09). Quem estende a rodada e grava
 * a prorrogação no livro da apuração é o banco (trigger
 * voto_assembleias_apuracao_janela), na mesma instrução: aqui só se confere
 * antes, para dar a mensagem certa.
 */
export async function prorrogarAssembleia(
  id: string,
  novo: { data_termino: string; hora_termino: string | null; motivo: string }
): Promise<{ erro?: string; rodadaEstendida?: boolean }> {
  const motivo = novo.motivo.trim()
  if (motivo.length < MOTIVO_PRORROGACAO_MIN) {
    return { erro: `Informe o motivo da prorrogação (ao menos ${MOTIVO_PRORROGACAO_MIN} caracteres).` }
  }
  const atual = await situacaoAssembleiaPorId(id)
  if (!atual) return { erro: "Assembleia não encontrada." }
  if (atual.situacao === "antes") {
    return {
      erro: "A assembleia ainda não começou — altere o término pela edição.",
    }
  }
  if (atual.apuracaoEncerrada) {
    return {
      erro: "A apuração desta assembleia já foi encerrada. Reabra a apuração antes de prorrogar.",
    }
  }

  const fimNovo = janelaAssembleia({
    data_inicio: atual.data_inicio,
    hora_inicio: atual.hora_inicio,
    data_termino: novo.data_termino,
    hora_termino: novo.hora_termino,
  }).termino
  if (fimNovo === null) return { erro: "Informe a nova data de término." }
  const fimAtual = janelaDaAssembleia(atual, atual.terminoDaRodada).termino
  if (fimAtual !== null && fimNovo <= fimAtual) {
    return { erro: "O novo término precisa ser depois do término atual." }
  }
  if (fimNovo <= Date.now()) {
    return { erro: "O novo término precisa ser no futuro." }
  }
  const DIA_MS = 24 * 60 * 60 * 1000
  if (fimAtual !== null && fimNovo > Math.max(fimAtual, Date.now()) + PRORROGACAO_MAX_DIAS * DIA_MS) {
    return { erro: `Cada prorrogação estende no máximo ${PRORROGACAO_MAX_DIAS} dias além do término atual.` }
  }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { count: feitas } = await admin
    .from("voto_apuracao_eventos")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("assembleia_id", id)
    .eq("tipo", "prorrogacao")
  if ((feitas ?? 0) >= PRORROGACOES_MAX) {
    return { erro: `Esta assembleia já foi prorrogada ${PRORROGACOES_MAX} vezes, o limite.` }
  }
  const { usuarioIdAtual } = await import("@/lib/sessao-atual")
  const usuarioId = await usuarioIdAtual()
  if (!usuarioId) return { erro: "Sessão sem usuário: entre de novo para prorrogar." }

  const rodadaEstendida = Boolean(
    atual.rodadaId &&
      atual.terminoDaRodada &&
      novo.data_termino > atual.terminoDaRodada.slice(0, 10)
  )
  const { error } = await admin
    .from("voto_assembleias")
    .update({
      data_termino: novo.data_termino,
      ...((await colunasHorario()) ? { hora_termino: novo.hora_termino } : {}),
      apuracao_motivo: motivo.slice(0, 2000),
      apuracao_por: usuarioId,
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
  // As recusas do trigger já vêm em português (limite, término, apuração).
  if (error) return { erro: error.code === "23514" ? mensagemErro(error) : `Falha ao prorrogar a assembleia: ${mensagemErro(error)}` }
  await sincronizarAgendaDaAssembleia(id)
  return { rodadaEstendida }
}

/**
 * Grava só a ata — a assembleia que já começou não se edita, mas a ata
 * costuma chegar depois dela (pedido do usuário, 09/10/2026).
 */
export async function gravarAtaDaAssembleia(
  id: string,
  caminho: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_assembleias")
    .update({ ata: caminho })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao gravar a ata: ${mensagemErro(error)}` } : {}
}

// ── Sincronização com a agenda (portal do associado) ───────────────────────

/**
 * Publica ou atualiza a assembleia como um evento na `agenda` com
 * `aplicativo = true`, para que os associados vejam no portal. Assembleia
 * sem data de início não vira evento (e sai da agenda se já estava lá).
 * Tolerante à coluna `agenda.assembleia_id` ausente (supabase/assembleias.sql
 * ainda não rodado) — nesse caso apenas não sincroniza.
 */
export async function sincronizarAgendaDaAssembleia(
  assembleiaId: string
): Promise<void> {
  const admin = await createAdminClient()

  const { data: bruta, error: erroA } = await admin
    .from("voto_assembleias")
    .select(
      "id, nome_assembleia, descricao, data_inicio, data_termino, online, urnas_de_votacao, rod_assembleia_id, empresa_id" +
        (await colunasHorario())
    )
    .eq("id", assembleiaId)
    .maybeSingle()
  if (erroA || !bruta) return
  const a = bruta as unknown as {
    id: string
    nome_assembleia: string | null
    descricao: string | null
    data_inicio: string | null
    data_termino: string | null
    online: boolean | null
    urnas_de_votacao: boolean | null
    rod_assembleia_id: string | null
    empresa_id: string | null
    hora_inicio?: string | null
    hora_termino?: string | null
  }

  // Localiza um evento já vinculado a esta assembleia.
  const { data: existente, error: erroBusca } = await admin
    .from("agenda")
    .select("id")
    .eq("assembleia_id", assembleiaId)
    .maybeSingle()
  if (erroBusca) {
    // Coluna ainda não existe: silencioso até rodar o SQL.
    if (esquemaAusente(erroBusca)) return
    throw new Error(`Falha ao sincronizar a agenda: ${mensagemErro(erroBusca)}`)
  }

  // Sem data de início não há evento a exibir.
  if (!a.data_inicio) {
    if (existente) {
      await admin.from("agenda").delete().eq("id", existente.id)
    }
    return
  }

  const modalidade = derivarModalidade(a)
  const [tituloBase, campanhaTema] = await tituloDaAssembleia(a)
  const detalhes = [
    `Modalidade: ${ROTULOS_MODALIDADE[modalidade]}.`,
    campanhaTema ? `Campanha: ${campanhaTema}.` : null,
    a.descricao?.trim() || null,
  ]
    .filter(Boolean)
    .join(" ")

  // Com hora, o compromisso mostra das HH:mm às HH:mm (pedido de 09/10);
  // sem hora, datas puras viram meio-dia local (dia todo) para não
  // deslizarem de dia por fuso.
  const horaIni = a.hora_inicio?.slice(0, 5) || null
  const horaFim = a.hora_termino?.slice(0, 5) || null
  const comHora = Boolean(horaIni)
  const linha = {
    atividade: tituloBase,
    informacoes_gerais: detalhes || null,
    inicio: `${a.data_inicio}T${horaIni ?? "12:00"}:00-03:00`,
    termino: comHora
      ? horaFim
        ? `${a.data_termino ?? a.data_inicio}T${horaFim}:00-03:00`
        : null
      : a.data_termino
        ? `${a.data_termino}T12:00:00-03:00`
        : null,
    dia_todo: !comHora,
    aplicativo: true,
    tipo: "Atividade sindical",
    assembleia_id: assembleiaId,
    emp_proprietaria_id: await tenantAtual(),
  }

  const res = existente
    ? await admin.from("agenda").update(linha).eq("id", existente.id)
    : await admin.from("agenda").insert(linha)
  if (res.error && !esquemaAusente(res.error)) {
    throw new Error(`Falha ao sincronizar a agenda: ${mensagemErro(res.error)}`)
  }
}

/**
 * Título do evento — "Assembleia da [EMPREGADOR]: [NOME DA ASSEMBLEIA]" — e
 * o tema da campanha (para o corpo do evento). O empregador é o da própria
 * assembleia, senão o da rodada, senão as fontes pagadoras da campanha.
 */
async function tituloDaAssembleia(a: {
  nome_assembleia: string | null
  rod_assembleia_id: string | null
  empresa_id: string | null
}): Promise<[string, string | null]> {
  const admin = await createAdminClient()
  let campanhaTema: string | null = null
  let campanhaId: string | null = null
  let rodadaNome: string | null = null
  let rodadaEmpresa: string | null = null
  if (a.rod_assembleia_id) {
    const { data: r } = await admin
      .from("voto_rod_assembleias")
      .select("nome_assembleia, empresa_id, campanha_id, campanha:campanha_id (tema)")
      .eq("id", a.rod_assembleia_id)
      .maybeSingle()
    rodadaNome = r?.nome_assembleia ?? null
    rodadaEmpresa = (r?.empresa_id as string | null) ?? null
    campanhaId = (r?.campanha_id as string | null) ?? null
    const campanha = r?.campanha as unknown as { tema: string | null } | null
    campanhaTema = campanha?.tema ?? null
  }

  let empresaIds = [a.empresa_id ?? rodadaEmpresa].filter((v): v is string => Boolean(v))
  if (empresaIds.length === 0 && campanhaId) {
    const { data: fontes } = await admin
      .from("voto_campanha_fontes")
      .select("empresa_id")
      .eq("campanha_id", campanhaId)
    empresaIds = (fontes ?? [])
      .map((f) => f.empresa_id as string | null)
      .filter((v): v is string => Boolean(v))
  }
  let empregador: string | null = null
  if (empresaIds.length > 0) {
    const { data: empresas } = await admin
      .from("empresa")
      .select("nome_fantasia, nome_razao")
      .in("id", [...new Set(empresaIds)])
    const nomes = (empresas ?? [])
      .map((e) => (e.nome_fantasia as string | null)?.trim() || (e.nome_razao as string | null)?.trim())
      .filter((n): n is string => Boolean(n))
      .sort((x, y) => x.localeCompare(y, "pt-BR"))
    empregador = nomes.length > 0 ? nomes.join(" / ") : null
  }

  const base =
    a.nome_assembleia?.trim() ||
    rodadaNome?.trim() ||
    campanhaTema?.trim() ||
    "Assembleia"
  return [empregador ? `Assembleia da ${empregador}: ${base}` : `Assembleia: ${base}`, campanhaTema]
}

/** Remove o evento da agenda vinculado a uma assembleia (tolerante). */
export async function removerAgendaDaAssembleia(
  assembleiaId: string
): Promise<void> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("agenda")
    .delete()
    .eq("assembleia_id", assembleiaId)
  if (error && !esquemaAusente(error)) {
    throw new Error(`Falha ao remover o evento da agenda: ${mensagemErro(error)}`)
  }
}

// ── Aptos a votar ──────────────────────────────────────────────────────────

const APTOS_POR_PAGINA = 50

/** Filtros da lista de aptos (a tela e a extração usam os mesmos). */
export type FiltrosAptos = {
  busca?: string
  /** "sim" = já votou (hora_voto preenchida); "nao" = ainda não votou. */
  votou?: "sim" | "nao"
  /** Situação do link pessoal; "sem_link" = ainda não votou e sem link (pendente, sem e-mail ou falha). */
  link?: FiltroLinkApto
}

/**
 * A consulta dos aptos da rodada com os filtros da tela — a mesma para a
 * lista paginada e para a extração (09/11/2026).
 */
function consultaAptos(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  rodadaId: string,
  filtros: FiltrosAptos,
  contar = false
) {
  let q = admin
    .from("voto_assembleias_aptos")
    // "*": as colunas do conflito (supabase/aptos-primeiro-acesso.sql) podem
    // ainda não existir.
    .select("*", contar ? { count: "exact" } : undefined)
    .eq("rod_assembleia_id", rodadaId)
  if (filtros.busca?.trim()) {
    const termo = filtros.busca.trim()
    const digitos = termo.replace(/\D/g, "")
    const soNumerico = digitos.length >= 3 && /^[\d.\-\s/]+$/.test(termo)
    if (soNumerico) {
      q = q.or(`cpf.like.%${digitos}%,matricula.like.%${digitos}%`)
    } else {
      // tokens (AND) na coluna normalizada — sem acento e fora de ordem
      for (const palavra of semAcento(termo).split(/\s+/).filter(Boolean)) {
        q = q.ilike(
          "nome_completo_norm",
          `%${palavra.replace(/[%_\\]/g, "\\$&")}%`
        )
      }
    }
  }
  if (filtros.votou === "sim") q = q.not("hora_voto", "is", null)
  if (filtros.votou === "nao") q = q.is("hora_voto", null)
  if (filtros.link === "sem_link") {
    q = q
      .is("hora_voto", null)
      .is("presenca_em", null)
      // Quem já recebeu o link uma vez e só voltou para a fila num reenvio
      // continua com um link que vale — não é "sem link" (22/10/2026).
      .or("and(aviso_email_em.is.null,aviso_primeiro_em.is.null),aviso_email_erro.in.(sem_email,falha,rejeitado)")
  } else if (filtros.link === "falha") {
    // Falha do provedor ou rejeição definitiva do endereço (webhook da Brevo, 22/10/2026).
    q = q.in("aviso_email_erro", ["falha", "rejeitado"])
  } else if (filtros.link) {
    q = q.eq("aviso_email_erro", filtros.link)
  }

  return q
}

function linhaApto(a: Record<string, unknown>): AptoLinha {
  return {
      id: String(a.id),
      cpf: (a.cpf as string | null) ?? null,
      nome_completo: (a.nome_completo as string | null) ?? null,
      matricula: (a.matricula as string | null) ?? null,
      email_corporativo: (a.email_corporativo as string | null) ?? null,
      telefone: (a.telefone as string | null) ?? null,
      hora_voto: (a.hora_voto as string | null) ?? null,
      cpf_conflito: (a.cpf_conflito as string | null) ?? null,
      conflito_motivo: (a.conflito_motivo as string | null) ?? null,
      cadastro_canal: (a.cadastro_canal as string | null) ?? null,
      email_contato: (a.email_contato as string | null) ?? null,
      aviso_email_em: (a.aviso_email_em as string | null) ?? null,
      aviso_email_erro: (a.aviso_email_erro as string | null) ?? null,
      aviso_primeiro_em: (a.aviso_primeiro_em as string | null) ?? null,
  }
}

export async function listarAptos(
  rodadaId: string,
  filtros: FiltrosAptos & {
    pagina?: number
    porPagina?: number
  }
): Promise<{
  linhas: AptoLinha[]
  total: number
  pagina: number
  totalPaginas: number
}> {
  const admin = await createAdminClient()
  const pagina = filtros.pagina && filtros.pagina > 0 ? filtros.pagina : 1
  const porPagina =
    filtros.porPagina && filtros.porPagina > 0
      ? filtros.porPagina
      : APTOS_POR_PAGINA

  const de = (pagina - 1) * porPagina
  const { data, error, count } = await consultaAptos(admin, rodadaId, filtros, true)
    .order("nome_completo", { ascending: true, nullsFirst: false })
    .range(de, de + porPagina - 1)
  if (error) throw new Error(`Falha ao listar aptos: ${mensagemErro(error)}`)

  const linhas = ((data ?? []) as Record<string, unknown>[]).map(linhaApto)
  const cadastro = (await abreCadastroAgora()) ? await cadastroDosCpfs(linhas.map((l) => l.cpf)) : new Map<string, string>()
  return {
    linhas: linhas.map((l) => ({ ...l, filiadoId: l.cpf ? (cadastro.get(l.cpf) ?? null) : null })),
    total: count ?? 0,
    pagina,
    totalPaginas: Math.max(1, Math.ceil((count ?? 0) / porPagina)),
  }
}

/** Apto na extração: a linha da lista e o canal do voto. */
export type AptoExtracao = AptoLinha & {
  /** online | urna_digital | urna_fisica (o comprovante de participação). */
  canal: string | null
  presenca_em: string | null
}

/**
 * TODOS os aptos da rodada com os filtros da tela, para a extração (planilha
 * e PDF, 09/11/2026). Em lotes de 1.000 — o PostgREST não devolve mais que
 * isso de uma vez —, em ordem de nome e id (estável entre os lotes).
 */
export async function todosAptos(rodadaId: string, filtros: FiltrosAptos): Promise<AptoExtracao[]> {
  const admin = await createAdminClient()
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    consultaAptos(admin, rodadaId, filtros)
      .order("nome_completo", { ascending: true, nullsFirst: false })
      .order("id")
      .range(de, ate)
  )
  return linhas.map((a) => ({
    ...linhaApto(a),
    canal: (a.comprovante_canal as string | null) ?? null,
    presenca_em: (a.presenca_em as string | null) ?? null,
  }))
}

/** Contagem de votantes e ausentes na rodada (para os filtros/indicador). */
export async function contarAptosPorVoto(
  rodadaId: string
): Promise<{ total: number; votaram: number; ausentes: number }> {
  const admin = await createAdminClient()
  const [total, votaram] = await Promise.all([
    admin
      .from("voto_assembleias_aptos")
      .select("id", { count: "exact", head: true })
      .eq("rod_assembleia_id", rodadaId),
    admin
      .from("voto_assembleias_aptos")
      .select("id", { count: "exact", head: true })
      .eq("rod_assembleia_id", rodadaId)
      .not("hora_voto", "is", null),
  ])
  const t = total.count ?? 0
  const v = votaram.count ?? 0
  return { total: t, votaram: v, ausentes: t - v }
}

/** Outro eleitor da mesma rodada com o mesmo CPF ou e-mail? Devolve o aviso. */
async function aptoRepetido(
  rodadaId: string,
  cpf: string | null,
  email: string | null,
  ignorarId: string | null
): Promise<string | null> {
  const admin = await createAdminClient()
  const procurar = async (coluna: "cpf" | "email_corporativo", valor: string) => {
    let q = admin
      .from("voto_assembleias_aptos")
      .select("id")
      .eq("rod_assembleia_id", rodadaId)
      .ilike(coluna, valor)
    if (ignorarId) q = q.neq("id", ignorarId)
    const { data } = await q.limit(1).maybeSingle()
    return Boolean(data)
  }
  if (cpf && (await procurar("cpf", cpf))) return "Já há outro eleitor com este CPF nesta rodada."
  if (email && (await procurar("email_corporativo", email.trim().toLowerCase()))) {
    return "Já há outro eleitor com este e-mail nesta rodada."
  }
  return null
}

/**
 * Cadastra um único eleitor na rodada. O CPF é OPCIONAL (as empregadoras não
 * enviam — LGPD): quando vem, é único na rodada; sem ele, o e-mail corporativo
 * é que não pode repetir, porque é por ele que a pessoa entra para votar.
 */
export async function cadastrarApto(
  rodadaId: string,
  dados: {
    cpf: string | null
    nome_completo: string | null
    matricula: string | null
    email: string | null
    telefone?: string | null
  }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const repetido = await aptoRepetido(rodadaId, dados.cpf, dados.email, null)
  if (repetido) return { erro: repetido }
  const { error } = await admin.from("voto_assembleias_aptos").insert({
    rod_assembleia_id: rodadaId,
    cpf: dados.cpf,
    nome_completo: dados.nome_completo,
    matricula: dados.matricula,
    email_corporativo: dados.email,
    ...(await telefoneSeExistir(dados.telefone ?? null)),
    emp_proprietaria_id: await tenantAtual(),
  })
  return error ? { erro: `Falha ao cadastrar o eleitor: ${mensagemErro(error)}` } : {}
}

/** Edita os dados de um eleitor da lista (CPF continua único na rodada). */
export async function atualizarApto(
  id: string,
  dados: {
    cpf: string | null
    nome_completo: string | null
    matricula: string | null
    email: string | null
    telefone?: string | null
  }
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data: atual } = await admin
    .from("voto_assembleias_aptos")
    .select("rod_assembleia_id")
    .eq("id", id)
    .maybeSingle()
  if (!atual) return { erro: "Eleitor não encontrado." }

  const repetido = await aptoRepetido(String(atual.rod_assembleia_id), dados.cpf, dados.email, id)
  if (repetido) return { erro: repetido }

  const { error } = await admin
    .from("voto_assembleias_aptos")
    .update({
      cpf: dados.cpf,
      nome_completo: dados.nome_completo,
      matricula: dados.matricula,
      email_corporativo: dados.email,
      ...(await telefoneSeExistir(dados.telefone ?? null)),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao salvar o eleitor: ${mensagemErro(error)}` } : {}
}

export type ResultadoImportacaoAptos = {
  totalLinhas: number
  inseridos: number
  ignorados: number
  erros: { linha: number; motivo: string }[]
}

/** Insere aptos na rodada; CPF repetido na mesma rodada é ignorado. */
export async function importarAptos(
  rodadaId: string,
  linhas: {
    linha: number
    /** Pode ser null: a empresa nem sempre envia o CPF dos aptos. */
    cpf: string | null
    nome_completo: string | null
    matricula: string | null
    email: string | null
    telefone?: string | null
  }[]
): Promise<{ resultado?: ResultadoImportacaoAptos; erro?: string }> {
  const admin = await createAdminClient()

  // Todos os aptos da rodada (paginado): com mais de 1.000 aptos, o corte do
  // PostgREST deixava gente de fora e a reimportação duplicava.
  type Existente = { cpf: string | null; email_corporativo: string | null; nome_completo: string | null }
  let existentes: Existente[]
  try {
    existentes = await lerEmLotes<Existente>((de, ate) =>
      admin
        .from("voto_assembleias_aptos")
        .select("id, cpf, email_corporativo, nome_completo")
        .eq("rod_assembleia_id", rodadaId)
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    return { erro: `Falha ao conferir aptos existentes: ${e instanceof Error ? mensagemErro(e) : "?"}` }
  }
  const jaAptos = new Set(existentes.map((a) => a.cpf).filter((c): c is string => Boolean(c)))
  // Sem CPF, o par e-mail + nome identifica a pessoa (fase 2, 16/10/2026): a
  // lista da SLB veio com 11 pessoas repetidas assim.
  const chaveEmailNome = (email: string | null, nome: string | null) => {
    const e = email?.trim().toLowerCase()
    const n = semAcento(nome ?? "").toUpperCase().replace(/\s+/g, " ").trim()
    return e && n ? `${e}|${n}` : null
  }
  const jaPorEmailNome = new Set(
    existentes.map((a) => chaveEmailNome(a.email_corporativo, a.nome_completo)).filter((k): k is string => Boolean(k))
  )

  const resultado: ResultadoImportacaoAptos = {
    totalLinhas: linhas.length,
    inseridos: 0,
    ignorados: 0,
    erros: [],
  }
  const inserir: Record<string, unknown>[] = []
  const vistosNoArquivo = new Set<string>()
  for (const l of linhas) {
    // Com CPF, o CPF decide; sem CPF, o par e-mail + nome (sem os dois, a
    // linha entra e a conciliação da filiação coletiva resolve depois).
    const chave = chaveEmailNome(l.email, l.nome_completo)
    if (l.cpf && (jaAptos.has(l.cpf) || vistosNoArquivo.has(l.cpf))) {
      resultado.ignorados++
      continue
    }
    if (!l.cpf && chave && (jaPorEmailNome.has(chave) || vistosNoArquivo.has(chave))) {
      resultado.ignorados++
      continue
    }
    if (l.cpf) vistosNoArquivo.add(l.cpf)
    if (chave) vistosNoArquivo.add(chave)
    inserir.push({
      rod_assembleia_id: rodadaId,
      cpf: l.cpf,
      nome_completo: l.nome_completo,
      matricula: l.matricula,
      email_corporativo: l.email,
      ...(await telefoneSeExistir(l.telefone ?? null)),
      emp_proprietaria_id: await tenantAtual(),
    })
  }

  for (let i = 0; i < inserir.length; i += 500) {
    const lote = inserir.slice(i, i + 500)
    const { error } = await admin.from("voto_assembleias_aptos").insert(lote)
    if (error) {
      return {
        erro: `Falha ao inserir aptos (a partir da posição ${i + 1}): ${mensagemErro(error)}`,
      }
    }
    resultado.inseridos += lote.length
  }
  return { resultado }
}

/** Bloqueia remoção quando o apto já votou (hora_voto registrada). */
export async function removerApto(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("voto_assembleias_aptos")
    .select("hora_voto")
    .eq("id", id)
    .maybeSingle()
  if (data?.hora_voto) {
    return { erro: "Este apto já votou — não pode ser removido da lista." }
  }
  const { error } = await admin
    .from("voto_assembleias_aptos")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Falha ao remover o apto: ${mensagemErro(error)}` } : {}
}

/**
 * Exclusão em massa de aptos da rodada (16/10/2026): os marcados ou todos.
 * Só sai quem ainda NÃO votou e não teve presença registrada numa urna —
 * esses ficam, e a contagem volta para a tela. Sempre restrito à rodada.
 */
export async function removerAptosEmMassa(
  rodadaId: string,
  alvo: { ids: string[] } | { todos: true }
): Promise<{ removidos: number; mantidos: number; erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  type Linha = { id: string; hora_voto: string | null; presenca_em?: string | null }

  // Quem está na rodada (paginado: rodadas passam de 1.000 aptos). Antes do
  // SQL dos mesários a coluna presenca_em não existe — cai para só o voto.
  const ler = (colunas: string) =>
    "todos" in alvo
      ? lerEmLotes<Linha>((de, ate) =>
          admin
            .from("voto_assembleias_aptos")
            .select(colunas)
            .eq("emp_proprietaria_id", emp)
            .eq("rod_assembleia_id", rodadaId)
            .order("id")
            .range(de, ate)
        )
      : lerEmLotesPorIds<Linha>(alvo.ids, (fatia, de, ate) =>
          admin
            .from("voto_assembleias_aptos")
            .select(colunas)
            .eq("emp_proprietaria_id", emp)
            .eq("rod_assembleia_id", rodadaId)
            .in("id", fatia)
            .order("id")
            .range(de, ate)
        )
  let linhas: Linha[]
  try {
    linhas = await ler("id, hora_voto, presenca_em")
  } catch (e) {
    if (!esquemaAusente(e as { code?: string })) {
      return { removidos: 0, mantidos: 0, erro: `Falha ao ler os aptos: ${e instanceof Error ? mensagemErro(e) : "?"}` }
    }
    linhas = await ler("id, hora_voto")
  }

  const podem = linhas.filter((l) => !l.hora_voto && !l.presenca_em).map((l) => l.id)
  let mantidos = linhas.length - podem.length
  let removidos = 0
  for (let i = 0; i < podem.length; i += 200) {
    const fatia = podem.slice(i, i + 200)
    // hora_voto nulo de novo no delete: quem votar no meio do caminho fica.
    const { count, error } = await admin
      .from("voto_assembleias_aptos")
      .delete({ count: "exact" })
      .eq("emp_proprietaria_id", emp)
      .eq("rod_assembleia_id", rodadaId)
      .is("hora_voto", null)
      .in("id", fatia)
    if (!error) {
      removidos += count ?? 0
      mantidos += fatia.length - (count ?? 0)
      continue
    }
    // Algum apto da fatia está preso a outro registro (ex.: terminal de urna
    // que o liberou): tenta um a um e mantém só os presos.
    for (const id of fatia) {
      const r = await admin
        .from("voto_assembleias_aptos")
        .delete({ count: "exact" })
        .eq("emp_proprietaria_id", emp)
        .eq("id", id)
        .is("hora_voto", null)
      if (r.error || !r.count) mantidos++
      else removidos++
    }
  }
  return { removidos, mantidos }
}

// ── Arquivos (bucket 'assembleias') ────────────────────────────────────────

/** URL assinada (1h); caminhos http(s) legados do Bubble passam direto. */
export async function urlArquivoAssembleias(
  caminho: string | null
): Promise<string | null> {
  if (!caminho) return null
  if (/^(https?:)?\/\//.test(caminho)) {
    return caminho.startsWith("//") ? `https:${caminho}` : caminho
  }
  const admin = await createAdminClient()
  const { data } = await admin.storage
    .from("assembleias")
    .createSignedUrl(caminho, 3600)
  return data?.signedUrl ?? null
}

const TIPOS_ARQUIVO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
}

/** Sobe PDF ou imagem no bucket 'assembleias' e devolve o caminho gravável. */
export async function subirArquivoAssembleias(
  prefixo: string,
  arquivo: File
): Promise<{ caminho?: string; erro?: string }> {
  const extensao = TIPOS_ARQUIVO[arquivo.type]
  if (!extensao) {
    return { erro: "O arquivo deve ser PDF ou imagem (PNG, JPG, WEBP)." }
  }
  if (arquivo.size > 10 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 10 MB." }
  }
  const caminho = `${prefixo}/${Date.now()}.${extensao}`
  const admin = await createAdminClient()
  const { error } = await admin.storage
    .from("assembleias")
    .upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { erro: `Falha ao subir o arquivo: ${mensagemErro(error)}` }
  return { caminho }
}

// ── Apuração / fechamento de uma assembleia ────────────────────────────────
//
// O voto individual (online/urna) vive em `voto_online` (secreto — eleitor_id
// nulo nos votos novos). A apuração conta por opção, o gestor confirma o
// resultado agregado (aprovado/reprovado/branco/abstenção) e ENCERRA — o que
// libera o resultado FINAL para o filiado em "Minhas votações".

export type ApuracaoOpcao = { id: string; texto: string | null; votos: number }
export type ApuracaoPergunta = {
  id: string
  pergunta: string | null
  ordem: number | null
  opcoes: ApuracaoOpcao[]
  /** Votos em branco (sem marcação) e nulos (marcação inválida) — presencial. */
  branco: number
  nulo: number
  totalVotos: number
}
export type ApuracaoAssembleia = {
  id: string
  nome: string | null
  modalidade: Modalidade
  online: boolean
  apuracaoEncerrada: boolean
  /**
   * A apuração só fica disponível DEPOIS do término da ASSEMBLEIA (regra de
   * 09/10/2026; antes era o da rodada, desde 29/08) — nada de resultado
   * parcial. Antes disso a contagem por opção nem é lida do banco
   * (`perguntas` vem zerada); só o comparecimento (aptos/votantes) aparece.
   */
  apuracaoDisponivel: boolean
  rodadaTermino: string | null
  /** Fim da janela da assembleia (ISO); sem término próprio, o da rodada. */
  fimDaJanela: string | null
  rodadaId: string | null
  aptos: number
  votantes: number
  perguntas: ApuracaoPergunta[]
  /**
   * Reunião de trabalhadores (19/12/2026): o resultado é lançado pela equipe
   * a partir da ata. Nulo nas outras modalidades.
   */
  reuniao: {
    presentes: number | null
    /** Já há votos lançados (alguma linha em voto_reuniao_contagem). */
    lancado: boolean
    temAta: boolean
  } | null
}

export async function dadosApuracao(
  assembleiaId: string
): Promise<ApuracaoAssembleia | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("voto_assembleias")
    .select(
      "id, nome_assembleia, online, urnas_de_votacao, apuracao_encerrada, rod_assembleia_id, data_inicio, data_termino, ata, reuniao_presentes" +
        (await colunasHorario())
    )
    .eq("id", assembleiaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!data) return null
  // Select montado (horários só depois do SQL): tipo solto de propósito.
  const a = data as unknown as {
    id: string
    nome_assembleia: string | null
    online: boolean | null
    urnas_de_votacao: boolean | null
    apuracao_encerrada: boolean | null
    rod_assembleia_id: string | null
    data_inicio: string | null
    data_termino: string | null
    hora_inicio?: string | null
    hora_termino?: string | null
    ata: string | null
    reuniao_presentes: number | null
  }
  const rodId = a.rod_assembleia_id ? String(a.rod_assembleia_id) : null
  const ehReuniao = derivarModalidade(a) === "reuniao"

  // Término da assembleia (ou, sem término próprio, da rodada) → só depois
  // dele a contagem individual fica disponível.
  const { data: rod } = rodId
    ? await admin
        .from("voto_rod_assembleias")
        .select("termino")
        .eq("id", rodId)
        .eq("emp_proprietaria_id", emp)
        .maybeSingle()
    : { data: null }
  const rodadaTermino = rod?.termino ? String(rod.termino) : null
  // Reunião de trabalhadores: não há cédula no sistema a proteger; o
  // resultado vem da ata e pode ser lançado assim que a reunião começa.
  const situacao = situacaoDaAssembleia(a, rodadaTermino)
  const apuracaoDisponivel =
    a.apuracao_encerrada === true ||
    situacao === "encerrada" ||
    (ehReuniao && situacao !== "antes")
  const fimDaJanela = janelaDaAssembleia(a, rodadaTermino).termino

  const { data: perguntas } = rodId
    ? await admin
        .from("voto_assembleias_perguntas")
        .select("id, pergunta, ordem")
        .eq("rod_assembleia_id", rodId)
        .order("ordem", { ascending: true, nullsFirst: false })
    : { data: [] }
  const pIds = (perguntas ?? []).map((p) => p.id)

  const opcoesPorPergunta = new Map<string, ApuracaoOpcao[]>()
  if (pIds.length) {
    const { data: opcoes } = await admin
      .from("voto_opcoes_resposta")
      .select("id, opcao_resposta, pergunta_id")
      .in("pergunta_id", pIds)
      .order("created_at", { ascending: true })
    for (const o of opcoes ?? []) {
      const l = opcoesPorPergunta.get(String(o.pergunta_id)) ?? []
      l.push({ id: String(o.id), texto: o.opcao_resposta, votos: 0 })
      opcoesPorPergunta.set(String(o.pergunta_id), l)
    }
  }

  // A contagem por opção só é lida depois do término — antes disso nem sai do
  // banco, para não vazar resultado parcial nem para o operador da apuração.
  // Votos EM SEPARADO só entram na conta se o cadastro foi DEFERIDO.
  const votosPorOpcao = new Map<string, number>()
  if (apuracaoDisponivel) {
    // TODOS os votos (paginado): sem isto a contagem parava em 1.000 votos e
    // o encerramento gravava esse número como resultado final (10/10/2026).
    const votos = await lerEmLotes<{ resposta_id: string | null; em_separado_id: string | null }>(
      (de, ate) =>
        admin
          .from("voto_online")
          .select("id, resposta_id, em_separado_id")
          .eq("emp_proprietaria_id", emp)
          .eq("assembleia_id", assembleiaId)
          .not("valido", "is", false)
          .order("id")
          .range(de, ate)
    )
    const emSepIds = [
      ...new Set(
        votos
          .map((v) => (v.em_separado_id ? String(v.em_separado_id) : null))
          .filter(Boolean) as string[]
      ),
    ]
    const statusPorId = new Map<string, string>()
    for (let de = 0; de < emSepIds.length; de += 200) {
      const { data: regs } = await admin
        .from("voto_em_separado")
        .select("id, status")
        .eq("emp_proprietaria_id", emp)
        .in("id", emSepIds.slice(de, de + 200))
      for (const r of regs ?? []) statusPorId.set(String(r.id), String(r.status))
    }
    for (const v of votos) {
      if (!v.resposta_id) continue
      // Voto em separado só conta se DEFERIDO (pendente/indeferido fora).
      if (v.em_separado_id) {
        if (statusPorId.get(String(v.em_separado_id)) !== "deferido") continue
      }
      const k = String(v.resposta_id)
      votosPorOpcao.set(k, (votosPorOpcao.get(k) ?? 0) + 1)
    }
  }

  // Contagem manual das urnas FÍSICAS desta assembleia (por opção + branco/nulo),
  // somada à contagem digital acima. Também só depois do término.
  const brancoPorPergunta = new Map<string, number>()
  const nuloPorPergunta = new Map<string, number>()
  if (apuracaoDisponivel) {
    const { data: urnasFis } = await admin
      .from("voto_urnas")
      .select("id")
      .eq("emp_proprietaria_id", emp)
      .eq("assembleia_id", assembleiaId)
      .eq("tipo", "fisica")
    const urnaIds = (urnasFis ?? []).map((u) => String(u.id))
    if (urnaIds.length) {
      const { data: sessoes } = await admin
        .from("voto_apuracao_urna")
        .select("id")
        .eq("emp_proprietaria_id", emp)
        .in("urna_id", urnaIds)
      const sessaoIds = (sessoes ?? []).map((s) => String(s.id))
      if (sessaoIds.length) {
        const { data: cont } = await admin
          .from("voto_apuracao_contagem")
          .select("pergunta_id, opcao_id, tipo, quantidade")
          .eq("emp_proprietaria_id", emp)
          .in("apuracao_urna_id", sessaoIds)
        for (const c of cont ?? []) {
          const q = typeof c.quantidade === "number" ? c.quantidade : 0
          if (c.tipo === "branco") {
            const k = String(c.pergunta_id)
            brancoPorPergunta.set(k, (brancoPorPergunta.get(k) ?? 0) + q)
          } else if (c.tipo === "nulo") {
            const k = String(c.pergunta_id)
            nuloPorPergunta.set(k, (nuloPorPergunta.get(k) ?? 0) + q)
          } else if (c.opcao_id) {
            const k = String(c.opcao_id)
            votosPorOpcao.set(k, (votosPorOpcao.get(k) ?? 0) + q)
          }
        }
      }
    }
  }

  // Resultado lançado da reunião de trabalhadores (a partir da ata).
  let reuniaoLancado = false
  if (ehReuniao) {
    const { data: cont, error: erroReuniao } = await admin
      .from("voto_reuniao_contagem")
      .select("opcao_id, quantidade")
      .eq("emp_proprietaria_id", emp)
      .eq("assembleia_id", assembleiaId)
    if (erroReuniao && !esquemaAusente(erroReuniao)) {
      throw new Error(`Falha ao ler o resultado da reunião: ${mensagemErro(erroReuniao)}`)
    }
    reuniaoLancado = (cont ?? []).length > 0
    if (apuracaoDisponivel) {
      for (const c of cont ?? []) {
        const k = String(c.opcao_id)
        votosPorOpcao.set(k, (votosPorOpcao.get(k) ?? 0) + (Number(c.quantidade) || 0))
      }
    }
  }

  // Aptos pelo escopo da votação (lista da rodada ou amarrados à
  // assembleia) — contar só `assembleia_id` dava zero com a lista na rodada.
  const escopo = filtroAptos(await escopoAptos(assembleiaId))
  const [aptosRes, votantesRes] = await Promise.all([
    admin
      .from("voto_assembleias_aptos")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .or(escopo),
    admin
      .from("voto_assembleias_aptos")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .or(escopo)
      .not("hora_voto", "is", null),
  ])

  const perguntasOut: ApuracaoPergunta[] = (perguntas ?? []).map((p) => {
    const ops = (opcoesPorPergunta.get(String(p.id)) ?? []).map((o) => ({
      ...o,
      votos: votosPorOpcao.get(o.id) ?? 0,
    }))
    const branco = brancoPorPergunta.get(String(p.id)) ?? 0
    const nulo = nuloPorPergunta.get(String(p.id)) ?? 0
    return {
      id: String(p.id),
      pergunta: p.pergunta,
      ordem: p.ordem,
      opcoes: ops,
      branco,
      nulo,
      totalVotos: ops.reduce((s, o) => s + o.votos, 0) + branco + nulo,
    }
  })

  return {
    id: String(a.id),
    nome: a.nome_assembleia,
    modalidade: derivarModalidade(a),
    online: temVotoOnline(derivarModalidade(a)),
    apuracaoEncerrada: a.apuracao_encerrada === true,
    apuracaoDisponivel,
    rodadaTermino,
    fimDaJanela: fimDaJanela === null ? null : new Date(fimDaJanela).toISOString(),
    rodadaId: rodId,
    aptos: aptosRes.count ?? 0,
    votantes: votantesRes.count ?? 0,
    perguntas: perguntasOut,
    reuniao: ehReuniao
      ? {
          presentes: typeof a.reuniao_presentes === "number" ? a.reuniao_presentes : null,
          lancado: reuniaoLancado,
          temAta: !!a.ata,
        }
      : null,
  }
}

/**
 * Grava o resultado da reunião de trabalhadores: presentes e votos por opção
 * (substitui o lançamento anterior). Só com a reunião já iniciada e a apuração
 * aberta; a soma de cada pergunta não passa dos presentes. O banco recusa
 * mexer na contagem de apuração encerrada (trigger voto_reuniao_contagem_congelada).
 */
export async function salvarResultadoReuniao(
  assembleiaId: string,
  entrada: { presentes: number | null; votos: Map<string, number> }
): Promise<{ erro?: string; avisos?: string[] }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const atual = await situacaoAssembleiaPorId(assembleiaId)
  if (!atual) return { erro: "Assembleia não encontrada." }
  if (atual.modalidade !== "reuniao") {
    return { erro: "O lançamento do resultado vale só para a Reunião de trabalhadores." }
  }
  if (atual.apuracaoEncerrada) {
    return { erro: "A apuração está encerrada. Reabra a apuração (com motivo) para corrigir o resultado." }
  }
  if (atual.situacao === "antes") {
    return { erro: "A reunião ainda não começou. Lance o resultado depois dela, ou corrija a data da reunião." }
  }
  const dados = await dadosApuracao(assembleiaId)
  if (!dados) return { erro: "Assembleia não encontrada." }

  const perguntas = dados.perguntas.map((p) => ({
    id: p.id,
    pergunta: p.pergunta,
    opcoes: p.opcoes.map((o) => ({ id: o.id, votos: entrada.votos.get(o.id) ?? 0 })),
  }))
  const { erros, avisos } = conferirResultadoReuniao({ presentes: entrada.presentes, perguntas })
  if (erros.length) return { erro: erros.join(" ") }

  const { error: erroPresentes } = await admin
    .from("voto_assembleias")
    .update({ reuniao_presentes: entrada.presentes })
    .eq("id", assembleiaId)
    .eq("emp_proprietaria_id", emp)
  if (erroPresentes) return { erro: `Não foi possível gravar os presentes: ${mensagemErro(erroPresentes)}` }

  const linhas = perguntas.flatMap((p) =>
    p.opcoes.map((o) => ({
      emp_proprietaria_id: emp,
      assembleia_id: assembleiaId,
      pergunta_id: p.id,
      opcao_id: o.id,
      quantidade: o.votos,
    }))
  )
  if (linhas.length) {
    const { error } = await admin
      .from("voto_reuniao_contagem")
      .upsert(linhas, { onConflict: "assembleia_id,opcao_id" })
    if (error) return { erro: `Não foi possível gravar o resultado: ${mensagemErro(error)}` }
  }
  // Opção apagada da pergunta não deixa sobra no resultado.
  const validas = linhas.map((l) => l.opcao_id)
  if (validas.length) {
    const { error: erroSobra } = await admin
      .from("voto_reuniao_contagem")
      .delete()
      .eq("emp_proprietaria_id", emp)
      .eq("assembleia_id", assembleiaId)
      .not("opcao_id", "in", `(${validas.join(",")})`)
    if (erroSobra) console.error("salvarResultadoReuniao: limpeza de opções antigas", erroSobra)
  }
  return { avisos }
}

/**
 * Urnas físicas que ainda não entraram de vez no resultado (ver
 * urnasQueImpedemEncerrar). Só números e nomes de urna — nada de voto. LANÇA
 * se uma leitura falhar: na dúvida, o encerramento não segue.
 */
export async function urnasFisicasPendentes(
  assembleiaId: string
): Promise<(UrnaParaEncerrar & { apurador: string | null })[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: urnas, error } = await admin
    .from("voto_urnas")
    .select("id, nome, ativa, apurador_id")
    .eq("emp_proprietaria_id", emp)
    .eq("assembleia_id", assembleiaId)
    .eq("tipo", "fisica")
    .order("created_at", { ascending: true })
  if (error) throw error
  if (!urnas?.length) return []
  const ids = urnas.map((u) => String(u.id))
  const apuradorIds = [...new Set(urnas.map((u) => u.apurador_id).filter(Boolean).map(String))]
  const [sessoes, apuradores, usos] = await Promise.all([
    admin
      .from("voto_apuracao_urna")
      .select("urna_id, status")
      .eq("emp_proprietaria_id", emp)
      .in("urna_id", ids),
    apuradorIds.length
      ? admin
          .from("voto_apuradores")
          .select("id, nome_completo")
          .eq("emp_proprietaria_id", emp)
          .in("id", apuradorIds)
      : Promise.resolve({ data: [], error: null }),
    Promise.all(
      ids.map(async (id) => {
        const [eventos, presencas, separados] = await Promise.all([
          admin
            .from("voto_urna_eventos")
            .select("id", { count: "exact", head: true })
            .eq("emp_proprietaria_id", emp)
            .eq("urna_id", id),
          admin
            .from("voto_assembleias_aptos")
            .select("id", { count: "exact", head: true })
            .eq("emp_proprietaria_id", emp)
            .eq("presenca_urna_id", id),
          admin
            .from("voto_em_separado")
            .select("id", { count: "exact", head: true })
            .eq("emp_proprietaria_id", emp)
            .eq("urna_id", id),
        ])
        const falha = eventos.error ?? presencas.error ?? separados.error
        if (falha) throw falha
        return [id, (eventos.count ?? 0) + (presencas.count ?? 0) + (separados.count ?? 0) > 0] as const
      })
    ),
  ])
  if (sessoes.error) throw sessoes.error
  if (apuradores.error) throw apuradores.error
  const status = new Map((sessoes.data ?? []).map((s) => [String(s.urna_id), String(s.status)]))
  const nomes = new Map((apuradores.data ?? []).map((x) => [String(x.id), x.nome_completo as string | null]))
  const usada = new Map(usos)
  const apuradorDe = new Map(urnas.map((u) => [String(u.id), u.apurador_id ? (nomes.get(String(u.apurador_id)) ?? null) : null]))
  return urnasQueImpedemEncerrar(
    urnas.map((u) => {
      const st = status.get(String(u.id))
      return {
        id: String(u.id),
        nome: u.nome as string | null,
        ativa: u.ativa !== false,
        status: st === "concluida" ? "concluida" : st ? "em_andamento" : null,
        usada: usada.get(String(u.id)) === true,
      }
    })
  ).map((u) => ({ ...u, apurador: apuradorDe.get(u.id) ?? null }))
}

/**
 * Encerra a apuração: tira um SNAPSHOT do resultado dinâmico (por opção +
 * branco + nulo) em voto_resultado_final e marca apuracao_encerrada. É esse
 * snapshot que o filiado vê em "Minhas votações".
 */
export async function encerrarApuracao(
  assembleiaId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()

  // Trava: a contagem de urna física só vale concluída. Antes, o total somava
  // rascunho salvo e o encerramento nem olhava a situação das urnas. Conferida
  // ANTES de somar: urna concluída não muda mais (o banco trava).
  let pendentes: Awaited<ReturnType<typeof urnasFisicasPendentes>>
  try {
    pendentes = await urnasFisicasPendentes(assembleiaId)
  } catch (e) {
    return { erro: `Não foi possível conferir as urnas físicas: ${mensagemErro(e)}` }
  }

  // A leitura dos votos é paginada e LANÇA se uma página falhar — melhor
  // recusar o encerramento do que gravar um resultado com votos faltando.
  let dados: ApuracaoAssembleia | null
  try {
    dados = await dadosApuracao(assembleiaId)
  } catch (e) {
    return {
      erro: `Não foi possível ler os votos: ${e instanceof Error ? mensagemErro(e) : "?"}`,
    }
  }
  if (!dados) return { erro: "Assembleia não encontrada." }
  if (dados.apuracaoEncerrada) return { erro: "A apuração já está encerrada." }

  // Trava: não se encerra a apuração antes de a assembleia terminar.
  if (!dados.apuracaoDisponivel) {
    return {
      erro: "A apuração só pode ser encerrada após o término da assembleia.",
    }
  }

  // Reunião de trabalhadores: encerra só com a ata anexada e o resultado
  // lançado, e com a soma de cada pergunta dentro dos presentes.
  if (dados.reuniao) {
    if (!dados.reuniao.temAta) {
      return { erro: "Anexe a ata da reunião antes de encerrar a apuração." }
    }
    if (!dados.reuniao.lancado) {
      return { erro: "Lance o resultado da reunião (presentes e votos por opção) antes de encerrar a apuração." }
    }
    const { erros } = conferirResultadoReuniao({
      presentes: dados.reuniao.presentes,
      perguntas: dados.perguntas.map((p) => ({
        id: p.id,
        pergunta: p.pergunta,
        opcoes: p.opcoes.map((o) => ({ votos: o.votos })),
      })),
    })
    if (erros.length) return { erro: erros.join(" ") }
  }

  if (pendentes.length > 0) {
    const nomes = pendentes.map((u) => u.nome ?? "urna sem nome").join(", ")
    return {
      erro:
        pendentes.length === 1
          ? `Falta concluir a apuração de 1 urna física: ${nomes}. Conclua-a em /apurador ou, se ela não foi usada, desligue Urna ativa.`
          : `Falta concluir a apuração de ${pendentes.length} urnas físicas: ${nomes}. Conclua cada uma em /apurador ou, se não foi usada, desligue Urna ativa.`,
    }
  }

  // Trava: voto em separado sem decisão ficaria fora do resultado oficial sem
  // ninguém perceber (16/10/2026). Conta só quem chegou a votar — o cadastro
  // cujo eleitor não votou não tem voto a decidir.
  const { count: semDecisao, error: erroSeparado } = await admin
    .from("voto_em_separado")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", emp)
    .eq("assembleia_id", assembleiaId)
    .eq("status", "pendente")
    .not("votou_em", "is", null)
  if (erroSeparado && !esquemaAusente(erroSeparado)) {
    return { erro: `Não foi possível conferir os votos em separado: ${mensagemErro(erroSeparado)}` }
  }
  if ((semDecisao ?? 0) > 0) {
    return {
      erro:
        semDecisao === 1
          ? "Há 1 voto em separado sem decisão. Defira ou indefira antes de encerrar a apuração."
          : `Há ${semDecisao} votos em separado sem decisão. Defira ou indefira cada um antes de encerrar a apuração.`,
    }
  }

  // Regrava o snapshot do zero.
  await admin
    .from("voto_resultado_final")
    .delete()
    .eq("emp_proprietaria_id", emp)
    .eq("assembleia_id", assembleiaId)
  const linhas: Record<string, unknown>[] = []
  for (const p of dados.perguntas) {
    for (const o of p.opcoes) {
      linhas.push({
        emp_proprietaria_id: emp,
        assembleia_id: assembleiaId,
        pergunta_id: p.id,
        opcao_id: o.id,
        tipo: "opcao",
        quantidade: o.votos,
      })
    }
    if (p.branco > 0)
      linhas.push({
        emp_proprietaria_id: emp,
        assembleia_id: assembleiaId,
        pergunta_id: p.id,
        opcao_id: null,
        tipo: "branco",
        quantidade: p.branco,
      })
    if (p.nulo > 0)
      linhas.push({
        emp_proprietaria_id: emp,
        assembleia_id: assembleiaId,
        pergunta_id: p.id,
        opcao_id: null,
        tipo: "nulo",
        quantidade: p.nulo,
      })
  }
  if (linhas.length) {
    const { error: erroSnap } = await admin
      .from("voto_resultado_final")
      .insert(linhas)
    if (erroSnap) return { erro: `Não foi possível gravar: ${mensagemErro(erroSnap)}` }
  }

  // O banco faz o resto na mesma transação (migração
  // 20261018181729_votacao_pos_apuracao, RIPD V1): carimba
  // apuracao_encerrada_em (conta o prazo do expurgo dos contatos) e desliga os
  // votos em separado dos cadastros — indeferido vira valido = false, os
  // contatos do cadastro são apagados e a decisão fica definitiva. Por isso o
  // snapshot acima é gravado antes. Desde a migração
  // 20261019083424_votacao_integridade (dossiê C-1/C-3/C-5) também: calcula o
  // SHA-256 do resultado (resultado_hash), registra o encerramento no livro
  // da apuração (voto_apuracao_eventos, com quem encerrou), roda a
  // conferência C1–C6 e, daí em diante, recusa mexer no snapshot.
  const { usuarioIdAtual } = await import("@/lib/sessao-atual")
  const { error } = await admin
    .from("voto_assembleias")
    .update({ apuracao_encerrada: true, apuracao_por: await usuarioIdAtual() })
    .eq("id", assembleiaId)
    .eq("emp_proprietaria_id", emp)
  if (error) return { erro: `Não foi possível encerrar: ${mensagemErro(error)}` }
  // Resultado publicado: avisa quem votou (sino + e-mail pela preferência)
  // depois da resposta — achado A49 da avaliação do portal. Nunca falha aqui.
  const { agendarAvisoDoResultado } = await import("@/lib/db/votacao-aviso")
  await agendarAvisoDoResultado(assembleiaId)
  return {}
}

/** Mínimo de caracteres do motivo da reabertura (o banco confere o mesmo). */
export const MOTIVO_REABERTURA_MIN = 5

/**
 * Reabre a apuração (dossiê C-2). Motivo e usuário vão na MESMA instrução que
 * desmarca a apuração: o trigger voto_assembleias_apuracao_livro recusa sem
 * eles e grava no livro (voto_apuracao_eventos) quem, quando, por quê e o
 * resultado congelado que deixa de valer, com o hash. O snapshot em
 * voto_resultado_final fica até o novo encerramento regravá-lo.
 */
export async function reabrirApuracao(
  assembleiaId: string,
  motivo: string
): Promise<{ erro?: string }> {
  const texto = motivo.trim()
  if (texto.length < MOTIVO_REABERTURA_MIN) {
    return { erro: `Informe o motivo da reabertura (ao menos ${MOTIVO_REABERTURA_MIN} caracteres).` }
  }
  const { usuarioIdAtual } = await import("@/lib/sessao-atual")
  const usuarioId = await usuarioIdAtual()
  if (!usuarioId) return { erro: "Sessão sem usuário: entre de novo para reabrir." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .update({
      apuracao_encerrada: false,
      apuracao_motivo: texto.slice(0, 2000),
      apuracao_por: usuarioId,
    })
    .eq("id", assembleiaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("apuracao_encerrada", true)
    .select("id, rod_assembleia_id")
  if (error) return { erro: `Não foi possível reabrir: ${mensagemErro(error)}` }
  if (!data?.length) return { erro: "A apuração desta assembleia não está encerrada." }
  await desmarcarEncerramentoDaRodada(data[0].rod_assembleia_id)
  return {}
}

/**
 * voto_rod_assembleias.apuracao_encerrada é marca antiga: desde 04/11/2026
 * nenhuma tela a liga (o encerramento é por assembleia, com hash, livro e
 * conferência). Mas o portal ainda a respeita, e ela não tem mais interruptor
 * para desligar. Quando uma assembleia da rodada volta a ser votada ou apurada
 * (criada ou reaberta), a marca sai, para não deixá-la encerrada no portal.
 */
async function desmarcarEncerramentoDaRodada(
  rodadaId: string | null | undefined
): Promise<void> {
  if (!rodadaId) return
  const admin = await createAdminClient()
  const { error } = await admin
    .from("voto_rod_assembleias")
    .update({ apuracao_encerrada: false })
    .eq("id", rodadaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("apuracao_encerrada", true)
  if (error) console.error("[votacao] marca da rodada não saiu:", error.message)
}

/**
 * A janela da assembleia tem de caber no período da RODADA (regra do usuário,
 * 23/09/2026). Sem isso dava para marcar uma assembleia que começa antes ou
 * termina depois do que o edital anunciou — e a votação online usa o término
 * da rodada como limite, então a assembleia "extra" nunca abriria de verdade.
 * `null` = pode salvar.
 */
export async function validarJanelaDaAssembleia(
  rodadaId: string,
  dados: {
    data_inicio: string | null
    data_termino: string | null
    hora_inicio: string | null
    hora_termino: string | null
  }
): Promise<string | null> {
  const { inicio, termino } = await periodoDaRodada(rodadaId)
  const dia = (v: string | null) => (v ?? "").slice(0, 10) || null
  const ini = dia(dados.data_inicio)
  const fim = dia(dados.data_termino)

  if (ini && fim && ini > fim) {
    return "O início da assembleia não pode ser depois do término."
  }
  if (ini && fim && ini === fim && dados.hora_inicio && dados.hora_termino) {
    if (dados.hora_inicio >= dados.hora_termino) {
      return "No mesmo dia, a hora de início precisa ser antes da hora de término."
    }
  }
  const periodo = `${inicio ? formatarDataBR(inicio) : "?"} a ${termino ? formatarDataBR(termino) : "?"}`
  if (inicio && ini && ini < dia(inicio)!) {
    return `${MOTIVO_ASSEMBLEIAS_BLOQUEADAS.foraDaRodada} A rodada vai de ${periodo}.`
  }
  if (termino && fim && fim > dia(termino)!) {
    return `${MOTIVO_ASSEMBLEIAS_BLOQUEADAS.foraDaRodada} A rodada vai de ${periodo}.`
  }
  return null
}

/** '2026-09-22' → '22/09/2026' (mensagem de erro, sem depender do cliente). */
function formatarDataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-")
  return d && m && a ? `${d}/${m}/${a}` : iso
}

/**
 * O novo período da rodada ainda contém as assembleias já cadastradas?
 * `null` = pode salvar. Encurtar a rodada deixava assembleia para fora.
 */
export async function validarPeriodoDaRodada(
  rodadaId: string,
  inicio: string | null,
  termino: string | null
): Promise<string | null> {
  if (inicio && termino && inicio.slice(0, 10) > termino.slice(0, 10)) {
    return "O início da rodada não pode ser depois do término."
  }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_assembleias")
    .select("nome_assembleia, data_inicio, data_termino")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("rod_assembleia_id", rodadaId)
  if (error) {
    return `Não foi possível conferir as assembleias da rodada: ${mensagemErro(error)}`
  }
  const fora = assembleiasForaDoPeriodo(
    inicio,
    termino,
    (data ?? []).map((a) => ({
      nome: (a.nome_assembleia as string | null) ?? null,
      data_inicio: (a.data_inicio as string | null) ?? null,
      data_termino: (a.data_termino as string | null) ?? null,
    }))
  )
  if (fora.length === 0) return null
  const nomes = fora
    .slice(0, 3)
    .map((a) => a.nome ?? "(sem nome)")
    .join(", ")
  const resto = fora.length > 3 ? ` e mais ${fora.length - 3}` : ""
  return `O novo período deixa de fora ${fora.length === 1 ? "a assembleia" : `${fora.length} assembleias`} já cadastrada${fora.length === 1 ? "" : "s"} (${nomes}${resto}). Ajuste as datas delas antes de encurtar a rodada.`
}

/** Empresas que aparecem como fonte pagadora em alguma campanha (filtro). */
export async function empresasDasCampanhas(): Promise<
  { id: string; nome: string }[]
> {
  const admin = await createAdminClient()
  let data: Record<string, unknown>[]
  try {
    // Em lotes (U8): o PostgREST corta em 1.000 linhas.
    data = await lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("voto_campanha_fontes")
        .select("empresa_id, empresa:empresa_id (nome_fantasia, nome_razao)")
        .order("id")
        .range(de, ate)
    )
  } catch (error) {
    if (esquemaAusente(error as { code?: string })) return []
    throw new Error(`Falha ao listar as empresas das campanhas: ${mensagemErro(error)}`)
  }
  const porId = new Map<string, string>()
  for (const v of data) {
    const e = v.empresa as unknown as {
      nome_fantasia: string | null
      nome_razao: string | null
    } | null
    const nome = e?.nome_fantasia?.trim() || e?.nome_razao?.trim()
    if (v.empresa_id && nome) porId.set(String(v.empresa_id), nome)
  }
  return [...porId.entries()]
    .map(([id, nome]) => ({ id, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
}
