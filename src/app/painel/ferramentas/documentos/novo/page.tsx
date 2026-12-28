import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarCategoriasDocumentos } from "@/lib/db/documentos"
import { controleAtivo, departamentosParaDocumento } from "@/lib/db/documentos-controlados"

import { NovoControladoForm } from "../controlado-forms"
import { DocumentoForm } from "../documento-forms"

export const metadata: Metadata = { title: "Novo documento — Confluir" }

export default async function NovoDocumentoPage({ searchParams }: { searchParams: Promise<{ controlado?: string }> }) {
  await requirePermissao("ferramentas_documentos_edicao")
  const controlado = (await searchParams).controlado === "1" && (await controleAtivo())
  const [categorias, departamentos] = await Promise.all([
    controlado ? [] : listarCategoriasDocumentos(),
    controlado ? departamentosParaDocumento() : [],
  ])

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
          <Link href="/painel/ferramentas/documentos">
            <ArrowLeft />
            Documentos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">{controlado ? "Novo documento controlado" : "Novo documento"}</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {controlado
            ? "Política, manual, procedimento, instrução ou formulário, escrito aqui e com aprovação e revisões"
            : "Crie o documento e, se quiser, já anexe o primeiro arquivo (novas versões entram na página do documento)"}
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Dados do documento</CardTitle>
        </CardHeader>
        <CardContent>
          {controlado ? (
            <NovoControladoForm departamentos={departamentos} aoCancelarHref="/painel/ferramentas/documentos" />
          ) : (
            <DocumentoForm categorias={categorias} aoCancelarHref="/painel/ferramentas/documentos" />
          )}
        </CardContent>
      </Card>
    </>
  )
}
