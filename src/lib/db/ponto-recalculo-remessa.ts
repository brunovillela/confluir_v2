import "server-only"

import { recalcularPosteriores } from "@/lib/db/ponto-cascata"
import { regrasApuracaoPonto } from "@/lib/db/ponto-config"
import { apurarRegistroPelasMarcacoes, recalcularRegistroPelasMarcacoes } from "@/lib/db/ponto-recalculo-registro"
import { duasCasas } from "@/lib/horas"
import type { RegraNegativas } from "@/lib/ponto-apuracao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * RECALCULAR A REMESSA INTEIRA PELAS MARCAÇÕES (01/12/2026). O mesmo recálculo
 * de um registro, para todos de uma vez, com prévia: as horas realizadas que
 * as marcações dão pelas regras atuais (Controle de ponto → Regras), lado a
 * lado com as gravadas — em geral vindas do Secullum. Nada é gravado na
 * prévia; ao aplicar, cada mudança vai ao histórico das horas e o saldo das
 * remessas seguintes é refeito, se pedido.
 */

export type LinhaRecalculo = {
  registroId: string
  funcionarioId: string
  nome: string
  /** Por que não dá para recalcular (sem marcações, sem jornada…). */
  erro: string | null
  /** O registro é de quem está recalculando: outra pessoa do Pessoal faz. */
  proprio: boolean
  atual: { r1: number; r2: number; s1: number; s2: number }
  novo: { r1: number; r2: number; s1: number; s2: number } | null
  diferente: boolean
  jornada: string | null
  incompletos: number
  alertas: string[]
}

export type PreviaRecalculoRemessa = {
  remessa: { id: string; nome: string; finalizada: boolean }
  negativas: RegraNegativas
  linhas: LinhaRecalculo[]
}

const num = (v: unknown) => Number(v ?? 0)

async function nomesDe(admin: Awaited<ReturnType<typeof createAdminClient>>, ids: string[]): Promise<Map<string, string>> {
  if (!ids.length) return new Map()
  const { data } = await admin.from("usuarios").select("id, nome_completo").in("id", [...new Set(ids)])
  return new Map((data ?? []).map((u) => [String(u.id), String(u.nome_completo ?? "(sem nome)")]))
}

export async function previaRecalculoRemessa(remessaId: string, usuarioId: string): Promise<PreviaRecalculoRemessa | null> {
  const admin = await createAdminClient()
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, finalizada, emp_proprietaria_id")
    .eq("id", remessaId)
    .maybeSingle()
  if (!rem || String(rem.emp_proprietaria_id) !== (await tenantAtual())) return null
  const [{ data: regs }, regras] = await Promise.all([
    admin
      .from("pessoal_registro_ponto")
      .select(
        "id, funcionario_id, horas_realizadas_70, horas_realizadas_100, saldo_remanescente_70, saldo_remanescente_100"
      )
      .eq("remessa_id", remessaId),
    regrasApuracaoPonto(),
  ])
  const nomes = await nomesDe(admin, ((regs ?? []) as Record<string, unknown>[]).map((r) => String(r.funcionario_id)))
  const linhas: LinhaRecalculo[] = []
  // Um de cada vez: cada apuração já faz várias consultas (jornada, ausências, remessas seguintes).
  for (const r of (regs ?? []) as Record<string, unknown>[]) {
    const nome = nomes.get(String(r.funcionario_id)) ?? "(sem nome)"
    const atual = {
      r1: num(r.horas_realizadas_70),
      r2: num(r.horas_realizadas_100),
      s1: num(r.saldo_remanescente_70),
      s2: num(r.saldo_remanescente_100),
    }
    const base = {
      registroId: String(r.id),
      funcionarioId: String(r.funcionario_id),
      nome,
      proprio: String(r.funcionario_id) === usuarioId,
      atual,
    }
    const a = await apurarRegistroPelasMarcacoes(String(r.id))
    if ("erro" in a) {
      linhas.push({ ...base, erro: a.erro, novo: null, diferente: false, jornada: null, incompletos: 0, alertas: [] })
      continue
    }
    const { previa, reg } = a
    const novo = {
      r1: previa.faixa1,
      r2: previa.faixa2,
      s1: duasCasas(num(reg.saldo_remessa_anterior_70) + previa.faixa1 - num(reg.horas_pagas_70)),
      s2: duasCasas(num(reg.saldo_remessa_anterior_100) + previa.faixa2 - num(reg.horas_pagas_100)),
    }
    linhas.push({
      ...base,
      erro: null,
      novo,
      diferente: novo.r1 !== atual.r1 || novo.r2 !== atual.r2 || novo.s1 !== atual.s1 || novo.s2 !== atual.s2,
      jornada: previa.jornada,
      incompletos: previa.incompletos.length,
      alertas: previa.alertas,
    })
  }
  linhas.sort((x, y) => x.nome.localeCompare(y.nome, "pt-BR"))
  return {
    remessa: { id: String(rem.id), nome: String(rem.nome_remessa ?? "(sem nome)"), finalizada: rem.finalizada === true },
    negativas: regras.negativas,
    linhas,
  }
}

export async function aplicarRecalculoRemessa(
  remessaId: string,
  registroIds: string[],
  cascata: boolean,
  usuarioId: string
): Promise<{ erro?: string; aplicados?: number; falhas?: string[]; recalculadas?: string[]; paradas?: string[] }> {
  const admin = await createAdminClient()
  const { data: rem } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("nome_remessa, finalizada, emp_proprietaria_id")
    .eq("id", remessaId)
    .maybeSingle()
  if (!rem || String(rem.emp_proprietaria_id) !== (await tenantAtual())) return { erro: "Remessa não encontrada." }
  if (rem.finalizada === true) return { erro: "A remessa está finalizada: reabra-a (com o motivo) para recalcular." }
  const { data: regs } = await admin
    .from("pessoal_registro_ponto")
    .select("id, funcionario_id")
    .eq("remessa_id", remessaId)
    .in("id", registroIds)
  const alvo = ((regs ?? []) as Record<string, unknown>[]).filter((r) => String(r.funcionario_id) !== usuarioId)
  if (!alvo.length) return { erro: "Nenhum registro marcado que você possa recalcular." }
  const nomes = await nomesDe(admin, alvo.map((r) => String(r.funcionario_id)))
  const motivo = `Recálculo da remessa ${rem.nome_remessa ?? ""} pelas marcações`.replace(/\s+/g, " ").trim()
  const falhas: string[] = []
  const recalculadas = new Set<string>()
  const paradas = new Set<string>()
  let aplicados = 0
  for (const r of alvo) {
    const nome = nomes.get(String(r.funcionario_id)) ?? "(sem nome)"
    const x = await recalcularRegistroPelasMarcacoes(String(r.id), false, { origem: "recalculo", motivo })
    if (x.erro) {
      falhas.push(`${nome}: ${x.erro}`)
      continue
    }
    aplicados++
    if (cascata) {
      try {
        const c = await recalcularPosteriores(remessaId, String(r.funcionario_id))
        c.recalculadas.forEach((n) => recalculadas.add(n))
        if (c.paradaEm) paradas.add(c.paradaEm)
      } catch (e) {
        falhas.push(`${nome}: saldo das remessas seguintes não refeito — ${mensagemErro(e)}`)
      }
    }
  }
  return { aplicados, falhas, recalculadas: [...recalculadas], paradas: [...paradas] }
}
