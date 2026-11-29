import "server-only"

import { esquemaAusente, hojeSP, lerEmLotes, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { listarVeiculos, ultimasMovimentacoes } from "@/lib/db/veiculos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Agenda semanal da frota (29/11/2026): cada carro ativo numa linha, os 7 dias
 * da semana nas colunas — quem está com ele (uso registrado na saída), quem
 * reservou (solicitação atendida) e o que ainda espera carro. Responde "qual
 * carro está livre na quinta?" sem abrir a fila nem o histórico de cada um.
 */

export type BlocoAgenda = {
  tipo: "uso" | "reserva"
  id: string
  /** AAAA-MM-DD, inclusivos — já recortados na semana. */
  de: string
  ate: string
  condutorNome: string | null
  destino: string | null
  /** Uso ainda aberto (o carro está na rua agora). */
  aberto: boolean
  /** Aberto e a previsão de retorno já passou. */
  atrasado: boolean
  href: string
}

export type LinhaAgenda = {
  veiculoId: string
  rotulo: string
  manutencao: boolean
  dedicadoA: string | null
  blocos: BlocoAgenda[]
  /** Dias (AAAA-MM-DD) com dois blocos ao mesmo tempo — reserva em choque. */
  choques: string[]
}

export type PedidoSemCarro = {
  id: string
  de: string
  ate: string
  condutorNome: string | null
  destino: string | null
}

export type AgendaSemana = {
  disponivel: boolean
  inicio: string
  fim: string
  dias: string[]
  hoje: string
  linhas: LinhaAgenda[]
  semCarro: PedidoSemCarro[]
}

const DIA_MS = 86_400_000

export function somarDiasISO(iso: string, dias: number): string {
  return new Date(Date.parse(`${iso}T12:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10)
}

/** Segunda-feira da semana de `iso` (a semana vai de segunda a domingo). */
export function segundaDaSemana(iso: string): string {
  const dow = new Date(`${iso}T12:00:00Z`).getUTCDay() // 0 = domingo
  return somarDiasISO(iso, dow === 0 ? -6 : 1 - dow)
}

const menor = (a: string, b: string) => (a < b ? a : b)
const maior = (a: string, b: string) => (a > b ? a : b)

export async function agendaDaSemana(inicioPedido?: string): Promise<AgendaSemana> {
  const hoje = hojeSP()
  const inicio = segundaDaSemana(
    inicioPedido && /^\d{4}-\d{2}-\d{2}$/.test(inicioPedido) ? inicioPedido : hoje
  )
  const fim = somarDiasISO(inicio, 6)
  const dias = Array.from({ length: 7 }, (_, i) => somarDiasISO(inicio, i))

  const admin = await createAdminClient()
  const emp = await tenantAtual()

  const [frota, ultimas] = await Promise.all([
    listarVeiculos({ situacao: "ativos" }),
    ultimasMovimentacoes(),
  ])

  // Reservas e pedidos que tocam a semana (sem retorno, vale o dia da retirada).
  let agendamentos: Record<string, unknown>[] = []
  let disponivel = true
  try {
    agendamentos = await lerEmLotes((de, ate) =>
      admin
        .from("veiculos_agendamentos")
        .select("id, veiculo_id, condutor_id, data_retirada, data_retorno, destino, situacao")
        .eq("emp_proprietaria_id", emp)
        .in("situacao", ["solicitada", "atendida"])
        .lte("data_retirada", fim)
        .order("id")
        .range(de, ate)
    )
  } catch (e) {
    if (!esquemaAusente(e as { code?: string })) throw e
    disponivel = false
  }
  agendamentos = agendamentos.filter((a) => {
    const de = texto(a.data_retirada)
    const ate = texto(a.data_retorno) ?? de
    return de !== null && ate !== null && ate >= inicio
  })

  // Usos (saídas) que tocam a semana: os encerrados no período e o aberto de
  // cada carro — só o que é a situação atual dele (saídas antigas que o
  // Bubble nunca fechou não contam).
  const abertosAgora = new Set(
    [...(ultimas ?? new Map()).values()].filter((u) => u.aberta).map((u) => u.id)
  )
  const usos = (
    await lerEmLotes((de, ate) =>
      admin
        .from("veiculos_disponibilidade")
        .select("id, veiculo_id, condutor_id, data_retirada, data_devolucao, previsao_retorno, destino")
        .eq("emp_proprietaria_id", emp)
        .lte("data_retirada", fim)
        .or(`data_devolucao.gte.${inicio},data_devolucao.is.null`)
        .order("id")
        .range(de, ate)
    ).catch(() => [] as Record<string, unknown>[])
  ).filter((m) => m.data_devolucao || abertosAgora.has(String(m.id)))

  const nomes = await nomesDosUsuarios(
    [...agendamentos, ...usos].map((x) => String(x.condutor_id ?? "")).filter(Boolean)
  )
  const nome = (id: unknown) => (id ? (nomes.get(String(id)) ?? null) : null)

  const porVeiculo = new Map<string, BlocoAgenda[]>()
  const juntar = (veiculoId: unknown, b: BlocoAgenda) => {
    const k = String(veiculoId ?? "")
    if (!k) return
    if (!porVeiculo.has(k)) porVeiculo.set(k, [])
    porVeiculo.get(k)!.push(b)
  }

  for (const m of usos) {
    const saida = texto(m.data_retirada)!
    const aberto = !m.data_devolucao
    const previsao = texto(m.previsao_retorno)?.slice(0, 10) ?? null
    // Aberto: vai até hoje — ou até a previsão, se ainda não chegou.
    const termino = aberto
      ? maior(hoje, previsao ?? hoje)
      : String(m.data_devolucao).slice(0, 10)
    const de = maior(saida.slice(0, 10), inicio)
    const ate = menor(termino, fim)
    if (de > ate) continue
    juntar(m.veiculo_id, {
      tipo: "uso",
      id: String(m.id),
      de,
      ate,
      condutorNome: nome(m.condutor_id),
      destino: texto(m.destino),
      aberto,
      atrasado: aberto && previsao !== null && previsao < hoje,
      href: `/painel/veiculos/${String(m.veiculo_id)}/historico/${String(m.id)}`,
    })
  }

  const semCarro: PedidoSemCarro[] = []
  for (const a of agendamentos) {
    const deA = texto(a.data_retirada)!
    const ateA = texto(a.data_retorno) ?? deA
    const de = maior(deA, inicio)
    const ate = menor(ateA, fim)
    if (!a.veiculo_id || a.situacao === "solicitada") {
      semCarro.push({ id: String(a.id), de, ate, condutorNome: nome(a.condutor_id), destino: texto(a.destino) })
      continue
    }
    juntar(a.veiculo_id, {
      tipo: "reserva",
      id: String(a.id),
      de,
      ate,
      condutorNome: nome(a.condutor_id),
      destino: texto(a.destino),
      aberto: false,
      atrasado: false,
      href: "/painel/veiculos/agendamentos",
    })
  }
  semCarro.sort((x, y) => x.de.localeCompare(y.de))

  const linhas: LinhaAgenda[] = frota.map((v) => {
    const blocos = (porVeiculo.get(v.id) ?? []).sort((x, y) => x.de.localeCompare(y.de))
    const choques = dias.filter(
      (d) => blocos.filter((b) => b.de <= d && d <= b.ate).length > 1
    )
    return {
      veiculoId: v.id,
      rotulo: [v.placa, v.marca_modelo].filter(Boolean).join(" · ") || v.codigo || "Veículo",
      manutencao: v.manutencao,
      dedicadoA: v.usoLocacao === "dedicado" ? (v.condutorDedicadoNome ?? "condutor dedicado") : null,
      blocos,
      choques,
    }
  })

  return { disponivel, inicio, fim, dias, hoje, linhas, semCarro }
}
