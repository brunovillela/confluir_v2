import { tenantAtual } from "@/lib/tenant"
import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { createAdminClient } from "@/lib/supabase/admin"

import { VinculoForm } from "../vinculo-form"

export const metadata: Metadata = { title: "Novo vínculo — Confluir" }

export default async function NovoVinculoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** Mudança de emprego pedida pelo portal (pedidos do portal, revisão da Filiação, item 34). */
  searchParams: Promise<{ fonte?: string; matricula?: string; cargo?: string; lotacao?: string; admissao?: string }>
}) {
  await requirePermissao("filiacao_gestao")

  const { id } = await params
  const sp = await searchParams
  const so = (v: string | undefined, max = 120) => (v && v.trim() ? v.trim().slice(0, max) : null)
  const inicial = {
    fonte_pagadora_id: so(sp.fonte, 40),
    matricula: so(sp.matricula, 40),
    cargo: so(sp.cargo),
    lotacao: so(sp.lotacao),
    data_entrada_admissao: /^\d{4}-\d{2}-\d{2}$/.test(sp.admissao ?? "") ? sp.admissao! : null,
  }
  const admin = await createAdminClient()
  const [{ data: filiado }, fontes] = await Promise.all([
    admin
      .from("filiacoes")
      .select("id, nome_completo")
      .eq("id", id)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle(),
    listarFontesPagadoras(),
  ])
  if (!filiado) notFound()

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/filiados/${id}`}>
            <ArrowLeft />
            {filiado.nome_completo ?? "Filiado"}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Novo vínculo de filiação
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Adiciona um vínculo ao histórico de {filiado.nome_completo ?? "—"}.
        </p>
      </div>
      <VinculoForm
        filiadoId={id}
        inicial={inicial}
        fontes={fontes.map((f) => ({
          id: f.id,
          nome: f.nome_fantasia ?? f.nome_razao ?? "(sem nome)",
          fundoPensao: f.fundo_pensao === true,
        }))}
      />
    </>
  )
}
