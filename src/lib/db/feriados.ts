import "server-only"

import { cache } from "react"

import { esquemaAusente, texto } from "@/lib/db/comum"
import { type FeriadoLocal, feriadosDaPessoa, sedeDaLotacao } from "@/lib/feriados-locais"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * FERIADOS ESTADUAIS E MUNICIPAIS (29/11/2026): o cadastro por sede
 * (pessoal_feriados) e a sede de cada funcionário (pessoal_funcionario_sede).
 * A regra de quem ganha qual feriado está em lib/feriados-locais.
 */

export type SedeFeriado = { id: string; nome: string; cidade: string | null; estado: string | null }

export type CadastroFeriados = {
  disponivel: boolean
  feriados: FeriadoLocal[]
  sedes: SedeFeriado[]
  /** funcionarioId → sedeId (definida à mão) */
  locais: Map<string, string>
  /** funcionarioId → sedeId pela lotação do vínculo (o ativo; senão, o mais recente) — 30/11/2026 */
  porLotacao: Map<string, string>
}

/** A sede da pessoa: a definida à mão; senão, a da lotação do vínculo. */
export function sedeDoFuncionario(c: CadastroFeriados, funcionarioId: string): { sedeId: string | null; pelaLotacao: boolean } {
  const definida = c.locais.get(funcionarioId)
  if (definida) return { sedeId: definida, pelaLotacao: false }
  const lot = c.porLotacao.get(funcionarioId)
  return lot ? { sedeId: lot, pelaLotacao: true } : { sedeId: null, pelaLotacao: false }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/

function mapaFeriado(r: Record<string, unknown>): FeriadoLocal {
  return {
    id: String(r.id),
    data: String(r.data),
    nome: String(r.nome),
    abrangencia: r.abrangencia === "estadual" ? "estadual" : "municipal",
    recorrente: r.recorrente !== false,
    sedeIds: Array.isArray(r.sede_ids) ? r.sede_ids.map(String) : [],
  }
}

export const cadastroFeriados = cache(async (): Promise<CadastroFeriados> => {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [f, s, l, v] = await Promise.all([
    admin.from("pessoal_feriados").select("id, data, nome, abrangencia, recorrente, sede_ids").eq("emp_proprietaria_id", emp).order("data"),
    admin.from("empresa_sede").select("id, nome, cidade, estado").eq("emp_proprietaria_id", emp).order("nome"),
    admin.from("pessoal_funcionario_sede").select("funcionario_id, sede_id").eq("emp_proprietaria_id", emp).range(0, 4999),
    admin.from("vinculos_trabalhistas").select("trabalhador_id, lotacao").eq("empregador_id", emp).not("lotacao", "is", null).order("contrato_demissao", { ascending: false, nullsFirst: true }).range(0, 4999),
  ])
  const sedes = (s.data ?? []).map((r) => ({ id: String(r.id), nome: texto(r.nome) ?? "(sem nome)", cidade: texto(r.cidade), estado: texto(r.estado) }))
  const porLotacao = new Map<string, string>()
  for (const r of v.data ?? []) {
    const sede = sedeDaLotacao(texto(r.lotacao), sedes)
    if (sede && r.trabalhador_id && !porLotacao.has(String(r.trabalhador_id))) porLotacao.set(String(r.trabalhador_id), sede)
  }
  if (f.error || l.error) {
    if (esquemaAusente(f.error ?? l.error)) return { disponivel: false, feriados: [], sedes, locais: new Map(), porLotacao }
    throw new Error(`Falha ao ler os feriados: ${(f.error ?? l.error)?.message}`)
  }
  return {
    disponivel: true,
    feriados: (f.data ?? []).map(mapaFeriado),
    sedes,
    locais: new Map((l.data ?? []).map((r) => [String(r.funcionario_id), String(r.sede_id)])),
    porLotacao,
  }
})

/**
 * Feriados (nacionais + locais) de cada pessoa no período: funcionarioId →
 * (data → nome). Sem o cadastro (antes da migração), só os nacionais.
 */
export async function feriadosPorPessoa(ids: string[], de: string, ate: string): Promise<Map<string, Map<string, string>>> {
  const c = await cadastroFeriados()
  const sedeUnica = c.sedes.length === 1 ? c.sedes[0].id : null
  const out = new Map<string, Map<string, string>>()
  const porSede = new Map<string, Map<string, string>>()
  for (const id of ids) {
    const sede = sedeDoFuncionario(c, id).sedeId
    const chave = sede ?? "-"
    if (!porSede.has(chave)) porSede.set(chave, feriadosDaPessoa(c.feriados, sede, sedeUnica, de, ate))
    out.set(id, porSede.get(chave)!)
  }
  return out
}

export type DadosFeriado = { data: string; nome: string; abrangencia: string; recorrente: boolean; sedeIds: string[] }

function validar(d: DadosFeriado, sedes: SedeFeriado[]): string | null {
  if (!ISO.test(d.data)) return "Informe o dia do feriado."
  if (!d.nome.trim()) return "Informe o nome do feriado."
  if (!["estadual", "municipal"].includes(d.abrangencia)) return "Escolha se o feriado é estadual ou municipal."
  const validas = new Set(sedes.map((s) => s.id))
  if (d.sedeIds.some((id) => !validas.has(id))) return "Sede inválida."
  return null
}

export async function salvarFeriado(id: string | null, d: DadosFeriado, usuarioId: string): Promise<{ erro?: string }> {
  const c = await cadastroFeriados()
  if (!c.disponivel) return { erro: "O cadastro de feriados ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados)." }
  const erro = validar(d, c.sedes)
  if (erro) return { erro }
  // Todas as sedes marcadas = vale em todas (vazio).
  const sedeIds = d.sedeIds.length >= c.sedes.length ? [] : [...new Set(d.sedeIds)]
  const repetido = c.feriados.find(
    (f) => f.id !== id && (f.recorrente || d.recorrente ? f.data.slice(5) === d.data.slice(5) : f.data === d.data) && (!f.sedeIds.length || !sedeIds.length || f.sedeIds.some((s) => sedeIds.includes(s)))
  )
  if (repetido) return { erro: `Já há um feriado nesse dia para essa sede: ${repetido.nome}.` }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linha = { data: d.data, nome: d.nome.trim(), abrangencia: d.abrangencia, recorrente: d.recorrente, sede_ids: sedeIds }
  const { error } = id
    ? await admin.from("pessoal_feriados").update(linha).eq("id", id).eq("emp_proprietaria_id", emp)
    : await admin.from("pessoal_feriados").insert({ ...linha, emp_proprietaria_id: emp, criado_por: usuarioId })
  if (error) return { erro: `Não foi possível gravar: ${mensagemErro(error)}` }
  return {}
}

export async function excluirFeriado(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("pessoal_feriados").delete().eq("id", id).eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Não foi possível excluir: ${mensagemErro(error)}` } : {}
}

/** Define (ou tira, com sedeId vazio) a sede de vários funcionários de uma vez. */
export async function definirSedes(funcionarioIds: string[], sedeId: string | null, usuarioId: string): Promise<{ erro?: string; n?: number }> {
  if (!funcionarioIds.length) return { erro: "Marque ao menos um funcionário." }
  const c = await cadastroFeriados()
  if (!c.disponivel) return { erro: "O cadastro de feriados ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados)." }
  if (sedeId && !c.sedes.some((s) => s.id === sedeId)) return { erro: "Sede inválida." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  if (!sedeId) {
    const { error } = await admin.from("pessoal_funcionario_sede").delete().eq("emp_proprietaria_id", emp).in("funcionario_id", funcionarioIds)
    return error ? { erro: mensagemErro(error) } : { n: funcionarioIds.length }
  }
  const { error } = await admin.from("pessoal_funcionario_sede").upsert(
    funcionarioIds.map((f) => ({ emp_proprietaria_id: emp, funcionario_id: f, sede_id: sedeId, atualizado_por: usuarioId, updated_at: new Date().toISOString() })),
    { onConflict: "emp_proprietaria_id,funcionario_id" }
  )
  return error ? { erro: `Não foi possível gravar: ${mensagemErro(error)}` } : { n: funcionarioIds.length }
}
