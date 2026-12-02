import "server-only"

import { hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import type { LeituraKm } from "@/lib/veiculos-custo"
import { usoDaFranquia, type UsoFranquia } from "@/lib/veiculos-franquia"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Franquia de km dos carros de locação (29/11/2026): a franquia mensal do
 * vínculo aberto do carro com o contrato (veiculo_contrato_aluguel_vinculo.
 * km_mensal_franquia) e o uso dela, pelas leituras do hodômetro dos últimos
 * meses — saídas e devoluções, abastecimentos, checklists e manutenções.
 */

export type FranquiaDoCarro = {
  veiculoId: string
  contratoId: string
  placa: string | null
  uso: UsoFranquia
}

/** Leituras do hodômetro dos carros desde `desde` (AAAA-MM-DD), por carro. */
async function leiturasDesde(ids: string[], desde: string): Promise<Map<string, LeituraKm[]>> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const deTs = `${desde}T00:00:00-03:00`
  const vazio = [] as Record<string, unknown>[]
  const [abastecimentos, manutencoes, checklists, movimentacoes] = await Promise.all([
    lerEmLotes((a, b) =>
      admin.from("veiculos_abastecimentos").select("veiculo_id, data_hora_abastecimento, hodometro")
        .eq("emp_proprietaria_id", emp).in("veiculo_id", ids).gte("data_hora_abastecimento", deTs).order("id").range(a, b)
    ).catch(() => vazio),
    lerEmLotes((a, b) =>
      admin.from("veiculos_manutencoes").select("veiculo_id, realizada_em, hodometro")
        .eq("emp_proprietaria_id", emp).in("veiculo_id", ids).gte("realizada_em", desde).order("id").range(a, b)
    ).catch(() => vazio),
    lerEmLotes((a, b) =>
      admin.from("veiculos_checklists").select("veiculo_id, realizado_em, hodometro")
        .eq("emp_proprietaria_id", emp).in("veiculo_id", ids).gte("realizado_em", deTs).order("id").range(a, b)
    ).catch(() => vazio),
    lerEmLotes((a, b) =>
      admin.from("veiculos_disponibilidade")
        .select("veiculo_id, data_retirada, retirada_em, hodometro_retirada, data_devolucao, hodometro_devolucao")
        .eq("emp_proprietaria_id", emp).in("veiculo_id", ids).gte("data_retirada", desde).order("id").range(a, b)
    ).catch(() => vazio),
  ])
  const r = new Map<string, LeituraKm[]>()
  const ler = (veiculo: unknown, quando: unknown, km: unknown) => {
    const k = Number(km)
    if (!veiculo || !quando || km === null || km === undefined || !Number.isFinite(k) || k <= 0) return
    const id = String(veiculo)
    if (!r.has(id)) r.set(id, [])
    // Dia no fuso de Brasília na frente: o mês da leitura é o de Brasília.
    const t = Date.parse(String(quando))
    const dia = String(quando).length > 10 && Number.isFinite(t)
      ? new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(t))
      : String(quando).slice(0, 10)
    r.get(id)!.push({ quando: `${dia}${String(quando).slice(10)}`, km: k })
  }
  for (const l of abastecimentos) ler(l.veiculo_id, l.data_hora_abastecimento, l.hodometro)
  for (const m of manutencoes) ler(m.veiculo_id, m.realizada_em, m.hodometro)
  for (const c of checklists) ler(c.veiculo_id, c.realizado_em, c.hodometro)
  for (const m of movimentacoes) {
    ler(m.veiculo_id, m.retirada_em ?? m.data_retirada, m.hodometro_retirada)
    if (m.data_devolucao) ler(m.veiculo_id, `${String(m.data_devolucao).slice(0, 10)}T23:59:59`, m.hodometro_devolucao)
  }
  return r
}

/**
 * Uso da franquia dos carros que estão hoje em contrato vigente com franquia
 * informada — de um contrato só, ou de todos (alertas do painel).
 */
export async function franquiasAtuais(contratoId?: string): Promise<FranquiaDoCarro[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let q = admin
    .from("veiculo_contrato_aluguel_vinculo")
    .select("veiculo_id, contrato_id, km_mensal_franquia")
    .eq("emp_proprietaria_id", emp)
    .is("termino", null)
    .gt("km_mensal_franquia", 0)
  if (contratoId) q = q.eq("contrato_id", contratoId)
  const { data: vinculos } = await q
  if (!vinculos?.length) return []
  // Só o carro que está mesmo no contrato agora, num contrato vigente.
  const { data: carros } = await admin
    .from("veiculos")
    .select("id, placa, contrato_aluguel_id, inativo")
    .in("id", vinculos.map((v) => String(v.veiculo_id)))
  const { data: contratos } = await admin
    .from("veiculo_contratos_aluguel")
    .select("id, finalizado")
    .in("id", [...new Set(vinculos.map((v) => String(v.contrato_id)))])
  const vigente = new Set((contratos ?? []).filter((c) => c.finalizado !== true).map((c) => String(c.id)))
  const carro = new Map((carros ?? []).map((c) => [String(c.id), c]))
  const validos = vinculos.filter((v) => {
    const c = carro.get(String(v.veiculo_id))
    return c && c.inativo !== true && String(c.contrato_aluguel_id) === String(v.contrato_id) && vigente.has(String(v.contrato_id))
  })
  if (validos.length === 0) return []
  const hoje = hojeSP()
  // 3 meses fechados + o corrente, e uma folga para a leitura-base antes deles.
  const [a, m] = hoje.split("-").map(Number)
  const desde = new Date(Date.UTC(a, m - 5, 1)).toISOString().slice(0, 10)
  const leituras = await leiturasDesde(validos.map((v) => String(v.veiculo_id)), desde)
  return validos.map((v) => ({
    veiculoId: String(v.veiculo_id),
    contratoId: String(v.contrato_id),
    placa: texto(carro.get(String(v.veiculo_id))?.placa),
    uso: usoDaFranquia(leituras.get(String(v.veiculo_id)) ?? [], Number(v.km_mensal_franquia), hoje),
  }))
}

/**
 * Define (ou tira, com nulo) a franquia mensal do carro no contrato: no vínculo
 * aberto; sem vínculo registrado (carro ligado antes do histórico), abre um.
 */
export async function definirFranquia(
  contratoId: string,
  veiculoId: string,
  km: number | null
): Promise<{ erro?: string }> {
  if (km !== null && (!Number.isFinite(km) || km < 0 || km > 100_000)) return { erro: "Franquia inválida." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: carro } = await admin
    .from("veiculos")
    .select("contrato_aluguel_id")
    .eq("id", veiculoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!carro || String(carro.contrato_aluguel_id) !== contratoId) return { erro: "O veículo não está neste contrato." }
  const { data: abertos } = await admin
    .from("veiculo_contrato_aluguel_vinculo")
    .select("id")
    .eq("veiculo_id", veiculoId)
    .eq("contrato_id", contratoId)
    .is("termino", null)
  if (abertos?.length) {
    const { error } = await admin
      .from("veiculo_contrato_aluguel_vinculo")
      .update({ km_mensal_franquia: km })
      .in("id", abertos.map((v) => String(v.id)))
    return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
  }
  const { error } = await admin.from("veiculo_contrato_aluguel_vinculo").insert({
    veiculo_id: veiculoId,
    contrato_id: contratoId,
    inicio: hojeSP(),
    desvinculado: false,
    km_mensal_franquia: km,
    emp_proprietaria_id: emp,
  })
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}
