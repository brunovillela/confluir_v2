import "server-only"

import { nomesDosUsuarios } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import type { UsoNoAbastecimento } from "@/components/veiculos-cruzamento"
import { momentoBR } from "@/lib/veiculos-constantes"
import { cruzarUsoEAbastecimentos, instanteAtual, kmNoTrajeto } from "@/lib/veiculos-cruzamento"
import { ancoraDaLinha } from "@/lib/voltar-lista"

/**
 * Leituras para o cruzamento uso × abastecimento (ver lib/veiculos-cruzamento.ts):
 * os abastecimentos de um grupo de condutores numa janela de tempo e as
 * movimentações desses condutores numa janela de dias, de QUALQUER veículo —
 * o carro lançado no abastecimento pode estar errado.
 */

export type AbastecimentoCruzado = {
  id: string
  usuario_id: string | null
  data_hora: string | null
  veiculo_id: string | null
  veiculoPlaca: string | null
  placaInformada: string | null
  posto: string | null
  cidade: string | null
  combustivel: string | null
  litros: number | null
  valor: number | null
  hodometro: number | null
}

export type UsoCruzado = {
  id: string
  veiculo_id: string | null
  veiculoPlaca: string | null
  veiculoModelo: string | null
  condutor_id: string | null
  condutorNome: string | null
  data_retirada: string | null
  retirada_em: string | null
  data_devolucao: string | null
  devolucao_em: string | null
  hodometro_retirada: number | null
  hodometro_devolucao: number | null
  destino: string | null
}

const num = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const txt = (v: unknown) => (v === null || v === undefined || v === "" ? null : String(v))

function blocos<T>(lista: T[], tamanho = 100): T[][] {
  const out: T[][] = []
  for (let i = 0; i < lista.length; i += tamanho) out.push(lista.slice(i, i + tamanho))
  return out
}

async function placasDosVeiculos(ids: string[]): Promise<Map<string, { placa: string | null; modelo: string | null }>> {
  const mapa = new Map<string, { placa: string | null; modelo: string | null }>()
  const unicos = [...new Set(ids.filter(Boolean))]
  if (unicos.length === 0) return mapa
  const admin = await createAdminClient()
  for (const b of blocos(unicos)) {
    const { data } = await admin.from("veiculos").select("id, placa, marca_modelo").in("id", b)
    for (const v of data ?? []) mapa.set(String(v.id), { placa: txt(v.placa), modelo: txt(v.marca_modelo) })
  }
  return mapa
}

/** Abastecimentos dos condutores entre dois instantes (ISO). */
export async function abastecimentosDosCondutores(
  condutorIds: string[],
  deISO: string,
  ateISO: string
): Promise<AbastecimentoCruzado[]> {
  const ids = [...new Set(condutorIds.filter(Boolean))]
  if (ids.length === 0) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const brutos: Record<string, unknown>[] = []
  for (const b of blocos(ids)) {
    for (let de = 0; ; de += 1000) {
      const { data, error } = await admin
        .from("veiculos_abastecimentos")
        .select(
          "id, usuario_id, data_hora_abastecimento, veiculo_id, placa_informada, posto, cidade, combustivel, volume_abastecido, valor_abastecimento, hodometro"
        )
        .eq("emp_proprietaria_id", emp)
        .in("usuario_id", b)
        .gte("data_hora_abastecimento", deISO)
        .lte("data_hora_abastecimento", ateISO)
        .order("id")
        .range(de, de + 999)
      if (error) return []
      brutos.push(...((data ?? []) as Record<string, unknown>[]))
      if (!data || data.length < 1000) break
    }
  }
  const placas = await placasDosVeiculos(brutos.map((a) => String(a.veiculo_id ?? "")))
  return brutos.map((a) => ({
    id: String(a.id),
    usuario_id: txt(a.usuario_id),
    data_hora: txt(a.data_hora_abastecimento),
    veiculo_id: txt(a.veiculo_id),
    veiculoPlaca: a.veiculo_id ? (placas.get(String(a.veiculo_id))?.placa ?? null) : null,
    placaInformada: txt(a.placa_informada),
    posto: txt(a.posto),
    cidade: txt(a.cidade),
    combustivel: txt(a.combustivel),
    litros: num(a.volume_abastecido),
    valor: num(a.valor_abastecimento),
    hodometro: num(a.hodometro),
  }))
}

/**
 * Movimentações dos condutores que podem cobrir os dias [deDia, ateDia]
 * (AAAA-MM-DD): saíram até `ateDia` e voltaram a partir de `deDia` ou estão
 * em aberto. Saídas em aberto de mais de 400 dias ficam de fora (legado).
 * Também devolve quais delas são a última do seu veículo.
 */
export async function usosDosCondutores(
  condutorIds: string[],
  deDia: string,
  ateDia: string
): Promise<{ usos: UsoCruzado[]; ultimas: Set<string> }> {
  const ids = [...new Set(condutorIds.filter(Boolean))]
  if (ids.length === 0) return { usos: [], ultimas: new Set() }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const limiteAberta = new Date(Date.parse(`${deDia}T12:00:00Z`) - 400 * 86_400_000).toISOString().slice(0, 10)
  const brutos: Record<string, unknown>[] = []
  for (const b of blocos(ids)) {
    const { data } = await admin
      .from("veiculos_disponibilidade")
      .select(
        "id, veiculo_id, condutor_id, data_retirada, retirada_em, data_devolucao, devolucao_em, hodometro_retirada, hodometro_devolucao, destino"
      )
      .eq("emp_proprietaria_id", emp)
      .in("condutor_id", b)
      .lte("data_retirada", ateDia)
      .gte("data_retirada", limiteAberta)
      .or(`data_devolucao.gte.${deDia},data_devolucao.is.null`)
      .limit(1000)
    brutos.push(...((data ?? []) as Record<string, unknown>[]))
  }
  const veiculoIds = [...new Set(brutos.map((m) => String(m.veiculo_id ?? "")).filter(Boolean))]
  const [placas, nomes, ultimasRes] = await Promise.all([
    placasDosVeiculos(veiculoIds),
    nomesDosUsuarios(brutos.map((m) => String(m.condutor_id ?? "")).filter(Boolean)),
    veiculoIds.length
      ? admin
          .from("veiculos_ultima_movimentacao")
          .select("id")
          .eq("emp_proprietaria_id", emp)
          .in("veiculo_id", veiculoIds)
      : Promise.resolve({ data: [] as { id: unknown }[] }),
  ])
  const ultimas = new Set(((ultimasRes.data ?? []) as { id: unknown }[]).map((u) => String(u.id)))
  const usos = brutos.map((m) => {
    const v = m.veiculo_id ? placas.get(String(m.veiculo_id)) : undefined
    return {
      id: String(m.id),
      veiculo_id: txt(m.veiculo_id),
      veiculoPlaca: v?.placa ?? null,
      veiculoModelo: v?.modelo ?? null,
      condutor_id: txt(m.condutor_id),
      condutorNome: m.condutor_id ? (nomes.get(String(m.condutor_id)) ?? null) : null,
      data_retirada: txt(m.data_retirada),
      retirada_em: txt(m.retirada_em),
      data_devolucao: txt(m.data_devolucao),
      devolucao_em: txt(m.devolucao_em),
      hodometro_retirada: num(m.hodometro_retirada),
      hodometro_devolucao: num(m.hodometro_devolucao),
      destino: txt(m.destino),
    }
  })
  return { usos, ultimas }
}

/** O que o ícone de trajeto precisa para cada abastecimento de uma lista. */
export type TrajetoDoAbastecimento = {
  usos: UsoNoAbastecimento[]
  semUso: string
  hrefSemUso: string | null
}

/**
 * Para uma página de abastecimentos: o uso do condutor que cobre o horário de
 * cada um, de qualquer veículo (o relatório do posto às vezes traz o carro
 * errado), já no formato do ícone de trajeto.
 */
export async function trajetosDosAbastecimentos(
  linhas: {
    id: string
    usuario_id: string | null
    usuarioNome: string | null
    data_hora: string | null
    veiculo_id: string | null
    hodometro: number | null
  }[]
): Promise<Map<string, TrajetoDoAbastecimento>> {
  const diaSP = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
  const dias = linhas.filter((a) => a.data_hora).map((a) => diaSP(a.data_hora as string)).sort()
  const { usos, ultimas } = dias.length
    ? await usosDosCondutores(linhas.map((a) => a.usuario_id ?? ""), dias[0], dias[dias.length - 1])
    : { usos: [] as UsoCruzado[], ultimas: new Set<string>() }
  const { porAbastecimento } = cruzarUsoEAbastecimentos(usos, linhas, { ultimas, agora: instanteAtual() })
  const mapa = new Map<string, TrajetoDoAbastecimento>()
  for (const a of linhas) {
    mapa.set(a.id, {
      usos: (porAbastecimento.get(a.id) ?? []).map((u) => ({
        id: u.id,
        placa: u.veiculoPlaca,
        modelo: u.veiculoModelo,
        condutorNome: u.condutorNome,
        saida: momentoBR(u.data_retirada, u.retirada_em),
        volta: u.data_devolucao || u.devolucao_em ? momentoBR(u.data_devolucao, u.devolucao_em) : null,
        kmSaida: u.hodometro_retirada,
        kmVolta: u.hodometro_devolucao,
        destino: u.destino,
        outroVeiculo: Boolean(a.veiculo_id) && u.veiculo_id !== a.veiculo_id,
        semVeiculoLancado: !a.veiculo_id,
        kmConfere: kmNoTrajeto(a.hodometro, u.hodometro_retirada, u.hodometro_devolucao),
        href: `/painel/veiculos/${u.veiculo_id}/historico?condutor=${u.condutor_id}&de=${u.data_retirada ?? ""}&ate=${u.data_retirada ?? ""}#${ancoraDaLinha(u.id)}`,
      })),
      semUso: a.usuario_id
        ? `Nenhuma saída registrada de ${a.usuarioNome ?? "este condutor"} cobre o horário deste abastecimento — pode ser carro de uso dedicado, saída não lançada na recepção ou condutor trocado no relatório.`
        : "Condutor não identificado no relatório: sem ele não dá para cruzar com o uso dos veículos.",
      hrefSemUso: a.veiculo_id ? `/painel/veiculos/${a.veiculo_id}/historico` : null,
    })
  }
  return mapa
}
