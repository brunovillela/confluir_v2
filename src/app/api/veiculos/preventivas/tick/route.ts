import {
  avisarPreventivas,
  avisarRetornosAtrasados,
  expirarSolicitacoesVencidas,
  tenantsComPreventivas,
  tenantsComRetornoAtrasado,
} from "@/lib/db/veiculos-avisos"
import { pedirChecklistDedicados, tenantsComDedicados } from "@/lib/db/veiculos-dedicados"

export const runtime = "nodejs"

/**
 * Tick diário do aviso de preventivas da frota. Protegido por `CRON_SECRET`
 * (header `x-cron-secret` ou `Authorization: Bearer`), igual aos outros ticks.
 *
 * Percorre os tenants com preventiva programada e avisa a gestão da frota (sino
 * e Telegram) das revisões que entraram na janela de alerta ou venceram — cada
 * aviso uma vez só por pessoa (ver lib/db/veiculos-avisos.ts).
 *
 * Depois, o CHECKLIST DOS CARROS DEDICADOS (27/11/2026): o condutor de cada
 * carro de locação de uso dedicado cujo checklist chegou ao prazo recebe o
 * pedido no Telegram, com o botão para fazer ali (lib/db/veiculos-dedicados.ts).
 *
 * Também o CARRO QUE NÃO VOLTOU na previsão de retorno: aviso ao condutor e à
 * recepção (lib/db/veiculos-avisos.ts, avisarRetornosAtrasados).
 *
 * Por fim, as SOLICITAÇÕES DE VEÍCULO que passaram da data sem retirada viram
 * "expirada" (todas as entidades; não roda no disparo com `?tenant=`).
 *
 * `?tenant=<uuid>` roda um tenant só (disparo manual e testes na demo).
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado =
    req.headers.get("x-cron-secret") ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ??
    ""
  if (!secret || enviado !== secret) {
    return new Response("Não autorizado", { status: 401 })
  }

  const unico = new URL(req.url).searchParams.get("tenant")
  const tenants = (await tenantsComPreventivas()).filter((t) => !unico || t === unico)
  const resultados: { tenant: string; alertas: number; enviados: number; erro?: string }[] = []
  for (const tenantId of tenants) {
    try {
      const r = await avisarPreventivas(tenantId)
      if (r.alertas > 0) resultados.push({ tenant: tenantId, ...r })
    } catch (e) {
      resultados.push({ tenant: tenantId, alertas: 0, enviados: 0, erro: e instanceof Error ? e.message : String(e) })
    }
  }

  const dedicados: { tenant: string; carros: number; pedidos: number; erro?: string }[] = []
  for (const tenantId of (await tenantsComDedicados()).filter((t) => !unico || t === unico)) {
    try {
      const r = await pedirChecklistDedicados(tenantId)
      if (r.carros > 0) dedicados.push({ tenant: tenantId, ...r })
    } catch (e) {
      dedicados.push({ tenant: tenantId, carros: 0, pedidos: 0, erro: e instanceof Error ? e.message : String(e) })
    }
  }
  // Carro que não voltou na previsão de retorno: condutor e recepção (1º,
  // 3º e 7º dia de atraso, depois semanal).
  const retornos: { tenant: string; atrasados: number; enviados: number; erro?: string }[] = []
  for (const tenantId of (await tenantsComRetornoAtrasado()).filter((t) => !unico || t === unico)) {
    try {
      const r = await avisarRetornosAtrasados(tenantId)
      if (r.atrasados > 0) retornos.push({ tenant: tenantId, ...r })
    } catch (e) {
      retornos.push({ tenant: tenantId, atrasados: 0, enviados: 0, erro: e instanceof Error ? e.message : String(e) })
    }
  }

  let expiradas: number | string = 0
  if (!unico) {
    try {
      expiradas = await expirarSolicitacoesVencidas()
    } catch (e) {
      expiradas = e instanceof Error ? e.message : String(e)
    }
  }
  return Response.json({ verificados: tenants.length, processados: resultados, dedicados, retornos, expiradas })
}

export const GET = handler
export const POST = handler
