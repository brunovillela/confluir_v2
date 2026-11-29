import "server-only"

import { hojeSP, lerEmLotes, texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { consumoPorAbastecimento, type ConsumoDoAbastecimento } from "@/lib/veiculos-consumo"

/**
 * km/l de cada abastecimento e o padrão do carro (lib/veiculos-consumo.ts),
 * com o histórico dos últimos 18 meses dos carros pedidos — o padrão precisa
 * de abastecimentos além dos que estão na página.
 */
export async function consumoDosAbastecimentos(
  veiculoIds: (string | null)[]
): Promise<Map<string, ConsumoDoAbastecimento>> {
  const ids = [...new Set(veiculoIds.filter((v): v is string => Boolean(v)))]
  const r = new Map<string, ConsumoDoAbastecimento>()
  if (ids.length === 0) return r
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const desde = new Date(Date.parse(`${hojeSP()}T12:00:00Z`) - 548 * 86_400_000).toISOString().slice(0, 10)
  const linhas = await lerEmLotes((a, b) =>
    admin
      .from("veiculos_abastecimentos")
      .select("id, veiculo_id, data_hora_abastecimento, hodometro, volume_abastecido")
      .eq("emp_proprietaria_id", emp)
      .in("veiculo_id", ids)
      .gte("data_hora_abastecimento", desde)
      .order("id")
      .range(a, b)
  ).catch(() => [] as Record<string, unknown>[])
  const porCarro = new Map<string, Record<string, unknown>[]>()
  for (const l of linhas) {
    const k = String(l.veiculo_id)
    if (!porCarro.has(k)) porCarro.set(k, [])
    porCarro.get(k)!.push(l)
  }
  for (const lista of porCarro.values()) {
    const c = consumoPorAbastecimento(
      lista.map((x) => ({
        id: String(x.id),
        quando: String(x.data_hora_abastecimento),
        km: x.hodometro === null || x.hodometro === undefined ? null : Number(x.hodometro),
        litros: x.volume_abastecido === null || x.volume_abastecido === undefined ? null : Number(x.volume_abastecido),
      }))
    )
    for (const [id, v] of c) r.set(id, v)
  }
  return r
}

export type ConsumoForaDoPadrao = {
  id: string
  veiculoId: string
  placa: string | null
  quando: string
  consumo: ConsumoDoAbastecimento
}

/** Abastecimentos dos últimos `dias` com consumo alto (para o painel da frota). */
export async function consumoAltoRecente(dias = 30): Promise<ConsumoForaDoPadrao[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const desde = new Date(Date.parse(`${hojeSP()}T12:00:00Z`) - dias * 86_400_000).toISOString().slice(0, 10)
  const { data: recentes } = await admin
    .from("veiculos_abastecimentos")
    .select("id, veiculo_id, data_hora_abastecimento")
    .eq("emp_proprietaria_id", emp)
    .not("veiculo_id", "is", null)
    .gte("data_hora_abastecimento", desde)
    .limit(1000)
  if (!recentes?.length) return []
  const consumo = await consumoDosAbastecimentos(recentes.map((r) => texto(r.veiculo_id)))
  const ids = [...new Set(recentes.map((r) => String(r.veiculo_id)))]
  const { data: carros } = await admin.from("veiculos").select("id, placa").in("id", ids)
  const placa = new Map((carros ?? []).map((c) => [String(c.id), texto(c.placa)]))
  return recentes
    .map((r) => ({ r, c: consumo.get(String(r.id)) }))
    .filter((x) => x.c?.situacao === "alto")
    .map(({ r, c }) => ({
      id: String(r.id),
      veiculoId: String(r.veiculo_id),
      placa: placa.get(String(r.veiculo_id)) ?? null,
      quando: String(r.data_hora_abastecimento),
      consumo: c!,
    }))
    .sort((a, b) => b.quando.localeCompare(a.quando))
}
