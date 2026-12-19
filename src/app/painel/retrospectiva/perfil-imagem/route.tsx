import { ImageResponse } from "next/og"

import { getSessaoPainel } from "@/lib/auth"
import { meuResumo } from "@/lib/db/retrospectiva"
import { nomeEntidade } from "@/lib/db/organizacao"
import { CARDS, PERFIL_TEXTO } from "@/lib/retrospectiva/textos"

/**
 * Imagem do card de PERFIL para compartilhar (19/12/2026). Só o nome do
 * perfil e a frase — nenhum número. O nome da pessoa e o da entidade só
 * entram se ela marcar (`?nome=1`, `?entidade=1`). Autentica aqui mesmo
 * (rota fora do layout do painel) e lê só o resumo da própria pessoa.
 */
export async function GET(req: Request): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao) return new Response("Não autorizado", { status: 401 })
  const resumo = await meuResumo()
  if (!resumo) return new Response("Indisponível", { status: 404 })

  const params = new URL(req.url).searchParams
  const nome = params.get("nome") === "1" ? resumo.nome : null
  const entidade = params.get("entidade") === "1" ? await nomeEntidade() : null
  const perfil = PERFIL_TEXTO[resumo.perfil]

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 96,
          color: "white",
          backgroundImage: "linear-gradient(135deg, #6d28d9, #a21caf)",
        }}
      >
        <div style={{ display: "flex", fontSize: 40, letterSpacing: 6, textTransform: "uppercase", opacity: 0.85 }}>
          {CARDS.perfil.titulo(resumo.ano)}
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 40 }}>
          <div style={{ display: "flex", fontSize: 128, fontWeight: 700, lineHeight: 1.05 }}>{perfil.nome}</div>
          <div style={{ display: "flex", fontSize: 52, lineHeight: 1.3, opacity: 0.92 }}>{perfil.frase}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 12, fontSize: 40, opacity: 0.85 }}>
          {nome && <div style={{ display: "flex", fontWeight: 700 }}>{nome}</div>}
          {entidade && <div style={{ display: "flex" }}>{entidade}</div>}
          <div style={{ display: "flex" }}>{`Retrospectiva ${resumo.ano}`}</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1920, headers: { "Cache-Control": "private, no-store" } }
  )
}
