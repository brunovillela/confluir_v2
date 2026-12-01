import "server-only"

import { lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { competenciaDaRemessa } from "@/lib/db/ponto-analise"
import { cienciasDaRemessa } from "@/lib/db/ponto-ciencia"
import { motivosJustificativa } from "@/lib/db/ponto-justificativas"
import { heEmGruposDosRegistros } from "@/lib/db/ponto-operacao"
import { ROTULO_CIENCIA, type RespostaCiencia, type SituacaoCiencia } from "@/lib/ponto-ciencia"
import type { AjusteMarcacao, MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"
import { comAfastamentos } from "@/lib/ponto-afastamentos"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import type { HeEmGrupos } from "@/lib/ponto-operacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * DOSSIÊ DO PONTO PARA FISCALIZAÇÃO (Onda 5 — 29/11/2026): por funcionário e
 * mês, tudo o que sustenta o espelho — as marcações tratadas, as batidas
 * originais do relógio (AFD), cada ajuste com quem/quando/por quê, as
 * justificativas e decisões, as horas e a ciência do funcionário. O anexo de
 * saúde não sai: só a indicação de que há comprovante.
 */

export type DossiePonto = {
  registroId: string
  funcionarioId: string
  nome: string
  matricula: string | null
  cargo: string | null
  admissao: string | null
  pis: string[]
  remessa: string
  competencia: string | null
  dias: { data: string; ocorrencia: string | null; marcacoes: string[]; ajustado: boolean }[]
  batidas: { data: string; hora: string; nsr: number | null; rep: string | null }[]
  ajustes: AjusteMarcacao[]
  justificativas: {
    data: string
    ocorrencias: string[]
    motivo: string
    texto: string | null
    comComprovante: boolean
    situacao: string
    decididaPor: string | null
    decididaEm: string | null
    obs: string | null
    foraDoPrazo: boolean
  }[]
  horas: { he70: number; he100: number; saldo70: number | null; saldo100: number | null }
  he: HeEmGrupos | null
  ciencia: { situacao: SituacaoCiencia; rotulo: string; historico: RespostaCiencia[] } | null
}

const ultimoDia = (c: string) => new Date(Date.UTC(Number(c.slice(0, 4)), Number(c.slice(5, 7)), 0)).toISOString().slice(0, 10)

/** Os dossiês da remessa (de uma pessoa, ou de todas), em ordem de nome. */
export async function dossiesDaRemessa(remessaId: string, funcionarioId?: string | null): Promise<{ remessa: string; dossies: DossiePonto[] } | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, mes_referencia_os, ano_referencia_os")
    .eq("id", remessaId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!rem) return null
  const competencia = competenciaDaRemessa(rem)
  const nomeRem = texto(rem.nome_remessa) ?? "(sem nome)"
  let q = admin
    .from("pessoal_registro_ponto")
    .select("id, funcionario_id, marcacoes, horas_realizadas_70, horas_realizadas_100, saldo_remanescente_70, saldo_remanescente_100")
    .eq("remessa_id", remessaId)
  if (funcionarioId) q = q.eq("funcionario_id", funcionarioId)
  const { data: regs } = await q.range(0, 1999)
  const registros = (regs ?? []).filter((r) => texto(r.funcionario_id))
  if (!registros.length) return { remessa: nomeRem, dossies: [] }
  const pessoas = [...new Set(registros.map((r) => String(r.funcionario_id)))]

  const [funcs, nomes, grupos, ciencias, motivos, ids, js] = await Promise.all([
    funcionariosDaArea(),
    nomesDosUsuarios(pessoas),
    heEmGruposDosRegistros(registros.map((r) => String(r.id))).catch(() => new Map<string, HeEmGrupos>()),
    cienciasDaRemessa(remessaId).catch(() => ({ disponivel: false, espelhos: [] })),
    motivosJustificativa().catch(() => []),
    lerEmLotesPorIds<Record<string, unknown>>(pessoas, (fatia, de, ate) =>
      admin.from("pessoal_ponto_identificadores").select("identificador, funcionario_id").eq("emp_proprietaria_id", emp).in("funcionario_id", fatia).order("id").range(de, ate)
    ).catch(() => []),
    lerEmLotesPorIds<Record<string, unknown>>(pessoas, (fatia, de, ate) => {
      let qq = admin
        .from("pessoal_ponto_justificativas")
        .select("funcionario_id, data, ocorrencias, motivo, texto, anexo, situacao, decidida_por, decidida_em, decisao_obs, fora_do_prazo")
        .eq("emp_proprietaria_id", emp)
        .in("funcionario_id", fatia)
      if (competencia) qq = qq.gte("data", `${competencia}-01`).lte("data", ultimoDia(competencia))
      return qq.order("id").range(de, ate)
    }).catch(() => []),
  ])
  // Batidas originais do mês (AFD).
  const batidas = competencia
    ? await lerEmLotesPorIds<Record<string, unknown>>(pessoas, (fatia, de, ate) =>
        admin
          .from("pessoal_ponto_batidas")
          .select("funcionario_id, data, hora, nsr, rep")
          .eq("emp_proprietaria_id", emp)
          .in("funcionario_id", fatia)
          .gte("data", `${competencia}-01`)
          .lte("data", ultimoDia(competencia))
          .order("id")
          .range(de, ate)
      ).catch(() => [])
    : []
  const decisores = await nomesDosUsuarios([...new Set(js.map((j) => texto(j.decidida_por)).filter((x): x is string => Boolean(x)))])
  // Ausências cadastradas nos dias (01/12/2026), como na apuração e nas justificativas.
  const afastamentos = competencia
    ? await afastamentosDoPeriodo(pessoas, { de: `${competencia}-01`, ate: ultimoDia(competencia) }).catch(() => new Map<string, Map<string, string>>())
    : new Map<string, Map<string, string>>()
  const funcDe = new Map(funcs.map((f) => [f.usuarioId, f]))
  const cienciaDe = new Map(ciencias.espelhos.map((e) => [e.registroId, e]))
  const rotuloMotivo = (c: string) => motivos.find((m) => m.chave === c)?.rotulo ?? c

  const dossies = registros.map((r): DossiePonto => {
    const f = String(r.funcionario_id)
    const lido = (r.marcacoes ?? null) as MarcacoesEspelho | null
    const m = lido ? comAfastamentos(lido, afastamentos.get(f)) : null
    const fc = funcDe.get(f)
    const c = cienciaDe.get(String(r.id))
    const unicas = new Map<string, { data: string; hora: string; nsr: number | null; rep: string | null }>()
    for (const b of batidas.filter((b) => String(b.funcionario_id) === f)) {
      const k = `${b.data}|${b.hora}`
      if (!unicas.has(k)) unicas.set(k, { data: String(b.data), hora: String(b.hora), nsr: b.nsr === null ? null : Number(b.nsr), rep: texto(b.rep) })
    }
    return {
      registroId: String(r.id),
      funcionarioId: f,
      nome: nomes.get(f) ?? fc?.nome ?? "(sem nome)",
      matricula: fc?.matricula ?? null,
      cargo: fc?.cargo ?? null,
      admissao: fc?.admissao ?? null,
      pis: ids.filter((i) => String(i.funcionario_id) === f).map((i) => String(i.identificador)),
      remessa: nomeRem,
      competencia,
      dias: (m?.dias ?? [])
        .map((d) => ({ data: d.data, ocorrencia: d.ocorrencia ?? null, marcacoes: [...(d.marcacoes ?? [])], ajustado: d.ajustado === true }))
        .sort((a, b) => a.data.localeCompare(b.data)),
      batidas: [...unicas.values()].sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora)),
      ajustes: [...(m?.ajustes ?? [])].sort((a, b) => a.em.localeCompare(b.em)),
      justificativas: js
        .filter((j) => String(j.funcionario_id) === f)
        .map((j) => ({
          data: String(j.data),
          ocorrencias: (Array.isArray(j.ocorrencias) ? (j.ocorrencias as { texto?: string }[]) : []).map((o) => String(o.texto ?? "")).filter(Boolean),
          motivo: rotuloMotivo(String(j.motivo ?? "")),
          texto: texto(j.texto),
          comComprovante: Boolean(texto(j.anexo)),
          situacao: String(j.situacao),
          decididaPor: texto(j.decidida_por) ? (decisores.get(String(j.decidida_por)) ?? null) : null,
          decididaEm: texto(j.decidida_em),
          obs: texto(j.decisao_obs),
          foraDoPrazo: j.fora_do_prazo === true,
        }))
        .sort((a, b) => a.data.localeCompare(b.data)),
      horas: {
        he70: Number(r.horas_realizadas_70 ?? 0),
        he100: Number(r.horas_realizadas_100 ?? 0),
        saldo70: r.saldo_remanescente_70 === null ? null : Number(r.saldo_remanescente_70),
        saldo100: r.saldo_remanescente_100 === null ? null : Number(r.saldo_remanescente_100),
      },
      he: grupos.get(String(r.id)) ?? null,
      ciencia: c ? { situacao: c.situacao, rotulo: ROTULO_CIENCIA[c.situacao], historico: c.historico } : null,
    }
  })
  return { remessa: nomeRem, dossies: dossies.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }
}
