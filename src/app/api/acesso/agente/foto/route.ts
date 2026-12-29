import { autenticarAgente } from "@/lib/acesso-agente"
import { fotoParaAgente } from "@/lib/acesso-pessoas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

/**
 * POST /api/acesso/agente/foto — a foto de UMA pessoa que está na fila da
 * recepção deste agente. Corpo { id } (o id da fila, não o da inscrição).
 * Só sai com o consentimento de reconhecimento facial.
 */
export async function POST(req: Request) {
  const semCache = { "Cache-Control": "no-store" }
  const agente = await autenticarAgente(req)
  if (!agente) return Response.json({ erro: "Token do agente inválido ou desligado." }, { status: 401, headers: semCache })
  let corpo: { id?: unknown } = {}
  try {
    corpo = await req.json()
  } catch {
    // sem id: 404 abaixo
  }
  const foto = await fotoParaAgente(agente, String(corpo?.id ?? ""))
  if (!foto) return Response.json({ erro: "Sem foto para esta pessoa." }, { status: 404, headers: semCache })
  return new Response(foto, { headers: { ...semCache, "Content-Type": "image/jpeg" } })
}
