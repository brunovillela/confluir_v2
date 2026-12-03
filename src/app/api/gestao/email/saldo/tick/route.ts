import { conferirSaldosEmail } from "@/lib/db/email-saldo"
import { createServiceClient } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Saldo de créditos do Brevo, de hora em hora (Gestão › E-mail, 03/12/2026):
 * avisa a Gestão quando o saldo cobre poucos dias de envio e quando zera
 * (lib/db/email-saldo.ts). Sem créditos, o Brevo aceita e não entrega, sem
 * erro do nosso lado: só a consulta do saldo percebe. Protegido por
 * `CRON_SECRET`, como os outros ticks. `?tenant=<uuid>` confere uma entidade.
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })
  const unico = new URL(req.url).searchParams.get("tenant")
  try {
    const contas = await conferirSaldosEmail(createServiceClient(), unico)
    return Response.json({ ok: true, contas })
  } catch (e) {
    return Response.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler
