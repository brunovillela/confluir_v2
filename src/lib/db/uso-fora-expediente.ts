import "server-only"

import { esquemaAusente, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { jornadasVinculadas, type JornadaVinculada } from "@/lib/db/pessoal-sst"
import { feriadosPorPessoa } from "@/lib/db/feriados"
import { emendasPorPessoa } from "@/lib/db/ponto-emendas"
import { feriadosNacionais } from "@/lib/feriados"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import {
  JANELA_MOTIVO_DIAS,
  MOTIVOS_USO,
  TOLERANCIA_DIARIA_MIN,
  podeInformarMotivo,
  apurarUso,
  avisoDoMes,
  mesesEntre,
  pendenteDeVisto,
  retratoDoMes,
  retratoVisto,
  type AvisoUsoMes,
  diasDoPeriodo,
  resumirUso,
  rotuloMotivoUso,
  textoUsoSemMarcacao,
  usoSemMarcacao,
  type BlocoUso,
  type DiaUso,
  type JustificativaUso,
  type MotivoUso,
  type ResumoUso,
  type RetratoUso,
} from "@/lib/uso-fora-expediente"
import { mensagemErro } from "@/lib/erro-amigavel"

/** Um sinal a mais de 3 minutos do último abre um bloco novo. */
const PAUSA_MS = 3 * 60 * 1000
const MINUTO_MS = 60 * 1000

/**
 * Registra um minuto de uso: estende o bloco aberto da pessoa ou abre outro.
 * "parar" = a tabela não existe (migração não aplicada) — o painel para de mandar.
 */
export async function registrarUsoPainel(usuarioId: string): Promise<"ok" | "parar" | "erro"> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = Date.now()
  const { data: aberto, error } = await admin
    .from("pessoal_uso_painel")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("usuario_id", usuarioId)
    .gte("fim", new Date(agora - PAUSA_MS).toISOString())
    .order("fim", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) return esquemaAusente(error) ? "parar" : "erro"
  const r = aberto
    ? await admin.from("pessoal_uso_painel").update({ fim: new Date(agora).toISOString() }).eq("id", aberto.id)
    : await admin.from("pessoal_uso_painel").insert({
        emp_proprietaria_id: emp,
        usuario_id: usuarioId,
        inicio: new Date(agora - MINUTO_MS).toISOString(),
        fim: new Date(agora).toISOString(),
      })
  return r.error ? "erro" : "ok"
}

type Periodo = { de: string; ate: string; deIso: string; ateIso: string }

/** "AAAA-MM" → primeiro e último dia, e os limites em UTC (fuso de São Paulo). */
function periodoDoMes(competencia: string): Periodo {
  const [a, m] = competencia.split("-").map(Number)
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate()
  const de = `${competencia}-01`
  const ate = `${competencia}-${String(ultimo).padStart(2, "0")}`
  return { de, ate, deIso: `${de}T00:00:00-03:00`, ateIso: `${ate}T23:59:59.999-03:00` }
}

export function competenciaValida(c: string | undefined | null): string | null {
  return c && /^\d{4}-(0[1-9]|1[0-2])$/.test(c) ? c : null
}

async function blocosDoPeriodo(ids: string[], p: Periodo): Promise<Map<string, BlocoUso[]> | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  try {
    const linhas = await lerEmLotesPorIds<{ usuario_id: string; inicio: string; fim: string }>(ids, (fatia, de, ate) =>
      admin
        .from("pessoal_uso_painel")
        .select("usuario_id, inicio, fim")
        .eq("emp_proprietaria_id", emp)
        .in("usuario_id", fatia)
        .gte("fim", p.deIso)
        .lte("inicio", p.ateIso)
        .order("inicio")
        .order("id")
        .range(de, ate)
    )
    const mapa = new Map<string, BlocoUso[]>()
    for (const l of linhas) mapa.set(l.usuario_id, [...(mapa.get(l.usuario_id) ?? []), { inicio: l.inicio, fim: l.fim }])
    return mapa
  } catch (e) {
    if (esquemaAusente(e as { code?: string })) return null
    throw e
  }
}

/** Dias de férias e ausências de cada pessoa no período: usuarioId → (data → motivo). */
/**
 * `estrito` (04/12/2026): quem GRAVA horas (recálculo, AFD) passa true — uma
 * falha de leitura vira erro em vez de lista vazia, que transformava atestado e
 * férias em falta (hora negativa) sem ninguém saber. Telas de consulta seguem
 * tolerantes.
 */
export async function afastamentosDoPeriodo(
  ids: string[],
  p: Pick<Periodo, "de" | "ate">,
  opcoes: { estrito?: boolean } = {}
): Promise<Map<string, Map<string, string>>> {
  const tolerar = <T,>(v: T) => (e: unknown): T => {
    if (opcoes.estrito) throw e
    return v
  }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const mapa = new Map<string, Map<string, string>>()
  const marcar = (f: string, inicio: string | null, termino: string | null, motivo: string) => {
    if (!inicio) return
    const dias = mapa.get(f) ?? new Map<string, string>()
    for (const d of diasDoPeriodo(inicio, termino, p.de, p.ate)) if (!dias.has(d)) dias.set(d, motivo)
    mapa.set(f, dias)
  }
  type Linha = { funcionario_id: string; inicio: string | null; termino: string | null }
  const [ausencias, ferias] = await Promise.all([
    lerEmLotesPorIds<Linha & { motivo: string | null }>(ids, (fatia, de, ate) =>
      admin
        .from("pessoal_ausencias")
        .select("id, funcionario_id, inicio, termino, motivo")
        .eq("emp_proprietaria_id", emp)
        .in("funcionario_id", fatia)
        .lte("inicio", p.ate)
        .or(`termino.gte.${p.de},termino.is.null`)
        .order("inicio")
        .order("id")
        .range(de, ate)
    ).catch(tolerar([] as (Linha & { motivo: string | null })[])),
    lerEmLotesPorIds<Linha & { autorizado: boolean | null }>(ids, (fatia, de, ate) =>
      admin
        .from("pessoal_ferias_gozo")
        .select("id, funcionario_id, inicio, termino, autorizado")
        .eq("emp_proprietaria_id", emp)
        .in("funcionario_id", fatia)
        .lte("inicio", p.ate)
        .gte("termino", p.de)
        .order("inicio")
        .order("id")
        .range(de, ate)
    ).catch(tolerar([] as (Linha & { autorizado: boolean | null })[])),
  ])
  for (const f of ferias) if (f.autorizado !== false) marcar(f.funcionario_id, f.inicio, f.termino, "Férias")
  for (const a of ausencias) marcar(a.funcionario_id, a.inicio, a.termino, a.motivo?.trim() || "Ausência")
  // Emendas de feriado e abonos concedidos (01/12/2026): folga do dia, depois das ausências da pessoa.
  for (const [f, dias] of await emendasPorPessoa(ids, p.de, p.ate).catch(tolerar(new Map<string, Map<string, string>>())))
    for (const [d, oc] of dias) marcar(f, d, d, oc)
  return mapa
}

/** Feriados de cada pessoa no período: os nacionais e os locais da sede dela (lib/db/feriados). */
async function feriadosDoPeriodo(ids: string[], p: Periodo): Promise<(id: string) => Set<string>> {
  const nacionais = new Set([...feriadosNacionais(Number(p.de.slice(0, 4)))].filter((d) => d >= p.de && d <= p.ate))
  const porPessoa = await feriadosPorPessoa(ids, p.de, p.ate).catch(() => null)
  return (id) => {
    const f = porPessoa?.get(id)
    return f ? new Set(f.keys()) : nacionais
  }
}

async function nomes(ids: string[]): Promise<Map<string, string>> {
  const admin = await createAdminClient()
  const linhas = await lerEmLotesPorIds<{ id: string; nome_completo: string | null; nome_guerra: string | null }>(
    ids,
    (fatia, de, ate) => admin.from("usuarios").select("id, nome_completo, nome_guerra").in("id", fatia).order("id").range(de, ate)
  )
  return new Map(linhas.map((u) => [u.id, u.nome_completo ?? u.nome_guerra ?? "(sem nome)"]))
}

/** Primeiro registro de uso da entidade (o relatório só vale daí em diante). */
async function registrandoDesde(): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin
    .from("pessoal_uso_painel")
    .select("inicio")
    .eq("emp_proprietaria_id", emp)
    .order("inicio", { ascending: true })
    .limit(1)
    .maybeSingle()
  return data?.inicio ? String(data.inicio) : null
}

export type LinhaUsoFora = {
  usuarioId: string
  nome: string
  jornada: string
  resumo: ResumoUso
  /** Dias com uso fora em que o funcionário informou o motivo. */
  diasComMotivo: number
  /** Acima do limite do mês ou uso em férias e afastamentos. */
  aviso: AvisoUsoMes
  retrato: RetratoUso
  /** O que a gestão do Pessoal já marcou como visto neste mês. */
  visto: VistoUso | null
  /** Tem aviso ainda não visto (ou algo novo depois do visto). */
  pendente: boolean
}

export type VistoUso = RetratoUso & { observacao: string | null; por: string | null; em: string }

export type UsoForaDoMes = {
  disponivel: boolean
  /** Dá para marcar como visto (a tabela existe). */
  vistoDisponivel: boolean
  competencia: string
  linhas: LinhaUsoFora[]
  desde: string | null
}

/** Quem tem jornada vinculada, com o uso do mês dentro e fora do expediente. */
export async function usoForaDoExpediente(competencia: string): Promise<UsoForaDoMes> {
  const p = periodoDoMes(competencia)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const vinculos = await lerEmLotes<{ funcionario_id: string }>((de, ate) =>
    admin.from("pessoal_jornada_funcionarios").select("id, funcionario_id").eq("emp_proprietaria_id", emp).order("id").range(de, ate)
  ).catch(() => [])
  const ids = [...new Set(vinculos.map((v) => v.funcionario_id).filter(Boolean))]
  const blocos = await blocosDoPeriodo(ids, p)
  if (!blocos) return { disponivel: false, vistoDisponivel: false, competencia, linhas: [], desde: null }
  const [jornadas, afast, nomesMap, desde, motivos, vistos] = await Promise.all([
    jornadasVinculadas(ids),
    afastamentosDoPeriodo(ids, p),
    nomes(ids),
    registrandoDesde(),
    justificativasDoPeriodo(ids, p),
    vistosDoMes(competencia),
  ])
  const feriados = await feriadosDoPeriodo(ids, p)
  const linhas = ids
    .filter((id) => jornadas.has(id))
    .map((id) => {
      const j = jornadas.get(id)!
      const dias = apurarUso(blocos.get(id) ?? [], j.dias, {
        feriados: feriados(id),
        afastamentos: afast.get(id) ?? new Map(),
      }).filter((d) => d.data >= p.de && d.data <= p.ate)
      const m = motivos.get(id)
      const retrato = retratoDoMes(dias)
      const visto = vistos?.get(id) ?? null
      return {
        usuarioId: id,
        nome: nomesMap.get(id) ?? "(sem nome)",
        jornada: j.nome,
        resumo: resumirUso(dias),
        diasComMotivo: dias.filter((d) => d.foraTotal > 0 && m?.has(d.data)).length,
        aviso: avisoDoMes(dias),
        retrato,
        visto,
        pendente: pendenteDeVisto(retrato, visto),
      }
    })
    .sort((a, b) => b.resumo.considerado - a.resumo.considerado || b.resumo.foraTotal - a.resumo.foraTotal || a.nome.localeCompare(b.nome, "pt-BR"))
  return { disponivel: true, vistoDisponivel: vistos !== null, competencia, linhas, desde }
}

export type AvisosDeUso = { total: number; acimaDoLimite: number; emAfastamento: number }

/**
 * Para a caixa de entrada: quantos funcionários, no mês corrente, passaram do
 * limite de uso fora do expediente ou usaram o sistema em férias ou
 * afastamento, e ainda não foram vistos (22/12/2026). `exceto` é quem está
 * olhando: ninguém marca o próprio uso como visto, então o próprio não conta
 * para si. null = não deu para contar (sem a tabela).
 */
export async function avisosDeUsoDoMes(exceto?: string | null): Promise<AvisosDeUso | null> {
  const dados = await usoForaDoExpediente(hojeEmSaoPaulo().slice(0, 7))
  if (!dados.disponivel) return null
  const comAviso = dados.linhas.filter((l) => l.pendente && l.usuarioId !== exceto)
  return {
    total: comAviso.length,
    acimaDoLimite: comAviso.filter((l) => l.aviso.acimaDoLimite).length,
    emAfastamento: comAviso.filter((l) => l.aviso.diasEmAfastamento > 0).length,
  }
}

// ── Marcar como visto (22/12/2026) ───────────────────────────────────────────

/** Vistos do mês: usuarioId → visto. null = sem a tabela. */
async function vistosDoMes(competencia: string): Promise<Map<string, VistoUso> | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("pessoal_uso_vistos")
    .select("usuario_id, considerado_min, dias_afastamento, observacao, visto_por, visto_em")
    .eq("emp_proprietaria_id", emp)
    .eq("competencia", competencia)
  if (error) {
    if (!esquemaAusente(error)) console.error("[ponto] vistos do uso fora do expediente", error)
    return null
  }
  const linhas = data ?? []
  const quem = await nomes([...new Set(linhas.map((l) => l.visto_por).filter(Boolean).map(String))])
  return new Map(
    linhas.map((l) => [
      String(l.usuario_id),
      {
        considerado: Number(l.considerado_min) || 0,
        diasAfastamento: ((l.dias_afastamento ?? []) as string[]).map((d) => String(d).slice(0, 10)),
        observacao: l.observacao ? String(l.observacao) : null,
        por: l.visto_por ? (quem.get(String(l.visto_por)) ?? null) : null,
        em: String(l.visto_em),
      },
    ])
  )
}

/** Marca como visto o uso fora do mês de um funcionário. Devolve o erro, se houver. */
export async function marcarUsoVisto(p: {
  quemId: string
  usuarioId: string
  competencia: string
  observacao: string
  mostrado: RetratoUso
}): Promise<string | null> {
  const competencia = competenciaValida(p.competencia)
  if (!competencia) return "Mês inválido."
  if (p.usuarioId === p.quemId) return "Ninguém marca o próprio uso como visto: peça a outra pessoa da gestão do Pessoal."
  const dados = await usoForaDoExpediente(competencia)
  const linha = dados.linhas.find((l) => l.usuarioId === p.usuarioId)
  if (!linha) return "Funcionário não encontrado neste mês."
  if (!linha.pendente) return "Não há nada a marcar como visto para este funcionário. Atualize a página."
  const retrato = retratoVisto(linha.retrato, p.mostrado)
  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_uso_vistos").upsert(
    {
      emp_proprietaria_id: await tenantAtual(),
      usuario_id: p.usuarioId,
      competencia,
      considerado_min: retrato.considerado,
      dias_afastamento: retrato.diasAfastamento,
      observacao: p.observacao.replace(/\s+/g, " ").trim().slice(0, 300) || null,
      visto_por: p.quemId,
      visto_em: new Date().toISOString(),
    },
    { onConflict: "emp_proprietaria_id,usuario_id,competencia" }
  )
  return error ? "Não foi possível marcar como visto: " + mensagemErro(error) : null
}

/** Desfaz o visto do mês: o aviso volta a contar o funcionário. */
export async function desmarcarUsoVisto(quemId: string, usuarioId: string, mes: string): Promise<string | null> {
  const competencia = competenciaValida(mes)
  if (!competencia) return "Mês inválido."
  if (usuarioId === quemId) return "Ninguém mexe no visto do próprio uso: peça a outra pessoa da gestão do Pessoal."
  const admin = await createAdminClient()
  const { error } = await admin
    .from("pessoal_uso_vistos")
    .delete()
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("usuario_id", usuarioId)
    .eq("competencia", competencia)
  return error ? "Não foi possível desfazer: " + mensagemErro(error) : null
}

export type UsoForaDoFuncionario = {
  disponivel: boolean
  nome: string
  jornada: JornadaVinculada | null
  dias: DiaUso[]
  resumo: ResumoUso
  /** Motivo informado pelo funcionário: data → "Combinado com a chefia: …". */
  motivos: Map<string, string>
  /** Motivo como foi gravado (para o formulário de troca no Meu perfil). */
  justificativas: Map<string, JustificativaUso>
}

/** O mês de uma pessoa, dia a dia, com os trechos de uso. */
export async function usoForaDoFuncionario(usuarioId: string, competencia: string): Promise<UsoForaDoFuncionario> {
  const p = periodoDoMes(competencia)
  const [blocos, jornadas, afast, nomesMap, motivos, feriados] = await Promise.all([
    blocosDoPeriodo([usuarioId], p),
    jornadasVinculadas([usuarioId]),
    afastamentosDoPeriodo([usuarioId], p),
    nomes([usuarioId]),
    justificativasDoPeriodo([usuarioId], p),
    feriadosDoPeriodo([usuarioId], p),
  ])
  const jornada = jornadas.get(usuarioId) ?? null
  const dias = jornada
    ? apurarUso(blocos?.get(usuarioId) ?? [], jornada.dias, {
        feriados: feriados(usuarioId),
        afastamentos: afast.get(usuarioId) ?? new Map(),
      }).filter((d) => d.data >= p.de && d.data <= p.ate)
    : []
  return {
    disponivel: blocos !== null,
    nome: nomesMap.get(usuarioId) ?? "(sem nome)",
    jornada,
    dias,
    resumo: resumirUso(dias),
    motivos: new Map([...(motivos.get(usuarioId) ?? new Map<string, JustificativaUso>())].map(([d, j]) => [d, rotuloMotivoUso(j)])),
    justificativas: motivos.get(usuarioId) ?? new Map<string, JustificativaUso>(),
  }
}

// ── Vários meses (relatório do ponto em PDF e resenha da IA) ─────────────────

export type MesUsoFora = {
  competencia: string
  resumo: ResumoUso
  aviso: AvisoUsoMes
  diasComMotivo: number
  /** Dias com tempo a considerar, com o motivo informado (se houver). */
  dias: { dia: DiaUso; motivo: string | null }[]
}

/**
 * Uso fora do expediente de várias pessoas em vários meses: id → meses com
 * algum uso fora (os outros não entram). A jornada é a vinculada hoje. null =
 * sem a tabela de uso.
 */
export async function usoForaPorMeses(ids: string[], competencias: string[]): Promise<Map<string, MesUsoFora[]> | null> {
  const saida = new Map<string, MesUsoFora[]>()
  const unicos = [...new Set(ids.filter(Boolean))]
  if (unicos.length === 0) return saida
  const jornadas = await jornadasVinculadas(unicos)
  const comJornada = unicos.filter((id) => jornadas.has(id))
  if (comJornada.length === 0) return saida
  for (const comp of [...new Set(competencias)].filter((c) => competenciaValida(c)).sort()) {
    const p = periodoDoMes(comp)
    const blocos = await blocosDoPeriodo(comJornada, p)
    if (!blocos) return null
    const comUso = comJornada.filter((id) => blocos.has(id))
    if (comUso.length === 0) continue
    const [afast, motivos] = await Promise.all([afastamentosDoPeriodo(comUso, p), justificativasDoPeriodo(comUso, p)])
    const feriados = await feriadosDoPeriodo(comUso, p)
    for (const id of comUso) {
      const dias = apurarUso(blocos.get(id)!, jornadas.get(id)!.dias, {
        feriados: feriados(id),
        afastamentos: afast.get(id) ?? new Map(),
      }).filter((d) => d.data >= p.de && d.data <= p.ate)
      if (!dias.some((d) => d.foraTotal > 0)) continue
      const m = motivos.get(id)
      saida.set(id, [
        ...(saida.get(id) ?? []),
        {
          competencia: comp,
          resumo: resumirUso(dias),
          aviso: avisoDoMes(dias),
          diasComMotivo: dias.filter((d) => d.foraTotal > 0 && m?.has(d.data)).length,
          dias: dias
            .filter((d) => d.considerado > 0)
            .map((d) => {
              const j = m?.get(d.data)
              return { dia: d, motivo: j ? rotuloMotivoUso(j) : null }
            }),
        },
      ])
    }
  }
  return saida
}

export type UsoForaRelatorio = { disponivel: boolean; desde: string | null; meses: MesUsoFora[] }

/** Para o relatório do ponto em PDF: os últimos 12 meses de uso fora de uma pessoa. */
export async function usoForaParaRelatorio(usuarioId: string): Promise<UsoForaRelatorio> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_uso_painel")
    .select("inicio")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("usuario_id", usuarioId)
    .order("inicio", { ascending: true })
    .limit(1)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, desde: null, meses: [] }
    throw new Error(mensagemErro(error))
  }
  if (!data?.inicio) return { disponivel: true, desde: null, meses: [] }
  const desde = String(data.inicio)
  const primeiro = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(desde)).slice(0, 7)
  const mapa = await usoForaPorMeses([usuarioId], mesesEntre(primeiro, hojeEmSaoPaulo().slice(0, 7)))
  return { disponivel: mapa !== null, desde, meses: mapa?.get(usuarioId) ?? [] }
}

// ── Motivo informado pelo funcionário ────────────────────────────────────────

/** Motivos do período: usuarioId → (data → motivo). Vazio sem a tabela. */
async function justificativasDoPeriodo(ids: string[], p: Periodo): Promise<Map<string, Map<string, JustificativaUso>>> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const mapa = new Map<string, Map<string, JustificativaUso>>()
  const linhas = await lerEmLotesPorIds<{ usuario_id: string; data: string; motivo: MotivoUso; detalhe: string | null }>(
    ids,
    (fatia, de, ate) =>
      admin
        .from("pessoal_uso_justificativas")
        .select("id, usuario_id, data, motivo, detalhe")
        .eq("emp_proprietaria_id", emp)
        .in("usuario_id", fatia)
        .gte("data", p.de)
        .lte("data", p.ate)
        .order("data")
        .order("id")
        .range(de, ate)
  ).catch(() => [])
  for (const l of linhas) {
    const m = mapa.get(l.usuario_id) ?? new Map<string, JustificativaUso>()
    m.set(String(l.data).slice(0, 10), { motivo: l.motivo, detalhe: l.detalhe })
    mapa.set(l.usuario_id, m)
  }
  return mapa
}

/** Hoje (AAAA-MM-DD) no horário de São Paulo. */
export function hojeEmSaoPaulo(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
}

/** O motivo que a pessoa já informou hoje, ou null. "indisponivel" = sem a tabela. */
export async function motivoDeHoje(usuarioId: string): Promise<JustificativaUso | null | "indisponivel"> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data, error } = await admin
    .from("pessoal_uso_justificativas")
    .select("motivo, detalhe")
    .eq("emp_proprietaria_id", emp)
    .eq("usuario_id", usuarioId)
    .eq("data", hojeEmSaoPaulo())
    .maybeSingle()
  if (error) return esquemaAusente(error) ? "indisponivel" : null
  return data ? { motivo: data.motivo as MotivoUso, detalhe: data.detalhe ?? null } : null
}

/** Grava (ou troca) o motivo de hoje da pessoa. */
export async function salvarMotivoDeHoje(usuarioId: string, motivo: string, detalhe: string): Promise<string | null> {
  return salvarMotivoDoDia(usuarioId, hojeEmSaoPaulo(), motivo, detalhe)
}

/** Grava (ou troca) o motivo de um dia, dentro da janela (JANELA_MOTIVO_DIAS). */
export async function salvarMotivoDoDia(usuarioId: string, data: string, motivo: string, detalhe: string): Promise<string | null> {
  if (!MOTIVOS_USO.some((m) => m.chave === motivo)) return "Escolha o motivo."
  if (!podeInformarMotivo(data, hojeEmSaoPaulo())) return `O motivo só pode ser informado para hoje ou para os últimos ${JANELA_MOTIVO_DIAS} dias.`
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { error } = await admin.from("pessoal_uso_justificativas").upsert(
    {
      emp_proprietaria_id: emp,
      usuario_id: usuarioId,
      data,
      motivo,
      detalhe: detalhe.trim().slice(0, 300) || null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "usuario_id,data" }
  )
  return error ? "Não foi possível salvar: " + mensagemErro(error) : null
}

// ── Cruzamento com o espelho de ponto ────────────────────────────────────────

export type AlertaUso = { texto: string; motivo: string | null }

/** Mês mais frequente nas datas do espelho (a competência do registro). */
function competenciaDasMarcacoes(m: MarcacoesEspelho | null): string | null {
  const conta = new Map<string, number>()
  for (const d of m?.dias ?? []) if (/^\d{4}-\d{2}/.test(d.data)) conta.set(d.data.slice(0, 7), (conta.get(d.data.slice(0, 7)) ?? 0) + 1)
  return [...conta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/**
 * Para cada registro de ponto (na mesma ordem), os dias do mês em que o
 * funcionário usou o sistema fora do horário sem marcação que cubra o uso
 * (data → alerta). Dia já conferido pela gestão não entra. Sem a tabela de
 * uso, ou sem jornada vinculada, o mapa vem vazio.
 */
export async function alertasDeUsoNasMarcacoes(
  regs: { funcionarioId: string | null; marcacoes: MarcacoesEspelho | null }[]
): Promise<Map<string, AlertaUso>[]> {
  const saida = regs.map(() => new Map<string, AlertaUso>())
  const porComp = new Map<string, number[]>()
  regs.forEach((r, i) => {
    const c = r.funcionarioId ? competenciaDasMarcacoes(r.marcacoes) : null
    if (c) porComp.set(c, [...(porComp.get(c) ?? []), i])
  })
  for (const [comp, idx] of porComp) {
    const p = periodoDoMes(comp)
    const ids = [...new Set(idx.map((i) => regs[i].funcionarioId!))]
    const blocos = await blocosDoPeriodo(ids, p)
    if (!blocos || blocos.size === 0) continue
    const comUso = ids.filter((id) => blocos.has(id))
    const [jornadas, afast, motivos] = await Promise.all([
      jornadasVinculadas(comUso),
      afastamentosDoPeriodo(comUso, p),
      justificativasDoPeriodo(comUso, p),
    ])
    const feriados = await feriadosDoPeriodo(comUso, p)
    for (const i of idx) {
      const { funcionarioId, marcacoes } = regs[i]
      const j = jornadas.get(funcionarioId!)
      if (!j || !blocos.has(funcionarioId!)) continue
      const dias = apurarUso(blocos.get(funcionarioId!)!, j.dias, {
        feriados: feriados(funcionarioId!),
        afastamentos: afast.get(funcionarioId!) ?? new Map(),
      })
      for (const d of dias) {
        if (d.foraTotal === 0 || d.data < p.de || d.data > p.ate) continue
        const doEspelho = marcacoes?.dias.find((x) => x.data === d.data)
        if (doEspelho?.conferido || marcacoes?.usoConferido?.includes(d.data)) continue
        const r = usoSemMarcacao(d, doEspelho?.marcacoes ?? [])
        if (r.minutos <= TOLERANCIA_DIARIA_MIN) continue
        const m = motivos.get(funcionarioId!)?.get(d.data)
        saida[i].set(d.data, { texto: textoUsoSemMarcacao(r), motivo: m ? rotuloMotivoUso(m) : null })
      }
    }
  }
  return saida
}

