import "server-only"

import { esquemaAusente, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { carregarBasePonto, competenciaDaRemessa, type BasePonto } from "@/lib/db/ponto-analise"
import { limitesJornada, listarAutorizacoes } from "@/lib/db/ponto-autorizacoes"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { motivosJustificativa } from "@/lib/db/ponto-justificativas"
import { jornadasVinculadas } from "@/lib/db/pessoal-sst"
import type { AutorizacaoHE } from "@/lib/ponto-autorizacoes"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { ocorrenciasDoMes, type ItemOcorrencia, type ResultadoOcorrencias } from "@/lib/ponto-ocorrencias"
import { ajustesManuais, classificarHe, contarPor, HE_ZERO, somarHe, type HeEmGrupos } from "@/lib/ponto-operacao"
import { escolherJornada } from "@/lib/ponto-recalculo"
import { compensacoesAutorizadas } from "@/lib/db/ponto-compensacoes"
import { semOcorrenciasCompensadas } from "@/lib/ponto-compensacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * GESTÃO CONTÍNUA DO PONTO (Onda 5 — 29/11/2026): as ocorrências de qualquer
 * registro (liberado ou não), a prévia do mês aberto para a gestão, as horas
 * extras em três grupos e os números da operação.
 */

type RegComMarcacoes = { id: string; remessaId: string; funcionarioId: string; marcacoes: MarcacoesEspelho }

/** Ocorrências de cada registro, com as mesmas regras da justificativa (Onda B). */
async function ocorrenciasDosRegistros(regs: RegComMarcacoes[]): Promise<Map<string, ResultadoOcorrencias>> {
  const out = new Map<string, ResultadoOcorrencias>()
  if (!regs.length) return out
  const pessoas = [...new Set(regs.map((r) => r.funcionarioId))]
  const datas = regs.flatMap((r) => r.marcacoes.dias.map((d) => d.data)).sort()
  const [regras, limites, auts, vinculadas, compensadas] = await Promise.all([
    regrasApuracaoPonto(),
    limitesJornada(),
    listarAutorizacoes({ funcionarioIds: pessoas }).catch(() => ({ disponivel: false, autorizacoes: [] as AutorizacaoHE[] })),
    jornadasVinculadas(pessoas).catch(() => new Map()),
    // Compensação do banco autorizada (19/12/2026): as mesmas regras da justificativa.
    compensacoesAutorizadas(pessoas, datas[0], datas[datas.length - 1]),
  ])
  for (const r of regs) {
    const vinc = vinculadas.get(r.funcionarioId)
    const jornada = escolherJornada(r.marcacoes, vinc ? { nome: vinc.nome, dias: vinc.dias } : null)
    const res = ocorrenciasDoMes(r.marcacoes, r.funcionarioId, regras, auts.autorizacoes, limites, jornada?.dias ?? null)
    out.set(r.id, {
      ...res,
      pendentes: res.pendentes
        .map((o) => ({ ...o, itens: semOcorrenciasCompensadas(o.itens, compensadas.get(`${r.funcionarioId}|${o.data}`) ?? null) }))
        .filter((o) => o.itens.length > 0),
    })
  }
  return out
}

/** Dias com justificativa aprovada: funcionarioId → datas. */
async function diasAprovados(pessoas: string[]): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>()
  if (!pessoas.length) return out
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linhas = await lerEmLotesPorIds<Record<string, unknown>>(pessoas, (fatia, de, ate) =>
    admin.from("pessoal_ponto_justificativas").select("funcionario_id, data").eq("emp_proprietaria_id", emp).eq("situacao", "aprovada").in("funcionario_id", fatia).order("id").range(de, ate)
  ).catch(() => [])
  for (const l of linhas) {
    const f = String(l.funcionario_id)
    if (!out.has(f)) out.set(f, new Set())
    out.get(f)!.add(String(l.data))
  }
  return out
}

async function registrosComMarcacoes(ids: string[]): Promise<RegComMarcacoes[]> {
  if (!ids.length) return []
  const admin = await createAdminClient()
  const linhas = await lerEmLotesPorIds<Record<string, unknown>>(ids, (fatia, de, ate) =>
    admin.from("pessoal_registro_ponto").select("id, remessa_id, funcionario_id, marcacoes").in("id", fatia).order("id").range(de, ate)
  )
  return linhas
    .filter((r) => texto(r.funcionario_id) && r.marcacoes && Array.isArray((r.marcacoes as MarcacoesEspelho).dias) && (r.marcacoes as MarcacoesEspelho).dias.length)
    .map((r) => ({ id: String(r.id), remessaId: String(r.remessa_id), funcionarioId: String(r.funcionario_id), marcacoes: r.marcacoes as MarcacoesEspelho }))
}

/**
 * Hora extra em três grupos por registro (id → grupos). Registro sem as
 * marcações dia a dia (espelhos antigos) não entra.
 */
export async function heEmGruposDosRegistros(registroIds: string[]): Promise<Map<string, HeEmGrupos>> {
  return heEmGruposDe(await registrosComMarcacoes(registroIds))
}

/** O mesmo, com as marcações já lidas (a Operação as usa também para os ajustes). */
async function heEmGruposDe(regs: RegComMarcacoes[]): Promise<Map<string, HeEmGrupos>> {
  const [ocs, aprovados] = await Promise.all([ocorrenciasDosRegistros(regs), diasAprovados([...new Set(regs.map((r) => r.funcionarioId))])])
  const out = new Map<string, HeEmGrupos>()
  for (const r of regs) {
    const res = ocs.get(r.id)
    if (res && !res.semJornada) out.set(r.id, classificarHe(res, aprovados.get(r.funcionarioId) ?? new Set()))
  }
  return out
}

// ── Prévia do mês aberto (só gestão e coordenador) ─────────────────────────

export type DiaPrevia = {
  funcionarioId: string
  nome: string
  remessa: string
  remessaId: string
  registroId: string
  data: string
  itens: ItemOcorrencia[]
  heMin: number
  autorizacaoId: string | null
}

/**
 * Ocorrências dos registros AINDA NÃO LIBERADOS das remessas abertas (o AFD
 * importado no meio do mês, por exemplo): a gestão age antes do fechamento.
 * O funcionário só é cobrado quando o espelho é liberado.
 */
export async function previaDoMes(funcionarioIds?: string[]): Promise<{ dias: DiaPrevia[]; registros: number }> {
  if (funcionarioIds && !funcionarioIds.length) return { dias: [], registros: 0 }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: rems } = await admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa, mes_referencia_os, ano_referencia_os, finalizada").eq("emp_proprietaria_id", emp)
  const abertas = ((rems ?? []) as Record<string, unknown>[]).filter((r) => r.finalizada !== true && competenciaDaRemessa(r))
  if (!abertas.length) return { dias: [], registros: 0 }
  const nomeRem = new Map(abertas.map((r) => [String(r.id), texto(r.nome_remessa) ?? "(sem nome)"]))
  const linhas = await lerEmLotesPorIds<Record<string, unknown>>([...nomeRem.keys()], (fatia, de, ate) => {
    let q = admin.from("pessoal_registro_ponto").select("id, remessa_id, funcionario_id, marcacoes, liberado").in("remessa_id", fatia).not("liberado", "is", true)
    if (funcionarioIds) q = q.in("funcionario_id", funcionarioIds)
    return q.order("id").range(de, ate)
  })
  const regs = linhas
    .filter((r) => texto(r.funcionario_id) && r.marcacoes && ((r.marcacoes as MarcacoesEspelho).dias ?? []).length)
    .map((r) => ({ id: String(r.id), remessaId: String(r.remessa_id), funcionarioId: String(r.funcionario_id), marcacoes: r.marcacoes as MarcacoesEspelho }))
  const [ocs, nomes] = await Promise.all([ocorrenciasDosRegistros(regs), nomesDosUsuarios([...new Set(regs.map((r) => r.funcionarioId))])])
  const dias: DiaPrevia[] = []
  for (const r of regs) {
    for (const o of ocs.get(r.id)?.pendentes ?? []) {
      dias.push({
        ...o,
        funcionarioId: r.funcionarioId,
        nome: nomes.get(r.funcionarioId) ?? "(sem nome)",
        remessa: nomeRem.get(r.remessaId) ?? "",
        remessaId: r.remessaId,
        registroId: r.id,
      })
    }
  }
  dias.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR") || a.data.localeCompare(b.data))
  return { dias, registros: regs.length }
}

// ── Indicadores da operação ─────────────────────────────────────────────────

export type IndicadoresOperacao = {
  de: string
  ate: string
  he: HeEmGrupos
  /** Registros com marcações dia a dia (base da hora extra em grupos) / total de registros do período. */
  registrosComBase: number
  registros: number
  porMes: { competencia: string; he: HeEmGrupos; ajustes: number }[]
  porDepartamento: { nome: string; he: HeEmGrupos; ajustes: number; pessoas: number }[]
  ajustesPorPessoa: { funcionarioId: string; nome: string; departamento: string; ajustes: number; naoMin: number }[]
  motivos: { chave: string; rotulo: string; total: number }[]
  justificativas: { total: number; foraDoPrazo: number; recusadas: number; aDecidir: number }
  contestacoes: { total: number; mantidas: number; aceitas: number; abertas: number }
}

const compDeData = (d: string) => d.slice(0, 7)
const ultimoDiaDe = (c: string) => new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5, 7)), 0)).toISOString().slice(0, 10)

/** Os números da operação do ponto no período (AAAA-MM a AAAA-MM). */
export async function indicadoresOperacao(
  de: string,
  ate: string,
  departamento?: string | null,
  /** A base que a página já carregou (sem jornada basta); sem ela, carrega. */
  baseCarregada?: BasePonto
): Promise<IndicadoresOperacao> {
  // Item 41 (Onda 4): antes, a base completa era lida duas vezes (página e
  // aqui) e as marcações do período outras duas (grupos e ajustes).
  const base = baseCarregada ?? (await carregarBasePonto({ jornada: false }))
  const doPeriodo = base.registros.filter((r) => r.competencia >= de && r.competencia <= ate && (!departamento || r.departamento.chave === departamento))
  const regs = await registrosComMarcacoes(doPeriodo.map((r) => r.id))
  const grupos = await heEmGruposDe(regs)
  const ajustesDe = new Map(regs.map((r) => [r.id, ajustesManuais(r.marcacoes.ajustes).length]))

  const porMes = new Map<string, { he: HeEmGrupos; ajustes: number }>()
  const porDep = new Map<string, { he: HeEmGrupos; ajustes: number; pessoas: Set<string> }>()
  const porPessoa = new Map<string, { nome: string; departamento: string; ajustes: number; naoMin: number }>()
  let total = { ...HE_ZERO }
  for (const r of doPeriodo) {
    const g = grupos.get(r.id) ?? HE_ZERO
    const aj = ajustesDe.get(r.id) ?? 0
    total = somarHe(total, g)
    const m = porMes.get(r.competencia) ?? { he: { ...HE_ZERO }, ajustes: 0 }
    porMes.set(r.competencia, { he: somarHe(m.he, g), ajustes: m.ajustes + aj })
    const d = porDep.get(r.departamento.nome) ?? { he: { ...HE_ZERO }, ajustes: 0, pessoas: new Set<string>() }
    d.pessoas.add(r.funcionarioId)
    porDep.set(r.departamento.nome, { he: somarHe(d.he, g), ajustes: d.ajustes + aj, pessoas: d.pessoas })
    const p = porPessoa.get(r.funcionarioId) ?? { nome: r.nome, departamento: r.departamento.nome, ajustes: 0, naoMin: 0 }
    porPessoa.set(r.funcionarioId, { ...p, ajustes: p.ajustes + aj, naoMin: p.naoMin + g.naoMin })
  }

  // Justificativas e contestações do período (pelo dia justificado / pelo mês da remessa).
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const pessoas = new Set(doPeriodo.map((r) => r.funcionarioId))
  const [js, cs, catalogo] = await Promise.all([
    admin.from("pessoal_ponto_justificativas").select("funcionario_id, data, motivo, situacao, fora_do_prazo").eq("emp_proprietaria_id", emp).gte("data", `${de}-01`).lte("data", ultimoDiaDe(ate)).range(0, 9999),
    admin.from("pessoal_ponto_ciencias").select("funcionario_id, remessa_id, resposta, decisao").eq("emp_proprietaria_id", emp).eq("resposta", "contesto").range(0, 9999),
    motivosJustificativa().catch(() => []),
  ])
  const jList = ((js.error && esquemaAusente(js.error) ? [] : js.data) ?? []).filter((j) => pessoas.has(String(j.funcionario_id)) && compDeData(String(j.data)) >= de)
  const remsDoPeriodo = new Set(doPeriodo.map((r) => r.remessaId))
  const cList = ((cs.error ? [] : cs.data) ?? []).filter((c) => remsDoPeriodo.has(String(c.remessa_id)) && c.decisao !== "substituida")
  const rotulo = (c: string) => catalogo.find((m) => m.chave === c)?.rotulo ?? c

  return {
    de,
    ate,
    he: total,
    registrosComBase: doPeriodo.filter((r) => grupos.has(r.id)).length,
    registros: doPeriodo.length,
    porMes: [...porMes].map(([competencia, v]) => ({ competencia, ...v })).sort((a, b) => a.competencia.localeCompare(b.competencia)),
    porDepartamento: [...porDep]
      .map(([nome, v]) => ({ nome, he: v.he, ajustes: v.ajustes, pessoas: v.pessoas.size }))
      .sort((a, b) => b.he.naoMin - a.he.naoMin || a.nome.localeCompare(b.nome, "pt-BR")),
    ajustesPorPessoa: [...porPessoa]
      .map(([funcionarioId, v]) => ({ funcionarioId, ...v }))
      .filter((p) => p.ajustes > 0 || p.naoMin > 0)
      .sort((a, b) => b.ajustes - a.ajustes || b.naoMin - a.naoMin)
      .slice(0, 20),
    motivos: contarPor(jList, (j) => texto(j.motivo)).map((m) => ({ ...m, rotulo: rotulo(m.chave) })),
    justificativas: {
      total: jList.length,
      foraDoPrazo: jList.filter((j) => j.fora_do_prazo === true).length,
      recusadas: jList.filter((j) => j.situacao === "recusada").length,
      aDecidir: jList.filter((j) => j.situacao === "enviada").length,
    },
    contestacoes: {
      total: cList.length,
      mantidas: cList.filter((c) => c.decisao === "mantida").length,
      aceitas: cList.filter((c) => c.decisao === "aceita").length,
      abertas: cList.filter((c) => !c.decisao).length,
    },
  }
}
