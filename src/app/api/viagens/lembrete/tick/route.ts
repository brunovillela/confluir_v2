import { contextoDoTenant } from "@/lib/db/comunicacao-mensagens"
import { tenantsDoResumo } from "@/lib/db/vencimentos"
import { lembrarViagensProximas } from "@/lib/db/viagens-lembretes"
import { createServiceClient } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Tick diário do LEMBRETE DA VÉSPERA DE VIAGEM (01/12/2026). Protegido por
 * `CRON_SECRET`. Viagem reservada que começa hoje ou amanhã lembra quem
 * viaja, uma vez (lib/db/viagens-lembretes.ts).
 *
 * `?tenant=<uuid>` roda um tenant só (disparo manual e testes na demo).
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado =
    req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })

  const unico = new URL(req.url).searchParams.get("tenant")
  const tenants = (await tenantsDoResumo()).filter((t) => !unico || t === unico)
  const svc = createServiceClient()
  const resultados: { tenant: string; viagens: number; avisos: number; erro?: string }[] = []
  for (const t of tenants) {
    try {
      resultados.push({ tenant: t, ...(await lembrarViagensProximas(t, svc, await contextoDoTenant(t, svc))) })
    } catch (e) {
      resultados.push({ tenant: t, viagens: 0, avisos: 0, erro: e instanceof Error ? e.message : String(e) })
    }
  }
  return Response.json({ verificados: tenants.length, processados: resultados })
}

export const GET = handler
export const POST = handler
