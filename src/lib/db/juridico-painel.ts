import "server-only"

import { hojeSP, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { nomesDeEmpresas } from "@/lib/db/fontes"
import { prazoRescisao } from "@/lib/juridico-homologacao"
import {
  alertasDeAumento,
  mesFinalDoAlerta,
  montarPainel,
  somarMeses,
  type Alerta,
  type DadosPainel,
  type Painel,
  type Periodo,
  type Rescisao,
} from "@/lib/juridico-painel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Leitura do painel político: só as colunas das contas (lib/juridico-painel.ts),
 * nunca nome nem CPF de trabalhador.
 */

type LinhaHomologacao = {
  id: string
  data: string | null
  data_demissao: string | null
  data_pagamento: string | null
  data_entrega_documentos: string | null
  fonte_pg_id: string | null
  motivo: string | null
  filiado_id: string | null
  resultado: string | null
}

function paraRescisao(h: LinhaHomologacao): Rescisao | null {
  const data = h.data_demissao ?? h.data
  if (!data) return null
  const p = prazoRescisao(h)
  const atrasos = p ? [p.atrasoPagamento, p.atrasoDocumentos].filter((a): a is number => a !== null) : []
  return {
    id: h.id,
    data,
    semDemissao: !h.data_demissao,
    empregadorId: h.fonte_pg_id,
    motivo: h.motivo,
    filiado: h.filiado_id !== null,
    resultado: h.resultado,
    foraDoPrazo: atrasos.length ? atrasos.some((a) => a > 0) : null,
  }
}

const diaSP = (instante: string) => new Date(instante).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })

async function lerDados(periodo: Periodo, hoje: string, empregadorId: string | null): Promise<DadosPainel> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // O alerta compara com os 12 meses anteriores aos 3 últimos.
  const inicioAlerta = somarMeses(mesFinalDoAlerta(periodo.ate, hoje), -14)
  const de = `${inicioAlerta < periodo.de ? inicioAlerta : periodo.de}-01`
  const ate = `${somarMeses(periodo.ate, 1)}-01`

  const [homologacoes, processos, encaminhamentos, saidas] = await Promise.all([
    // De todos os empregadores mesmo com filtro: o alerta só vale quando a
    // entidade como um todo vinha registrando homologações.
    lerEmLotes<LinhaHomologacao>((a, b) =>
      admin
        .from("juridico_homologacoes")
        .select("id, data, data_demissao, data_pagamento, data_entrega_documentos, fonte_pg_id, motivo, filiado_id, resultado")
        .eq("emp_proprietaria_id", emp)
        .or(`and(data_demissao.gte.${de},data_demissao.lt.${ate}),and(data_demissao.is.null,data.gte.${de},data.lt.${ate})`)
        .order("id")
        .range(a, b)
    ),
    lerEmLotes<{
      empregador_id: string | null
      coletivo: boolean | null
      finalizado: boolean | null
      valor_obtido: number | null
      data_resultado: string | null
      trabalhadores_alcancados: number | null
      juridico_processos_filiados: { count: number }[] | null
    }>((a, b) => {
      let q = admin
        .from("juridico_processos")
        .select("empregador_id, coletivo, finalizado, valor_obtido, data_resultado, trabalhadores_alcancados, juridico_processos_filiados(count)")
        .eq("emp_proprietaria_id", emp)
      if (empregadorId) q = q.eq("empregador_id", empregadorId)
      return q.order("id").range(a, b)
    }),
    lerEmLotes<{ empregador_id: string | null; area: string | null; created_at: string }>((a, b) => {
      let q = admin
        .from("juridico_encaminhamentos")
        .select("empregador_id, area, created_at")
        .eq("emp_proprietaria_id", emp)
        .neq("situacao", "cancelado")
        .gte("created_at", `${periodo.de}-01T00:00:00-03:00`)
        .lt("created_at", `${ate}T00:00:00-03:00`)
      if (empregadorId) q = q.eq("empregador_id", empregadorId)
      return q.order("id").range(a, b)
    }),
    lerEmLotes<{ fonte_pagadora_id: string | null; data_saida_demissao: string }>((a, b) => {
      let q = admin
        .from("filiacao_vinculos")
        .select("fonte_pagadora_id, data_saida_demissao")
        .eq("emp_proprietaria_id", emp)
        .gte("data_saida_demissao", `${periodo.de}-01`)
        .lt("data_saida_demissao", ate)
      if (empregadorId) q = q.eq("fonte_pagadora_id", empregadorId)
      return q.order("id").range(a, b)
    }),
  ])

  const rescisoes = homologacoes.map(paraRescisao).filter((r): r is Rescisao => r !== null)
  const ids = rescisoes
    .filter((r) => r.data >= `${periodo.de}-01` && (!empregadorId || r.empregadorId === empregadorId))
    .map((r) => r.id)
  const [verbas, irregularidades] = await Promise.all([
    lerEmLotesPorIds<{ homologacao_id: string; valor_termo: number | null; valor_devido: number | null }>(ids, (fatia, a, b) =>
      admin
        .from("juridico_homologacao_verbas")
        .select("homologacao_id, valor_termo, valor_devido")
        .eq("emp_proprietaria_id", emp)
        .in("homologacao_id", fatia)
        .order("id")
        .range(a, b)
    ),
    lerEmLotesPorIds<{ homologacao_id: string; tipo: string; situacao: string; valor_recuperado: number | null }>(ids, (fatia, a, b) =>
      admin
        .from("juridico_homologacao_irregularidades")
        .select("homologacao_id, tipo, situacao, valor_recuperado")
        .eq("emp_proprietaria_id", emp)
        .in("homologacao_id", fatia)
        .order("id")
        .range(a, b)
    ),
  ])

  return {
    rescisoes,
    verbas: verbas.map((v) => ({ homologacaoId: v.homologacao_id, valor_termo: v.valor_termo, valor_devido: v.valor_devido })),
    irregularidades: irregularidades.map((i) => ({
      homologacaoId: i.homologacao_id,
      tipo: i.tipo,
      situacao: i.situacao,
      valorRecuperado: i.valor_recuperado,
    })),
    processos: processos.map((p) => ({
      empregadorId: p.empregador_id,
      coletivo: p.coletivo === true,
      finalizado: p.finalizado === true,
      alcancados: p.trabalhadores_alcancados ?? p.juridico_processos_filiados?.[0]?.count ?? 0,
      valorObtido: p.valor_obtido,
      dataResultado: p.data_resultado,
    })),
    encaminhamentos: encaminhamentos.map((e) => ({ empregadorId: e.empregador_id, area: e.area, data: diaSP(e.created_at) })),
    saidas: saidas.map((s) => ({ empregadorId: s.fonte_pagadora_id, data: s.data_saida_demissao })),
  }
}

/** Data da rescisão mais recente registrada (a demissão ou, sem ela, a homologação). */
async function ultimaRescisao(empregadorId: string | null): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const hoje = hojeSP()
  const maior = async (coluna: "data" | "data_demissao") => {
    let q = admin.from("juridico_homologacoes").select(coluna).eq("emp_proprietaria_id", emp).lte(coluna, hoje)
    if (coluna === "data") q = q.is("data_demissao", null)
    if (empregadorId) q = q.eq("fonte_pg_id", empregadorId)
    const { data } = await q.order(coluna, { ascending: false }).limit(1).maybeSingle()
    return (data as Record<string, string> | null)?.[coluna] ?? null
  }
  const datas = (await Promise.all([maior("data"), maior("data_demissao")])).filter((d): d is string => d !== null)
  return datas.sort().at(-1) ?? null
}

export type PainelPolitico = {
  painel: Painel
  alertas: Alerta[]
  nomes: Map<string, string>
  /** Só vem quando o período não tem homologação: para a tela apontar onde há. */
  ultima: string | null
}

export async function painelPolitico(periodo: Periodo, empregadorId: string | null = null): Promise<PainelPolitico> {
  const hoje = hojeSP()
  const dados = await lerDados(periodo, hoje, empregadorId)
  const painel = montarPainel(dados, periodo, empregadorId)
  const alertas = alertasDeAumento(dados.rescisoes, periodo.ate, hoje).filter((a) => !empregadorId || a.empregadorId === empregadorId)
  const ids = [...painel.porEmpregador.map((l) => l.empregadorId), ...alertas.map((a) => a.empregadorId)]
  const [nomes, ultima] = await Promise.all([
    nomesDeEmpresas([...new Set(ids.filter((i): i is string => i !== null))]),
    painel.total.rescisoes === 0 ? ultimaRescisao(empregadorId) : Promise.resolve(null),
  ])
  return { painel, alertas, nomes, ultima }
}
