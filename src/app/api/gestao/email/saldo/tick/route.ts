import { conferirSaldosEmail, vigiarEntregas } from "@/lib/db/email-saldo"
import { createServiceClient } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Saldo de créditos do Brevo (Gestão › E-mail, 03/12/2026):
 * avisa a Gestão quando o saldo cobre poucos dias de envio e quando zera
 * (lib/db/email-saldo.ts). Sem créditos, o Brevo aceita e não entrega, sem
 * erro do nosso lado: só a consulta do saldo percebe. Desde 03/12 também o
 * vigia de entrega (lib/email-entrega.ts): avisa quando a maioria dos e-mails
 * aceitos na última hora não teve retorno do provedor. Roda a cada 15 minutos.
 * Protegido por
 * `CRON_SECRET`, como os outros ticks. `?tenant=<uuid>` confere uma entidade.
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })
  const unico = new URL(req.url).searchParams.get("tenant")
  try {
    const svc = createServiceClient()
    const [contas, entregas] = await Promise.all([conferirSaldosEmail(svc, unico), vigiarEntregas(svc, unico)])
    return Response.json({ ok: true, contas, entregas })
  } catch (e) {
    return Response.json({ ok: false, erro: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}

export const GET = handler
export const POST = handler
