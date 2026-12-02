import "server-only"

import {
  EM_ANDAMENTO_FILIACAO,
  EM_ANDAMENTO_DESFILIACAO,
  type FiliacaoCondicao,
} from "@/lib/filiacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { nomesDeEmpresas } from "@/lib/db/fontes"
import { soCadastrosVivos } from "@/lib/db/filiacao-vivos"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

export type FiliadoNaEtapa = {
  id: string
  nome_completo: string | null
  cpf: string | null
  matricula_sindical: string | null
  /** Desde quando está nesta condição (tempo parado na etapa). */
  condicao_desde: string | null
}

export type EtapaAcompanhamento = {
  condicao: FiliacaoCondicao
  total: number
  filiados: FiliadoNaEtapa[]
}

export type Acompanhamento = {
  filiacao: EtapaAcompanhamento[]
  desfiliacao: EtapaAcompanhamento[]
}

const SELECT_FILIADO =
  "id, nome_completo, cpf, matricula_sindical, condicao_desde"

/** Uma etapa: total na condição + os primeiros N (mais antigos primeiro). */
async function carregarEtapa(
  condicao: FiliacaoCondicao,
  limite: number
): Promise<EtapaAcompanhamento> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()

  // Excluído, unido a outro ou anonimizado não está em processo (item 17).
  const { data, count, error } = await soCadastrosVivos(
    admin.from("filiacoes").select(SELECT_FILIADO, { count: "exact" }).eq("emp_proprietaria_id", emp)
  )
    .eq("filiacao_condicao", condicao)
    // Mais tempo parado primeiro; sem carimbo (legado) vai ao fim.
    .order("condicao_desde", { ascending: true, nullsFirst: false })
    .limit(limite)
  if (error) throw new Error(`Falha ao ler a etapa "${condicao}": ${mensagemErro(error)}`)

  return {
    condicao,
    total: count ?? 0,
    filiados: (data ?? []) as FiliadoNaEtapa[],
  }
}

export const LIMITE_ETAPA_COMPLETA = 500

export type EtapaCompleta = { condicao: FiliacaoCondicao; total: number; filiados: (FiliadoNaEtapa & { fontes: string[] })[] }

/**
 * Uma etapa inteira (até LIMITE_ETAPA_COMPLETA, os mais parados primeiro), com as
 * fontes dos vínculos em aberto — para avançar em lote (item 36).
 */
export async function carregarEtapaCompleta(condicao: FiliacaoCondicao): Promise<EtapaCompleta> {
  const etapa = await carregarEtapa(condicao, LIMITE_ETAPA_COMPLETA)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const fontesDe = new Map<string, Set<string>>()
  const ids = etapa.filiados.map((f) => f.id)
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await admin
      .from("filiacao_vinculos")
      .select("filiado_id, fonte_pagadora_id")
      .eq("emp_proprietaria_id", emp)
      .in("filiado_id", ids.slice(i, i + 200))
      .is("data_desfiliacao", null)
      .is("filiacao_data_saida", null)
      .not("fonte_pagadora_id", "is", null)
    if (error) throw new Error(`Falha ao ler as fontes da etapa: ${mensagemErro(error)}`)
    for (const v of data ?? []) {
      const id = String(v.filiado_id)
      fontesDe.set(id, (fontesDe.get(id) ?? new Set()).add(String(v.fonte_pagadora_id)))
    }
  }
  const nomes = await nomesDeEmpresas([...new Set([...fontesDe.values()].flatMap((s) => [...s]))])
  return {
    ...etapa,
    filiados: etapa.filiados.map((f) => ({
      ...f,
      fontes: [...(fontesDe.get(f.id) ?? [])].map((id) => nomes.get(id) ?? "(sem nome)"),
    })),
  }
}

/**
 * Monta o acompanhamento: para cada condição em andamento (3 de filiação, 2 de
 * desfiliação), o total e uma amostra dos filiados parados ali.
 */
export async function carregarAcompanhamento(
  limitePorEtapa = 8
): Promise<Acompanhamento> {
  const [filiacao, desfiliacao] = await Promise.all([
    Promise.all(
      EM_ANDAMENTO_FILIACAO.map((c) => carregarEtapa(c, limitePorEtapa))
    ),
    Promise.all(
      EM_ANDAMENTO_DESFILIACAO.map((c) => carregarEtapa(c, limitePorEtapa))
    ),
  ])
  return { filiacao, desfiliacao }
}
