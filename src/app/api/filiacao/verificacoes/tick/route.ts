import * as Sentry from "@sentry/nextjs"

import { apagarVerificacoesVencidas } from "@/lib/db/filiacao-verificacao-lista"
import { createServiceClient } from "@/lib/supabase/admin"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Tick diário: apaga as verificações de filiação por lista com mais de 90
 * dias (RT39 de docs/lgpd/retencao.md), de todas as entidades. Protegido por
 * CRON_SECRET (header x-cron-secret ou Bearer). Agendado em vercel.json às
 * 07:00 UTC (04:00 BRT).
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })
  const r = await apagarVerificacoesVencidas(createServiceClient())
  if (r.erro) {
    Sentry.captureMessage(`Verificações de filiação: limpeza falhou (${r.erro})`, {
      level: "error",
      tags: { area: "lgpd-retencao" },
    })
  }
  return Response.json(r, { status: r.erro ? 500 : 200 })
}

export const GET = handler
export const POST = handler
