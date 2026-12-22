import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"

import { TrilhaPropria } from "@/components/layout/trilha-rotulos"

import { ConvidadoForm } from "../convidado-form"

export const metadata: Metadata = { title: "Novo convidado — Confluir" }

export default async function NovoConvidadoPage() {
  await requirePermissao("custeio_institucional_edicao")
  return (
    <>
      {/* Sem o degrau "Convidados": a lista antiga não existe mais. */}
      <TrilhaPropria
        degraus={[
          { titulo: "Institucional", href: "/painel/institucional" },
          { titulo: "Custeio institucional", href: "/painel/institucional/custeios" },
          { titulo: "Novo custeio", href: "/painel/institucional/custeios/novo" },
          { titulo: "Novo convidado", href: "/painel/institucional/custeios/convidados/novo" },
        ]}
      />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/institucional/custeios/novo">
            <ArrowLeft />
            Novo custeio
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Novo convidado</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          O convidado entra no cadastro de fornecedores, como pessoa física, e volta escolhido no Novo custeio.
        </p>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dados do convidado</CardTitle>
        </CardHeader>
        <CardContent>
          <ConvidadoForm aoCancelarHref="/painel/institucional/custeios/novo" />
        </CardContent>
      </Card>
    </>
  )
}
