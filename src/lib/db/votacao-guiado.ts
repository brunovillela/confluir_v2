import "server-only"

import { temUrna, temVotoOnline } from "@/lib/assembleias-constantes"
import { aptosDuplicados } from "@/lib/db/aptos-duplicados"
import { situacaoDaAssembleia } from "@/lib/db/assembleias-horarios"
import {
  listarAssembleiasDaRodada,
  listarPerguntas,
  obterRodada,
  type AssembleiaLinha,
  type Pergunta,
  type RodadaDetalhe,
} from "@/lib/db/assembleias"
import { esquemaAusente } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"
import {
  pendenciasBasicasDaRodada,
  type PendenciaGuiado,
  type ResumoRodadaGuiado,
} from "@/lib/votacao-guiado"

export type AssembleiaGuiado = AssembleiaLinha & {
  iniciada: boolean
  encerrada: boolean
  resultadoLancado: boolean
}

export type RodadaGuiado = {
  rodada: RodadaDetalhe
  perguntas: Pergunta[]
  assembleias: AssembleiaGuiado[]
  resumo: ResumoRodadaGuiado
  pendencias: PendenciaGuiado[]
}

/** Quais destas assembleias já têm resultado de reunião lançado. */
async function assembleiasComResultado(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("voto_reuniao_contagem")
    .select("assembleia_id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("assembleia_id", ids)
  if (error) {
    if (esquemaAusente(error)) return new Set()
    throw new Error(`Falha ao ler o resultado das reuniões: ${mensagemErro(error)}`)
  }
  return new Set((data ?? []).map((l) => String(l.assembleia_id)))
}

/** Urnas ativas por assembleia e mesários ativos da rodada (só quando há urna). */
async function urnasEMesarios(rodadaId: string, assembleiaIds: string[]): Promise<{ urnas: Map<string, number>; mesarios: number }> {
  const urnas = new Map<string, number>(assembleiaIds.map((id) => [id, 0]))
  if (assembleiaIds.length === 0) return { urnas, mesarios: 0 }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [u, m] = await Promise.all([
    admin.from("voto_urnas").select("assembleia_id").eq("emp_proprietaria_id", emp).eq("ativa", true).in("assembleia_id", assembleiaIds),
    admin
      .from("voto_mesarios")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("rod_assembleia_id", rodadaId)
      .eq("ativo", true),
  ])
  if (u.error) throw new Error(`Falha ao ler as urnas: ${mensagemErro(u.error)}`)
  if (m.error) throw new Error(`Falha ao ler os mesários: ${mensagemErro(m.error)}`)
  for (const l of u.data ?? []) urnas.set(String(l.assembleia_id), (urnas.get(String(l.assembleia_id)) ?? 0) + 1)
  return { urnas, mesarios: m.count ?? 0 }
}

/**
 * Pendências da rodada a partir do que quem chama já carregou (rodada,
 * perguntas, assembleias): busca só o que falta — resultado das reuniões,
 * urnas e mesários e, se não vier pronto, os repetidos da lista de aptos.
 * Fonte única do guiado, do aviso no alto da rodada e da assembleia.
 */
export async function pendenciasCarregadas(dados: {
  rodada: RodadaDetalhe
  perguntas: Pergunta[]
  linhas: AssembleiaLinha[]
  tiposDeclarados?: readonly AssembleiaLinha["modalidade"][]
  /** Repetidos já contados pela página; ausente = conta aqui (quando importa). */
  repetidos?: number
}): Promise<{ assembleias: AssembleiaGuiado[]; resumo: ResumoRodadaGuiado; pendencias: PendenciaGuiado[] }> {
  const { rodada, perguntas, linhas } = dados
  const tiposDeclarados = dados.tiposDeclarados ?? []
  const reunioes = linhas.filter((a) => a.modalidade === "reuniao").map((a) => a.id)
  const comUrna = linhas.filter((a) => temUrna(a.modalidade)).map((a) => a.id)
  const tipos = [...tiposDeclarados, ...linhas.map((a) => a.modalidade)]
  // Repetidos lê a lista toda de aptos: só com voto online e rodada por apurar.
  const conferirRepetidos =
    dados.repetidos === undefined && !rodada.apuracao_encerrada && tipos.some(temVotoOnline) && rodada.aptos > 0
  const [comResultado, urnas, repetidos] = await Promise.all([
    assembleiasComResultado(reunioes),
    urnasEMesarios(rodada.id, comUrna),
    conferirRepetidos ? aptosDuplicados(rodada.id).then((g) => g.length) : Promise.resolve(dados.repetidos ?? 0),
  ])
  const agora = Date.now()
  const assembleias: AssembleiaGuiado[] = linhas.map((a) => {
    const situacao = situacaoDaAssembleia(a, rodada.termino, agora)
    return { ...a, iniciada: situacao !== "antes", encerrada: situacao === "encerrada", resultadoLancado: comResultado.has(a.id) }
  })
  const resumo: ResumoRodadaGuiado = {
    temFonte: rodada.fontes.length > 0,
    inicio: rodada.inicio,
    termino: rodada.termino,
    perguntas: perguntas.map((p) => ({ opcoes: p.opcoes.length })),
    aptos: rodada.aptos,
    assembleias: assembleias.map((a) => ({
      id: a.id,
      modalidade: a.modalidade,
      iniciada: a.iniciada,
      temAta: !!a.ata,
      resultadoLancado: a.resultadoLancado,
      apuracaoEncerrada: a.apuracao_encerrada,
      nome: a.nome,
      data_inicio: a.data_inicio,
      data_termino: a.data_termino,
      encerrada: a.encerrada,
      urnas: temUrna(a.modalidade) ? (urnas.urnas.get(a.id) ?? 0) : undefined,
      salaIncompleta: temVotoOnline(a.modalidade) && !!a.sala_link && (!a.sala_data || !a.sala_hora),
    })),
    tiposDeclarados,
    temEdital: !!rodada.edital_url,
    aptosRepetidos: repetidos,
    mesariosAtivos: comUrna.length ? urnas.mesarios : undefined,
  }
  return { assembleias, resumo, pendencias: pendenciasBasicasDaRodada(resumo) }
}

/**
 * Tudo o que o cadastro guiado precisa saber de uma rodada: perguntas,
 * assembleias com a situação e as pendências — sem coluna nova no banco.
 */
export async function rodadaParaGuiado(
  rodadaId: string,
  tiposDeclarados: readonly AssembleiaLinha["modalidade"][] = []
): Promise<RodadaGuiado | null> {
  const rodada = await obterRodada(rodadaId)
  if (!rodada) return null
  const [perguntas, lista] = await Promise.all([listarPerguntas(rodadaId), listarAssembleiasDaRodada(rodadaId)])
  const r = await pendenciasCarregadas({ rodada, perguntas, linhas: lista.linhas, tiposDeclarados })
  return { rodada, perguntas, ...r }
}
