import { acompanharPublicacoes } from "@/lib/db/juridico-publicacoes-tick"

export const runtime = "nodejs"
export const maxDuration = 300

/**
 * Tick das PUBLICAÇÕES DOS PROCESSOS: busca no Diário de Justiça Eletrônico
 * Nacional o que saiu para cada processo aberto e avisa o responsável. Três
 * vezes de manhã (vercel.json): cada processo é tentado uma vez por dia, e o
 * que não coube numa execução entra na seguinte. `?tenant=<uuid>` limita a uma
 * entidade. Protegido por CRON_SECRET.
 */
async function handler(req: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET
  const enviado = req.headers.get("x-cron-secret") ?? req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? ""
  if (!secret || enviado !== secret) return new Response("Não autorizado", { status: 401 })
  const tenant = new URL(req.url).searchParams.get("tenant") ?? undefined
  return Response.json(await acompanharPublicacoes(tenant))
}

export const GET = handler
export const POST = handler
