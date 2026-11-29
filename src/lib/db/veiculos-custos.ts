import "server-only"

import { hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { periodoDaDescricao } from "@/lib/locacao-periodo"
import {
  fecharCusto,
  kmRodado,
  parteNaJanela,
  type CustoCarro,
  type LeituraKm,
} from "@/lib/veiculos-custo"

/**
 * Custo por km de cada carro ativo na janela (29/11/2026): combustível
 * (abastecimentos), manutenção (prontuário) e, no carro de locação, a parte
 * dele nas cobranças de locação do contrato (pelos dias dentro da janela,
 * dividida entre os carros que estão no contrato agora). O km rodado vem das
 * leituras do hodômetro no período — saídas e devoluções, abastecimentos,
 * checklists e manutenções (ver kmRodado).
 */

export type CustosFrota = {
  de: string
  ate: string
  carros: CustoCarro[]
  totais: { km: number; combustivel: number; manutencao: number; locacao: number; total: number; porKm: number | null }
}

/** Primeiro dia da janela de `meses` meses que termina hoje. */
export function inicioDaJanela(meses: number, hoje = hojeSP()): string {
  const [a, m, d] = hoje.split("-").map(Number)
  const alvo = new Date(Date.UTC(a, m - 1 - meses, d + 1))
  return alvo.toISOString().slice(0, 10)
}

const num = (v: unknown) => {
  const n = Number(v)
  return Number.isFinite(n) ? n : 0
}

export async function custosDaFrota(meses = 12): Promise<CustosFrota> {
  const ate = hojeSP()
  const de = inicioDaJanela(meses, ate)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // Instantes da janela no fuso de Brasília.
  const deTs = `${de}T00:00:00-03:00`
  const ateTs = `${ate}T23:59:59-03:00`

  const { data: frota } = await admin
    .from("veiculos")
    .select("id, placa, marca_modelo, codigo, contrato_aluguel_id, eh_alugado")
    .eq("emp_proprietaria_id", emp)
    .not("inativo", "is", true)
  const carros = (frota ?? []) as Record<string, unknown>[]
  const ids = carros.map((c) => String(c.id))
  if (ids.length === 0) {
    return { de, ate, carros: [], totais: { km: 0, combustivel: 0, manutencao: 0, locacao: 0, total: 0, porKm: null } }
  }

  const [abastecimentos, manutencoes, checklists, movimentacoes] = await Promise.all([
    lerEmLotes((a, b) =>
      admin
        .from("veiculos_abastecimentos")
        .select("veiculo_id, data_hora_abastecimento, valor_abastecimento, volume_abastecido, hodometro")
        .eq("emp_proprietaria_id", emp)
        .gte("data_hora_abastecimento", deTs)
        .lte("data_hora_abastecimento", ateTs)
        .order("id")
        .range(a, b)
    ).catch(() => [] as Record<string, unknown>[]),
    lerEmLotes((a, b) =>
      admin
        .from("veiculos_manutencoes")
        .select("veiculo_id, realizada_em, valor, hodometro")
        .eq("emp_proprietaria_id", emp)
        .gte("realizada_em", de)
        .lte("realizada_em", ate)
        .order("id")
        .range(a, b)
    ).catch(() => [] as Record<string, unknown>[]),
    lerEmLotes((a, b) =>
      admin
        .from("veiculos_checklists")
        .select("veiculo_id, realizado_em, hodometro")
        .eq("emp_proprietaria_id", emp)
        .gte("realizado_em", deTs)
        .lte("realizado_em", ateTs)
        .order("id")
        .range(a, b)
    ).catch(() => [] as Record<string, unknown>[]),
    lerEmLotes((a, b) =>
      admin
        .from("veiculos_disponibilidade")
        .select("veiculo_id, data_retirada, retirada_em, hodometro_retirada, data_devolucao, hodometro_devolucao")
        .eq("emp_proprietaria_id", emp)
        .gte("data_retirada", de)
        .lte("data_retirada", ate)
        .order("id")
        .range(a, b)
    ).catch(() => [] as Record<string, unknown>[]),
  ])

  const leituras = new Map<string, LeituraKm[]>()
  const ler = (veiculo: unknown, quando: unknown, km: unknown) => {
    const k = Number(km)
    if (!veiculo || !quando || km === null || km === undefined || !Number.isFinite(k) || k <= 0) return
    const id = String(veiculo)
    if (!leituras.has(id)) leituras.set(id, [])
    leituras.get(id)!.push({ quando: String(quando), km: k })
  }
  const combustivel = new Map<string, number>()
  const litros = new Map<string, number>()
  for (const l of abastecimentos) {
    const id = String(l.veiculo_id ?? "")
    combustivel.set(id, (combustivel.get(id) ?? 0) + num(l.valor_abastecimento))
    litros.set(id, (litros.get(id) ?? 0) + num(l.volume_abastecido))
    ler(l.veiculo_id, l.data_hora_abastecimento, l.hodometro)
  }
  const manutencao = new Map<string, number>()
  for (const m of manutencoes) {
    const id = String(m.veiculo_id ?? "")
    manutencao.set(id, (manutencao.get(id) ?? 0) + num(m.valor))
    ler(m.veiculo_id, m.realizada_em, m.hodometro)
  }
  for (const c of checklists) ler(c.veiculo_id, c.realizado_em, c.hodometro)
  for (const m of movimentacoes) {
    ler(m.veiculo_id, m.retirada_em ?? m.data_retirada, m.hodometro_retirada)
    // A devolução vem depois da saída do mesmo dia.
    if (m.data_devolucao) ler(m.veiculo_id, `${String(m.data_devolucao).slice(0, 10)}T23:59:59`, m.hodometro_devolucao)
  }

  // Locação: cobranças de locação dos contratos dos carros, divididas entre
  // os carros que estão no contrato agora.
  const carrosPorContrato = new Map<string, number>()
  for (const c of carros) {
    const k = texto(c.contrato_aluguel_id)
    if (k) carrosPorContrato.set(k, (carrosPorContrato.get(k) ?? 0) + 1)
  }
  const locacaoDoContrato = new Map<string, number>()
  if (carrosPorContrato.size > 0) {
    const ordens = await lerEmLotes((a, b) =>
      admin
        .from("ordens_pagamento")
        .select("contrato_aluguel_id, descricao, valor_inicial_cobranca, categoria_locacao")
        .in("contrato_aluguel_id", [...carrosPorContrato.keys()])
        .not("situacao", "in", '("Cancelada","Estornado")')
        .not("excluido", "is", true)
        .order("id")
        .range(a, b)
    ).catch(() => [] as Record<string, unknown>[])
    for (const o of ordens) {
      if (o.categoria_locacao && o.categoria_locacao !== "locacao") continue
      const p = periodoDaDescricao(texto(o.descricao))
      if (!p) continue
      const parte = parteNaJanela({ de: p.de, ate: p.ate, valor: num(o.valor_inicial_cobranca) }, { de, ate })
      const k = String(o.contrato_aluguel_id)
      locacaoDoContrato.set(k, (locacaoDoContrato.get(k) ?? 0) + parte)
    }
  }

  const lista = carros.map((c) => {
    const id = String(c.id)
    const contrato = texto(c.contrato_aluguel_id)
    return fecharCusto({
      veiculoId: id,
      rotulo: [texto(c.placa), texto(c.marca_modelo)].filter(Boolean).join(" · ") || texto(c.codigo) || "Veículo",
      origem: contrato || c.eh_alugado === true ? "locacao" : "proprio",
      km: kmRodado(leituras.get(id) ?? []),
      combustivel: combustivel.get(id) ?? 0,
      manutencao: manutencao.get(id) ?? 0,
      locacao: contrato ? (locacaoDoContrato.get(contrato) ?? 0) / (carrosPorContrato.get(contrato) ?? 1) : 0,
      litros: Math.round((litros.get(id) ?? 0) * 100) / 100,
    })
  })

  const soma = (k: "km" | "combustivel" | "manutencao" | "locacao" | "total") =>
    Math.round(lista.reduce((t, c) => t + c[k], 0) * 100) / 100
  const totalKm = soma("km")
  const total = soma("total")
  return {
    de,
    ate,
    carros: lista.sort((a, b) => (b.porKm ?? -1) - (a.porKm ?? -1) || b.total - a.total),
    totais: {
      km: totalKm,
      combustivel: soma("combustivel"),
      manutencao: soma("manutencao"),
      locacao: soma("locacao"),
      total,
      porKm: totalKm > 0 ? Math.round((total / totalKm) * 100) / 100 : null,
    },
  }
}
