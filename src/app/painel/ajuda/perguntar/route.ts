import { areasDeAcesso, artigosVisiveis } from "@/lib/ajuda/areas-acesso"
import { separarFontes } from "@/lib/ajuda/fontes"
import { getSessaoPainel } from "@/lib/auth"
import { responderPerguntaAjuda } from "@/lib/db/ajuda-ia"

export const runtime = "nodejs"
export const maxDuration = 120

/**
 * Pergunta do ícone flutuante (components/layout/pergunta-flutuante.tsx).
 *
 * POR QUÊ uma rota e não a server action do Manual: o roteador do Next põe as
 * actions em fila e descarta a pendente quando a pessoa muda de tela — a
 * resposta nunca chegaria, e os outros salvamentos esperariam a IA.
 */
export async function POST(request: Request) {
  const sessao = await getSessaoPainel()
  if (!sessao) return Response.json({ erro: "Sua sessão terminou. Entre de novo para perguntar." }, { status: 401 })

  const corpo = (await request.json().catch(() => null)) as { pergunta?: unknown } | null
  const pergunta = typeof corpo?.pergunta === "string" ? corpo.pergunta.trim() : ""
  if (!pergunta) return Response.json({ erro: "Escreva sua pergunta." }, { status: 400 })

  const r = await responderPerguntaAjuda(
    pergunta,
    {
      nome: sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra,
      areas: areasDeAcesso(sessao.permissoes),
    },
    { processo: "painel.ajuda_flutuante", comFontes: true }
  )
  if (r.erro) return Response.json({ erro: r.erro })
  const { texto, fontes } = separarFontes(r.texto ?? "", artigosVisiveis(sessao.permissoes))
  return Response.json({ resposta: texto, fontes })
}
