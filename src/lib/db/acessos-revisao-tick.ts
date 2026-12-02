import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { rodarRevisaoAutomatica } from "@/lib/db/acessos-revisao-ciclo"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { comTenant } from "@/lib/tenant-contexto"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * REVISÃO DE ACESSOS NO TICK DIÁRIO (Gestão, 29/11/2026). Roda no mesmo
 * agendamento da Gestão (/api/gestao/ia/tick): para cada entidade com a
 * revisão automática ligada ou com uma revisão aberta, abre o ciclo do
 * trimestre (lib/acessos-revisao-agenda.ts decide quando) e lembra os
 * coordenadores que ainda não responderam. Cada entidade roda dentro do
 * próprio contexto (comTenant), como numa requisição dela.
 */

export type ResultadoRevisaoTick = { tenant: string; abriu?: string; lembrados: number; vencido?: number; erro?: string }

export async function revisoesDeAcessoDasEntidades(svc: SupabaseClient, unico?: string | null): Promise<ResultadoRevisaoTick[]> {
  let qConfig = svc.from("acessos_revisao_config").select("emp_proprietaria_id").eq("automatica", true)
  let qAbertos = svc.from("acessos_revisao_ciclos").select("emp_proprietaria_id").is("encerrado_em", null)
  if (unico) {
    qConfig = qConfig.eq("emp_proprietaria_id", unico)
    qAbertos = qAbertos.eq("emp_proprietaria_id", unico)
  }
  const [config, abertos] = await Promise.all([qConfig, qAbertos])
  // Sem a tabela de configuração (migração pendente), segue só com as revisões abertas.
  const emps = new Set<string>([...(config.data ?? []), ...(abertos.data ?? [])].map((l) => String(l.emp_proprietaria_id)))
  const resultados: ResultadoRevisaoTick[] = []
  for (const emp of emps) {
    try {
      const contexto = await contextoDoTenant(emp, svc)
      const r = await comTenant({ tenantId: emp, origem: contexto.origem }, () => rodarRevisaoAutomatica())
      resultados.push({ tenant: emp, ...r })
    } catch (e) {
      resultados.push({ tenant: emp, lembrados: 0, erro: e instanceof Error ? mensagemErro(e) : String(e) })
    }
  }
  return resultados
}
