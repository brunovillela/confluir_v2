import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { cadastroFeriados } from "@/lib/db/feriados"

import { AdmitirForm } from "../forms"

export const metadata: Metadata = { title: "Admitir funcionário — Confluir" }

/** Admitir (30/11/2026): cria a pessoa (se preciso) e o vínculo, e abre o roteiro. */
export default async function AdmitirPage() {
  await requirePermissao("pessoal_gestao")
  const c = await cadastroFeriados().catch(() => null)
  const lotacoes = (c?.sedes ?? []).map((s) => s.nome)
  return (
    <>
      <RotuloTrilha valores={{ roteiros: "Admissões e desligamentos", admitir: "Admitir" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/roteiros">
            <ArrowLeft />
            Admissões e desligamentos
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Admitir funcionário</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Grava o vínculo com a entidade e abre o roteiro da admissão: o que falta (ASO, jornada, função, relógio, plano de saúde, acesso…) aparece
          lá, e cada item se marca sozinho quando é feito.
        </p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <AdmitirForm lotacoes={lotacoes} hoje={hojeSP()} />
        </CardContent>
      </Card>
    </>
  )
}
