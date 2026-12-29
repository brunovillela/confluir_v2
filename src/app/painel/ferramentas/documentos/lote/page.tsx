import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { lotesAbertos } from "@/lib/db/documentos-lote"
import { DIAS_DO_LOTE } from "@/lib/documentos-guarda"
import { formatarDataHora } from "@/lib/formato"

import { EnviarLoteForm } from "./enviar-form"

export const metadata: Metadata = { title: "Enviar vários documentos — Confluir" }

const BASE = "/painel/ferramentas/documentos"

export default async function EnvioEmLotePage() {
  const sessao = await requirePermissao("ferramentas_documentos_edicao")
  const abertos = await lotesAbertos(String(sessao.usuario.id))
  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Ferramentas", href: "/painel/ferramentas" },
          { titulo: "Documentos", href: BASE },
          { titulo: "Enviar vários", href: `${BASE}/lote` },
        ]}
      />
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
          <Link href={BASE}>
            <ArrowLeft />
            Documentos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Enviar vários documentos</h1>
        <p className="text-muted-foreground mt-1 text-xs">Escolha os PDFs de uma vez. Na tela seguinte você confere cada um antes de guardar.</p>
      </div>
      {abertos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Falta conferir</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {abertos.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <span>
                    Envio de {formatarDataHora(l.em)}
                    <span className="text-muted-foreground"> · {l.aConferir} de {l.total} a conferir</span>
                  </span>
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`${BASE}/lote/${l.id}`}>Continuar</Link>
                  </Button>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground mt-3 text-xs">O que não for conferido em {DIAS_DO_LOTE} dias é apagado.</p>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardContent>
          <EnviarLoteForm />
        </CardContent>
      </Card>
    </>
  )
}
