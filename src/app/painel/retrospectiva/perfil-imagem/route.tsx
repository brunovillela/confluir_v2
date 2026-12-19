import { createElement } from "react"
import { ImageResponse } from "next/og"

import { getSessaoPainel } from "@/lib/auth"
import { meuResumo } from "@/lib/db/retrospectiva"
import { nomeEntidade, obterOrganizacao } from "@/lib/db/organizacao"
import { CARDS, PERFIL_TEXTO } from "@/lib/retrospectiva/textos"

import { DESENHO_PERFIL, type NoDeIcone } from "./icones-perfil"

/**
 * A imagem é desenhada fora do CSS do sistema (o gerador não lê variáveis),
 * então repete aqui os valores de globals.css: navy-900/800, primary-400/500,
 * info-500 e sidebar-foreground. Mudou a marca lá, muda aqui.
 */
const COR = {
  navy900: "#091747",
  navy800: "#1c306b",
  laranja: "#ff5722",
  laranjaClaro: "#ff8462",
  azul: "#4294d4",
  texto: "#e9ebf1",
}

/**
 * Imagem do card de PERFIL para compartilhar (19/12/2026). Só o nome do
 * perfil, o ícone e a frase — nenhum número. O nome da pessoa e o nome e o
 * logo da entidade só entram se ela marcar (`?nome=1`, `?entidade=1`).
 * Autentica aqui mesmo (rota fora do layout do painel) e lê só o resumo da
 * própria pessoa.
 */
export async function GET(req: Request): Promise<Response> {
  const sessao = await getSessaoPainel()
  if (!sessao) return new Response("Não autorizado", { status: 401 })
  const resumo = await meuResumo()
  if (!resumo) return new Response("Indisponível", { status: 404 })

  const url = new URL(req.url)
  const params = url.searchParams
  const nome = params.get("nome") === "1" ? resumo.nome : null
  const comEntidade = params.get("entidade") === "1"
  const [entidade, organizacao] = comEntidade ? await Promise.all([nomeEntidade(), obterOrganizacao()]) : [null, null]
  const logoEntidade = organizacao?.logoUrl ?? null
  const perfil = PERFIL_TEXTO[resumo.perfil]
  const marcaConfluir = new URL("/logo-confluir-completa-dark.png", url.origin).toString()

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "120px 96px 96px",
          color: COR.texto,
          backgroundColor: COR.navy900,
          backgroundImage: `radial-gradient(circle at 50% 30%, ${COR.laranja}66, transparent 55%), radial-gradient(circle at 90% 95%, ${COR.azul}55, transparent 50%)`,
          textAlign: "center",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 24 }}>
          {logoEntidade && (
            <div style={{ display: "flex", padding: 20, borderRadius: 28, backgroundColor: COR.texto }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no servidor */}
              <img src={logoEntidade} alt="" height={110} style={{ height: 110, objectFit: "contain" }} />
            </div>
          )}
          <div style={{ display: "flex", fontSize: 36, letterSpacing: 10, textTransform: "uppercase", color: COR.laranjaClaro, fontWeight: 700 }}>
            {CARDS.perfil.titulo(resumo.ano)}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 48 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              width: 300,
              height: 300,
              borderRadius: 9999,
              backgroundColor: `${COR.laranja}29`,
              border: `3px solid ${COR.laranja}80`,
              boxShadow: `0 0 120px ${COR.laranja}55`,
              color: COR.laranjaClaro,
            }}
          >
            <IconeSvg nos={DESENHO_PERFIL[resumo.perfil]} tamanho={150} cor={COR.laranjaClaro} />
          </div>
          <div style={{ display: "flex", fontSize: 128, fontWeight: 700, lineHeight: 1.05 }}>{perfil.nome}</div>
          <div
            style={{
              display: "flex",
              fontSize: 50,
              lineHeight: 1.35,
              padding: "40px 48px",
              borderRadius: 40,
              backgroundColor: `${COR.navy800}b3`,
              border: `2px solid ${COR.laranja}66`,
            }}
          >
            {perfil.frase}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, fontSize: 40 }}>
          {nome && <div style={{ display: "flex", fontWeight: 700 }}>{nome}</div>}
          {entidade && <div style={{ display: "flex", opacity: 0.85 }}>{entidade}</div>}
          {/* eslint-disable-next-line @next/next/no-img-element -- marca d'água na imagem gerada */}
          <img src={marcaConfluir} alt="" width={270} height={90} style={{ marginTop: 24, opacity: 0.55 }} />
        </div>
      </div>
    ),
    { width: 1080, height: 1920, headers: { "Cache-Control": "private, no-store" } }
  )
}

/** Ícone do lucide desenhado direto em SVG (o gerador não roda componentes de cliente). */
function IconeSvg({ nos, tamanho, cor }: { nos: NoDeIcone; tamanho: number; cor: string }) {
  return (
    <svg
      width={tamanho}
      height={tamanho}
      viewBox="0 0 24 24"
      fill="none"
      stroke={cor}
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {nos.map(([tag, { key, ...atributos }]) => createElement(tag, { key, ...atributos }))}
    </svg>
  )
}
