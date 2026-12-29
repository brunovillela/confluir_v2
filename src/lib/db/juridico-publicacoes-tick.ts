import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { avisar, usuariosComPermissao } from "@/lib/db/avisos"
import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { hojeSP } from "@/lib/db/comum"
import { consultarProcesso, type ProcessoConsulta } from "@/lib/db/juridico-acompanhamento"
import { digitosCnj, PAUSA_DJEN_MS } from "@/lib/djen"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createServiceClient } from "@/lib/supabase/admin"

/** Rotina diária das publicações dos processos (todas as entidades). */

/** Cabe no maxDuration da rota (300 s), com folga para a última consulta. */
const ORCAMENTO_MS = 230_000

export type ResultadoTick = { consultados: number; novas: number; falhas: number; interrompido: boolean }

/**
 * Tick: processos abertos ainda não tentados hoje, os mais antigos primeiro,
 * um por vez. O que não couber fica para o próximo tick do dia.
 */
export async function acompanharPublicacoes(soTenant?: string): Promise<ResultadoTick> {
  const inicio = Date.now()
  const svc = createServiceClient()
  let q = svc
    .from("juridico_processos")
    .select("id, numero_processo, publicacoes_consultadas_em, responsavel_id, emp_proprietaria_id")
    .eq("acompanhar_publicacoes", true)
    .not("finalizado", "is", true)
    .not("numero_processo", "is", null)
    .not("emp_proprietaria_id", "is", null)
    .or(`publicacoes_tentativa_em.is.null,publicacoes_tentativa_em.lt.${hojeSP()}T03:00:00Z`)
  if (soTenant) q = q.eq("emp_proprietaria_id", soTenant)
  const { data, error } = await q.order("publicacoes_tentativa_em", { ascending: true, nullsFirst: true }).limit(1000)
  if (error) throw new Error(mensagemErro(error))

  const total: ResultadoTick = { consultados: 0, novas: 0, falhas: 0, interrompido: false }
  for (const p of data ?? []) {
    if (!digitosCnj(p.numero_processo)) continue
    if (Date.now() - inicio > ORCAMENTO_MS) {
      total.interrompido = true
      break
    }
    if (total.consultados > 0) await new Promise((ok) => setTimeout(ok, PAUSA_DJEN_MS))
    const tenantId = String(p.emp_proprietaria_id)
    const r = await consultarProcesso(async () => svc, tenantId, p as ProcessoConsulta)
    total.consultados++
    total.novas += r.novas
    if (r.erro) total.falhas++
    if (r.novas > 0 && !r.primeira) {
      try {
        await avisarPublicacoes(svc, tenantId, String(p.id), String(p.numero_processo), p.responsavel_id, r.novas)
      } catch (e) {
        console.error("[juridico/tick] aviso:", e)
      }
    }
    if (r.parar) {
      total.interrompido = true
      break
    }
  }
  return total
}

async function avisarPublicacoes(
  svc: SupabaseClient,
  tenantId: string,
  processoId: string,
  numero: string,
  responsavelId: string | null,
  novas: number
): Promise<void> {
  const amb = { client: svc, tenantId, contexto: await contextoDoTenant(tenantId, svc) }
  // Quem só cuida de homologações também abre processos: vale como responsável,
  // mas não recebe os avisos dos processos dos outros.
  const comAcesso = await usuariosComPermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"], amb)
  const responsavel = comAcesso.filter((d) => d.id === responsavelId)
  // Só a quantidade e o número: o conteúdo cita pessoas e fica atrás do link.
  await avisar(
    responsavel.length ? responsavel : await usuariosComPermissao("juridico_geral", ["juridico_gestao"], amb),
    {
      texto: `${novas === 1 ? "Publicação nova" : `${novas} publicações novas`} no processo ${numero}.`,
      link: `/painel/juridico/processos/${processoId}`,
      evento: "juridico_publicacao",
      assunto: "Publicação nova em processo do Jurídico",
      umaVezPorDia: true,
    },
    amb
  )
}
