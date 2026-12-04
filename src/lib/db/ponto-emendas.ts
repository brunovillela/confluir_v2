import "server-only"

import { esquemaAusente, texto } from "@/lib/db/comum"
import { cadastroFeriados, sedeDoFuncionario } from "@/lib/db/feriados"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { jornadasVinculadas } from "@/lib/db/pessoal-sst"
import { nomesFeriadosNacionais } from "@/lib/feriados"
import { diasDoFeriado, valeNaSede } from "@/lib/feriados-locais"
import { minutosDoDiaJornada } from "@/lib/pessoal-sst-constantes"
import {
  abonosDeCostume,
  calcularCompensacao,
  JORNADA_PADRAO,
  rotuloCarga,
  somarDias,
  sugestoesDeEmenda,
  type Compensacao,
} from "@/lib/ponto-emendas"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * EMENDAS DE FERIADO (01/12/2026): o período de compensação, os dias de
 * emenda e de abono, as sugestões e a compensação de cada funcionário. A
 * conta é de lib/ponto-emendas (pura).
 */

export type TipoDiaEmenda = "emenda" | "abono"

export type DiaEmenda = { id: string; data: string; tipo: TipoDiaEmenda; motivo: string | null; sedeIds: string[] }

export type PeriodoEmendas = {
  id: string
  nome: string
  inicio: string
  fim: string
  diasFerias: number
  /** linear: uma conta por carga horária; funcionario: a conta de cada pessoa. */
  modo: ModoEmendas
  /** Feriados que entram na conta e nas sugestões. */
  feriados: AbrangenciaFeriado[]
  observacao: string | null
  dias: DiaEmenda[]
}

export type ModoEmendas = "linear" | "funcionario"
export type AbrangenciaFeriado = "nacional" | "estadual" | "municipal"
export const ABRANGENCIAS: AbrangenciaFeriado[] = ["nacional", "estadual", "municipal"]
const lerFeriados = (v: unknown): AbrangenciaFeriado[] =>
  Array.isArray(v) ? ABRANGENCIAS.filter((a) => v.includes(a)) : ["nacional", "estadual"]

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

function mapaDia(r: Record<string, unknown>): DiaEmenda {
  return {
    id: String(r.id),
    data: String(r.data),
    tipo: r.tipo === "abono" ? "abono" : "emenda",
    motivo: texto(r.motivo),
    sedeIds: Array.isArray(r.sede_ids) ? r.sede_ids.map(String) : [],
  }
}

export async function listarPeriodosEmendas(): Promise<{ disponivel: boolean; periodos: PeriodoEmendas[] }> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_ponto_emendas")
    .select("id, nome, inicio, fim, dias_ferias, modo, feriados, observacao, pessoal_ponto_emendas_dias(id, data, tipo, motivo, sede_ids)")
    .eq("emp_proprietaria_id", emp)
    .order("inicio", { ascending: false })
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, periodos: [] }
    throw new Error(`Falha ao ler as emendas: ${mensagemErro(error)}`)
  }
  return {
    disponivel: true,
    periodos: (data ?? []).map((r) => ({
      id: String(r.id),
      nome: String(r.nome),
      inicio: String(r.inicio),
      fim: String(r.fim),
      diasFerias: Number(r.dias_ferias ?? 30),
      modo: r.modo === "funcionario" ? ("funcionario" as const) : ("linear" as const),
      feriados: lerFeriados(r.feriados),
      observacao: texto(r.observacao),
      dias: ((r.pessoal_ponto_emendas_dias ?? []) as Record<string, unknown>[]).map(mapaDia).sort((a, b) => a.data.localeCompare(b.data)),
    })),
  }
}

export async function periodoEmendas(id: string): Promise<PeriodoEmendas | null> {
  const { periodos } = await listarPeriodosEmendas()
  return periodos.find((p) => p.id === id) ?? null
}

export type DadosPeriodo = {
  nome: string
  inicio: string
  fim: string
  diasFerias: number
  modo: ModoEmendas
  feriados: AbrangenciaFeriado[]
  observacao: string | null
}

export async function salvarPeriodoEmendas(id: string | null, d: DadosPeriodo, usuarioId: string): Promise<{ erro?: string; id?: string }> {
  if (!d.nome.trim()) return { erro: "Dê um nome ao período (ex.: Emendas de 2027)." }
  if (!ISO.test(d.inicio) || !ISO.test(d.fim)) return { erro: "Informe o início e o fim do período." }
  if (d.fim < d.inicio) return { erro: "O fim vem antes do início." }
  if (Date.parse(d.fim) - Date.parse(d.inicio) > 731 * 86_400_000) return { erro: "O período vai até dois anos." }
  if (!Number.isInteger(d.diasFerias) || d.diasFerias < 0 || d.diasFerias > 60) return { erro: "Dias de férias: de 0 a 60." }
  const { admin, emp } = await ctx()
  const campos = {
    nome: d.nome.trim(),
    inicio: d.inicio,
    fim: d.fim,
    dias_ferias: d.diasFerias,
    modo: d.modo,
    feriados: ABRANGENCIAS.filter((a) => d.feriados.includes(a)),
    observacao: d.observacao?.trim() || null,
  }
  if (id) {
    // Dia fora do novo período deixaria de contar sem aviso: barra antes.
    const atual = await periodoEmendas(id)
    if (!atual) return { erro: "Período não encontrado." }
    const fora = atual.dias.filter((x) => x.data < d.inicio || x.data > d.fim)
    if (fora.length) return { erro: `${fora.length} dia(s) lançado(s) ficariam fora do período: remova-os antes.` }
    const { error } = await admin.from("pessoal_ponto_emendas").update({ ...campos, updated_at: new Date().toISOString() }).eq("id", id).eq("emp_proprietaria_id", emp)
    return error ? { erro: mensagemErro(error) } : { id }
  }
  const { data, error } = await admin
    .from("pessoal_ponto_emendas")
    .insert({ ...campos, emp_proprietaria_id: emp, criado_por: usuarioId })
    .select("id")
    .single()
  if (error || !data) return { erro: mensagemErro(error) }
  return { id: String(data.id) }
}

export async function excluirPeriodoEmendas(id: string): Promise<{ erro?: string }> {
  const { admin, emp } = await ctx()
  const { error } = await admin.from("pessoal_ponto_emendas").delete().eq("id", id).eq("emp_proprietaria_id", emp)
  return error ? { erro: mensagemErro(error) } : {}
}

export async function adicionarDiasEmenda(
  emendaId: string,
  dias: { data: string; tipo: TipoDiaEmenda; motivo: string | null; sedeIds: string[] }[],
  usuarioId: string
): Promise<{ erro?: string; n?: number }> {
  const p = await periodoEmendas(emendaId)
  if (!p) return { erro: "Período não encontrado." }
  const validos = dias.filter((d) => ISO.test(d.data))
  if (!validos.length) return { erro: "Informe o dia." }
  const fora = validos.filter((d) => d.data < p.inicio || d.data > p.fim)
  if (fora.length) return { erro: "O dia precisa estar dentro do período." }
  const ja = new Set(p.dias.map((d) => d.data))
  const repetidos = validos.filter((d) => ja.has(d.data))
  if (repetidos.length === validos.length) return { erro: "Este dia já está no período." }
  const { admin, emp } = await ctx()
  const linhas = validos
    .filter((d) => !ja.has(d.data))
    .map((d) => ({
      emp_proprietaria_id: emp,
      emenda_id: emendaId,
      data: d.data,
      tipo: d.tipo,
      motivo: d.motivo?.trim() || null,
      sede_ids: d.sedeIds,
      criado_por: usuarioId,
    }))
  const { error } = await admin.from("pessoal_ponto_emendas_dias").insert(linhas)
  return error ? { erro: mensagemErro(error) } : { n: linhas.length }
}

export async function removerDiaEmenda(id: string): Promise<{ erro?: string }> {
  const { admin, emp } = await ctx()
  const { error } = await admin.from("pessoal_ponto_emendas_dias").delete().eq("id", id).eq("emp_proprietaria_id", emp)
  return error ? { erro: mensagemErro(error) } : {}
}

/**
 * Os feriados que o período considera (nacionais, estaduais e/ou municipais):
 * data → { nome, sedes } (sedes vazio = todas). `sedeId` undefined = de todas
 * as sedes juntas (as sugestões e o modo linear); senão, os da sede da pessoa.
 */
async function feriadosConsiderados(
  p: Pick<PeriodoEmendas, "inicio" | "fim" | "feriados">,
  sedeId?: string | null
): Promise<Map<string, { nome: string; sedeIds: string[] }>> {
  const out = new Map<string, { nome: string; sedeIds: string[] }>()
  if (p.feriados.includes("nacional"))
    for (let ano = Number(p.inicio.slice(0, 4)); ano <= Number(p.fim.slice(0, 4)); ano++)
      for (const [d, nome] of nomesFeriadosNacionais(ano)) if (d >= p.inicio && d <= p.fim) out.set(d, { nome, sedeIds: [] })
  const c = await cadastroFeriados()
  const sedeUnica = c.sedes.length === 1 ? c.sedes[0].id : null
  for (const f of c.feriados) {
    if (!p.feriados.includes(f.abrangencia)) continue
    if (sedeId !== undefined && !valeNaSede(f, sedeId, sedeUnica)) continue
    for (const d of diasDoFeriado(f, p.inicio, p.fim)) {
      const ja = out.get(d)
      if (!ja) out.set(d, { nome: f.nome, sedeIds: f.sedeIds })
      // O mesmo dia em sedes diferentes: junta as sedes (vazio = todas, fica).
      else if (ja.sedeIds.length && f.sedeIds.length) ja.sedeIds = [...new Set([...ja.sedeIds, ...f.sedeIds])]
      else ja.sedeIds = []
    }
  }
  return out
}

export type Sugestao = { data: string; motivo: string; sedeIds: string[] }

/**
 * Pontes de um dia no período ainda não lançadas, pelos feriados que o
 * período considera e pelos abonos lançados. A ponte de um feriado de
 * algumas sedes vale só nelas.
 */
export async function sugestoesDoPeriodo(p: PeriodoEmendas): Promise<Sugestao[]> {
  const feriados = await feriadosConsiderados(p)
  const folgas = new Map([...feriados].map(([d, f]) => [d, f.nome]))
  const sedesDoDia = new Map([...feriados].map(([d, f]) => [d, f.sedeIds]))
  for (const d of p.dias)
    if (d.tipo === "abono") {
      folgas.set(d.data, d.motivo ?? "Abono")
      sedesDoDia.set(d.data, d.sedeIds)
    }
  // Todas as sedes ([]) se algum vizinho vale em todas; senão, as sedes dos vizinhos.
  const sedesDe = (dias: string[]) => {
    const listas = dias.filter((d) => folgas.has(d)).map((d) => sedesDoDia.get(d) ?? [])
    return listas.some((l) => !l.length) ? [] : [...new Set(listas.flat())]
  }
  const ja = new Set(p.dias.map((d) => d.data))
  return sugestoesDeEmenda(p.inicio, p.fim, folgas)
    .filter((s) => !ja.has(s.data))
    .map((s) => ({ ...s, sedeIds: sedesDe([somarDias(s.data, -1), somarDias(s.data, 1)]) }))
}

/**
 * Abonos de costume ainda não lançados (véspera de Natal, de Ano-Novo,
 * Cinzas): não são feriado; a gestão aponta os que a entidade concede.
 */
export async function abonosSugeridos(p: PeriodoEmendas): Promise<{ data: string; motivo: string }[]> {
  const feriados = new Set((await feriadosConsiderados(p)).keys())
  const carnaval: string[] = []
  for (let ano = Number(p.inicio.slice(0, 4)); ano <= Number(p.fim.slice(0, 4)); ano++)
    for (const [d, nome] of nomesFeriadosNacionais(ano)) {
      feriados.add(d)
      if (nome === "Carnaval") carnaval.push(d)
    }
  const ja = new Set(p.dias.map((d) => d.data))
  return abonosDeCostume(p.inicio, p.fim, feriados, carnaval).filter((a) => !ja.has(a.data))
}

export type LinhaCompensacao = Compensacao & {
  funcionarioId: string
  nome: string
  departamento: string | null
  ativo: boolean
  jornadaNome: string | null
  /** A carga semanal da pessoa ("Seg–Sex 8 h"): no modo linear, o grupo. */
  carga: string
  sede: string | null
}

export type GrupoCarga = Compensacao & { carga: string; pessoas: number }

/**
 * A compensação no período, pelo modo escolhido:
 *  - linear: uma conta por carga horária — o período inteiro, os feriados
 *    considerados de todas as sedes juntas, as férias cheias; todos da mesma
 *    jornada compensam os mesmos minutos (admissão e sede não mudam a conta);
 *  - funcionario: a conta de cada pessoa — a jornada, os feriados da sede dela,
 *    o vínculo no período e as férias proporcionais.
 */
export async function compensacaoDoPeriodo(p: PeriodoEmendas): Promise<{ linhas: LinhaCompensacao[]; grupos: GrupoCarga[] }> {
  const funcs = (await funcionariosDaArea()).filter((f) => (!f.admissao || f.admissao <= p.fim) && (!f.demissao || f.demissao >= p.inicio))
  if (!funcs.length) return { linhas: [], grupos: [] }
  const ids = funcs.map((f) => f.usuarioId)
  const [jornadas, c] = await Promise.all([jornadasVinculadas(ids), cadastroFeriados()])
  const sedeUnica = c.sedes.length === 1 ? c.sedes[0].id : null
  const nomeSede = new Map(c.sedes.map((s) => [s.id, s.nome]))
  const linear = p.modo === "linear"
  const geral = linear ? new Set((await feriadosConsiderados(p)).keys()) : null
  const porSede = new Map<string, Set<string>>()
  const feriadosDa = async (sede: string | null) => {
    const k = sede ?? "-"
    if (!porSede.has(k)) porSede.set(k, new Set((await feriadosConsiderados(p, sede)).keys()))
    return porSede.get(k)!
  }
  const linhas: LinhaCompensacao[] = []
  for (const f of funcs) {
    const sede = sedeDoFuncionario(c, f.usuarioId).sedeId
    // No linear, emenda de algumas sedes vale para todos (a conta é uma só).
    const vale = (d: DiaEmenda) => linear || valeNaSede(d, sede, sedeUnica)
    const j = jornadas.get(f.usuarioId)
    const cargaDias = (j?.dias ?? []).map((d) => ({ dia_semana: d.dia_semana, minutos: minutosDoDiaJornada(d) }))
    const comp = calcularCompensacao({
      de: p.inicio,
      ate: p.fim,
      admissao: linear ? null : f.admissao,
      demissao: linear ? null : f.demissao,
      jornada: cargaDias,
      feriados: geral ?? (await feriadosDa(sede)),
      abonos: new Set(p.dias.filter((d) => d.tipo === "abono" && vale(d)).map((d) => d.data)),
      emendas: new Set(p.dias.filter((d) => d.tipo === "emenda" && vale(d)).map((d) => d.data)),
      diasFerias: p.diasFerias,
    })
    linhas.push({
      ...comp,
      funcionarioId: f.usuarioId,
      nome: f.nome,
      departamento: f.departamento,
      ativo: f.ativo,
      jornadaNome: j?.nome ?? null,
      carga: rotuloCarga(comp.jornadaPadrao ? JORNADA_PADRAO : cargaDias),
      sede: (sede ?? sedeUnica) ? (nomeSede.get((sede ?? sedeUnica)!) ?? null) : null,
    })
  }
  linhas.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  // Os grupos por carga (no linear, a conta de cada um; no por funcionário, só a contagem).
  const grupos = new Map<string, GrupoCarga>()
  for (const l of linhas.filter((x) => x.ativo)) {
    const g = grupos.get(l.carga)
    if (g) g.pessoas++
    else grupos.set(l.carga, { ...l, carga: l.carga, pessoas: 1 })
  }
  return { linhas, grupos: [...grupos.values()].sort((a, b) => b.pessoas - a.pessoas) }
}

/**
 * Para o ponto: dias de emenda e de abono de cada pessoa no período, já no
 * texto que a apuração entende — "Compensado — …" (as horas são compensadas
 * nos outros dias) e "Abono — …". Sem a tabela (antes da migração), vazio.
 */
export async function emendasPorPessoa(ids: string[], de: string, ate: string): Promise<Map<string, Map<string, string>>> {
  const out = new Map<string, Map<string, string>>()
  if (!ids.length) return out
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_ponto_emendas_dias")
    .select("data, tipo, motivo, sede_ids")
    .eq("emp_proprietaria_id", emp)
    .gte("data", de)
    .lte("data", ate)
  // Erro de leitura sobe (04/12/2026): quem grava horas precisa saber; as telas de consulta toleram.
  if (error && !esquemaAusente(error)) throw new Error(`Falha ao ler as emendas: ${mensagemErro(error)}`)
  if (error || !data?.length) return out
  const dias = data.map(mapaDia)
  const c = await cadastroFeriados()
  const sedeUnica = c.sedes.length === 1 ? c.sedes[0].id : null
  for (const id of ids) {
    const sede = sedeDoFuncionario(c, id).sedeId
    const m = new Map<string, string>()
    for (const d of dias) {
      if (!valeNaSede(d, sede, sedeUnica)) continue
      m.set(d.data, d.tipo === "abono" ? `Abono — ${d.motivo ?? "abono concedido"}` : `Compensado — ${d.motivo ?? "emenda de feriado"}`)
    }
    if (m.size) out.set(id, m)
  }
  return out
}
