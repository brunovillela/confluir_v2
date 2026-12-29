import { autenticarAgente } from "@/lib/acesso-agente"
import { lerResultados, trocarPessoas } from "@/lib/acesso-pessoas"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

function resposta(corpo: unknown, status = 200): Response {
  return Response.json(corpo, { status, headers: { "Cache-Control": "no-store" } })
}

/**
 * POST /api/acesso/agente/pessoas — o agente devolve os resultados do lote
 * anterior e recebe o próximo (cadastros e remoções dos inscritos nos eventos
 * ligados à recepção). Corpo { resultados?: [{ id, acao, versao, ok, mensagem? }] }.
 * Lote vazio = acabou por ora; ele volta em um minuto.
 */
export async function POST(req: Request) {
  const agente = await autenticarAgente(req)
  if (!agente) return resposta({ erro: "Token do agente inválido ou desligado." }, 401)
  let corpo: { resultados?: unknown } = {}
  try {
    corpo = await req.json()
  } catch {
    // corpo vazio é aceito
  }
  try {
    return resposta(await trocarPessoas(agente, lerResultados(corpo?.resultados)))
  } catch (e) {
    console.error("acesso/agente/pessoas:", e instanceof Error ? e.message : e)
    return resposta({ erro: "Falha ao montar a lista. O agente tenta de novo sozinho." }, 503)
  }
}
