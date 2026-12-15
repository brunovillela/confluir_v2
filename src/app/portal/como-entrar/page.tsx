import type { Metadata } from "next"
import Link from "next/link"
import { redirect } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { AvisoPrivacidade } from "@/components/aviso-privacidade"
import { Marca } from "@/components/marca"
import { Button } from "@/components/ui/button"
import ComoEntrar from "@/conteudo/portal/visao-geral/como-entrar.mdx"
import { getVisualizacaoPortal } from "@/lib/visualizacao-filiado"

// O sufixo vem do modelo do layout do portal (A183).
export const metadata: Metadata = { title: "Como entrar" }

/**
 * O artigo "Como entrar" da Ajuda, sem login: é a dúvida de quem ainda não
 * entrou. O resto da Ajuda continua pedindo a entrada. Quem já está dentro vai
 * ao mesmo artigo na Ajuda.
 */
export default async function ComoEntrarPage() {
  if (await getVisualizacaoPortal()) redirect("/portal/ajuda/visao-geral/como-entrar")

  return (
    <main className="bg-muted/40 flex min-h-svh flex-col items-center gap-6 p-4 py-8">
      <Marca variante="completa" />
      <article className="bg-card w-full max-w-2xl rounded-xl border p-4 sm:p-6">
        {/* sm dá 40 px no toque: min-h-11 completa os 44 (DESIGN.md, Botões). */}
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2 pointer-coarse:min-h-11">
          <Link href="/portal">
            <ArrowLeft />
            Voltar à entrada
          </Link>
        </Button>
        <h1 className="mb-4 text-2xl font-semibold tracking-tight">Como entrar no portal</h1>
        <ComoEntrar />
      </article>
      <AvisoPrivacidade className="mt-0" />
    </main>
  )
}
