import { rodarCadeia } from "@/lib/db/documentos-cadeia"
import { createServiceClient } from "@/lib/supabase/admin"
import { comTenant } from "@/lib/tenant-contexto"
import { origemDoTenant } from "@/lib/tenant-url"

export const runtime = "nodejs"
export const maxDuration = 300

/** Tempo de trabalho de cada entidade; o que faltar fica para a próxima vez. */
const TEMPO_MS = 240_000

/**
 * Tick da REVISÃO EM CADEIA dos documentos controlados. Continua o que a
 * aprovação do procedimento começou (lib/db/documentos-cadeia.ts). Protegido
 * por `CRON_SECRET`, como os outros ticks.
 *
 * Sem `?tenant`: chama esta mesma rota uma vez por entidade com itens
 * esperando. Com `?tenant=<uuid>`: processa a fila daquela entidade. Duas
 * execuções ao mesmo tempo não repetem trabalho: cada item é reservado.
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })

  const url = new URL(req.url)
  const tenant = url.searchParams.get("tenant")
  const svc = createServiceClient()

  if (tenant) {
    if (!/^[0-9a-f-]{36}$/i.test(tenant)) return Response.json({ erro: "tenant inválido" }, { status: 400 })
    const { data: t } = await svc.from("tenants").select("slug").eq("empresa_id", tenant).maybeSingle()
    const origem = t?.slug ? origemDoTenant(String(t.slug)) : url.origin
    try {
      return Response.json({ tenant, ...(await comTenant({ tenantId: tenant, origem }, () => rodarCadeia(Date.now() + TEMPO_MS))) })
    } catch (e) {
      const erro = e instanceof Error ? e.message : String(e)
      console.error(`[documentos/tick] ${tenant}: ${erro}`)
      return Response.json({ tenant, erro }, { status: 500 })
    }
  }

  const { data, error } = await svc
    .from("fa_documentos_cadeias")
    .select("emp_proprietaria_id, itens:fa_documentos_cadeia_itens!inner(id)")
    .eq("situacao", "aberta")
    .eq("itens.estado", "pendente")
    .limit(1, { referencedTable: "itens" })
  if (error) {
    console.error("[documentos/tick]", error.message)
    return Response.json({ erro: error.message }, { status: 500 })
  }
  const resultados = await Promise.all(
    [...new Set((data ?? []).map((c) => String(c.emp_proprietaria_id)))].map(async (id) => {
      try {
        const r = await fetch(`${url.origin}/api/documentos/tick?tenant=${id}`, { headers: { "x-cron-secret": secret }, cache: "no-store" })
        return await r.json()
      } catch (e) {
        const erro = e instanceof Error ? e.message : String(e)
        console.error(`[documentos/tick] ${id}: ${erro}`)
        return { tenant: id, erro }
      }
    })
  )
  return Response.json({ entidades: resultados.length, resultados })
}

export const GET = handler
export const POST = handler
