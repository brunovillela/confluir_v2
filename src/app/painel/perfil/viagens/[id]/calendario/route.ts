import { getSessaoPainel } from "@/lib/auth"
import { buscarViagem } from "@/lib/db/viagens"
import { podeAcessar } from "@/lib/permissoes"
import { calendarioDaViagem } from "@/lib/viagens-agenda"

/**
 * O arquivo de calendário (.ics) da viagem reservada: um evento por
 * passagem e por hospedagem, para pôr na agenda do Google, do Outlook ou do
 * celular. Abre para quem viaja, quem pediu e a equipe de viagens.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await getSessaoPainel()
  if (!sessao) return new Response("Sem acesso", { status: 403 })
  const { id } = await params
  const viagem = await buscarViagem(id)
  const usuarioId = sessao.usuario.id as string
  if (
    !viagem ||
    (viagem.beneficiarioUsuarioId !== usuarioId &&
      viagem.solicitanteId !== usuarioId &&
      !podeAcessar(sessao.permissoes, "viagens_gestao"))
  ) {
    return new Response("Viagem não encontrada", { status: 404 })
  }
  if (viagem.situacao !== "atendida") {
    return new Response("A viagem ainda não está reservada", { status: 409 })
  }
  return new Response(calendarioDaViagem(viagem), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="viagem-${viagem.numero ?? "confluir"}.ics"`,
      "Cache-Control": "private, no-store",
    },
  })
}
