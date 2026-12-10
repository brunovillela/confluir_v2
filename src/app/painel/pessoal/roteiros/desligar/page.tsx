import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

import { DesligarForm } from "../forms"

export const metadata: Metadata = { title: "Desligar funcionário — Confluir" }

/** Desligar (30/11/2026): data, motivo e aviso prévio; abre o roteiro. */
export default async function DesligarPage({ searchParams }: { searchParams: Promise<{ vinculo?: string; motivo?: string }> }) {
  await requirePermissao("pessoal_gestao")
  const sp = await searchParams
  if (!sp.vinculo) notFound()
  const admin = await createAdminClient()
  const { data: v } = await admin
    .from("vinculos_trabalhistas")
    .select("id, trabalhador_id, cargo, contrato_demissao")
    .eq("id", sp.vinculo)
    .eq("empregador_id", await tenantAtual())
    .maybeSingle()
  if (!v?.trabalhador_id) notFound()
  const nome = (await nomesDosUsuarios([String(v.trabalhador_id)])).get(String(v.trabalhador_id)) ?? "(sem nome)"
  return (
    <>
      <RotuloTrilha valores={{ roteiros: "Admissões e desligamentos", desligar: "Desligar" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/pessoal/${v.trabalhador_id}`}>
            <ArrowLeft />
            {nome}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Desligar {nome}</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {texto(v.cargo) ?? "Vínculo"} — a pessoa sai dos ativos na data informada. O roteiro mostra o que ainda a prende à entidade: banco de
          horas, férias, plano de saúde, carro, patrimônio, diárias, acesso ao sistema…
        </p>
      </div>
      {v.contrato_demissao && (
        <Alert variant="warning">
          <AlertDescription>Este vínculo já tem data de desligamento; enviar de novo corrige a data e o motivo.</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="pt-6">
          <DesligarForm vinculoId={String(v.id)} nome={nome} hoje={texto(v.contrato_demissao) ?? hojeSP()} motivo={sp.motivo ?? null} />
        </CardContent>
      </Card>
    </>
  )
}
