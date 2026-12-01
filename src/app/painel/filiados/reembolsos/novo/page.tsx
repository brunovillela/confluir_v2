import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import type { SugestaoFiliado } from "@/components/filiado-picker"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { ehTipoReembolso } from "@/lib/reembolsos-tipos"
import { listarProjetos } from "@/lib/db/projetos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

import { ReembolsoForm } from "../reembolso-form"

export const metadata: Metadata = { title: "Novo reembolso — Confluir" }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default async function NovoReembolsoPage({
  searchParams,
}: {
  searchParams: Promise<{ filiado?: string; tipo?: string; valor?: string; justificativa?: string }>
}) {
  await requirePermissao("filiacao_reembolsos", ["filiacao_gestao"])
  const { filiado, tipo, valor, justificativa } = await searchParams
  // Pré-preenchimento vindo de outra tela (ex.: descontos depois da exclusão,
  // no Controle de envio). Tudo segue editável no formulário.
  const valorInicial = valor && /^\d+(\.\d{1,2})?$/.test(valor) ? Number(valor) : null
  const preenchido = {
    tipo: ehTipoReembolso(tipo) ? tipo : null,
    valor: valorInicial,
    justificativa: justificativa ? justificativa.slice(0, 1000) : null,
  }

  const [projetos, inicial] = await Promise.all([
    listarProjetos({ situacao: "andamento" }),
    filiadoInicial(filiado),
  ])

  const voltar = inicial ? `/painel/filiados/${inicial.id}` : "/painel/filiados/reembolsos"

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href={voltar}>
            <ArrowLeft />
            {inicial ? "Perfil do filiado" : "Reembolsos"}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Lançar reembolso</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Valores que a entidade devolve ao filiado — desconto salarial de greve, cobrança indevida, despesa em atividade sindical. A ordem de
          pagamento nasce em autorização.
        </p>
      </div>
      <ReembolsoForm
        projetos={projetos
          .map((p) => ({ id: p.id, titulo: p.titulo ?? "(sem título)" }))
          .sort((a, b) => a.titulo.localeCompare(b.titulo, "pt-BR"))}
        filiadoInicial={inicial}
        preenchido={preenchido}
        voltarPara={voltar}
      />
    </>
  )
}

async function filiadoInicial(id: string | undefined): Promise<SugestaoFiliado | null> {
  if (!id || !UUID.test(id)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id, nome_completo, cpf, matricula_sindical, filiacao_condicao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("id", id)
    .maybeSingle()
  return (data as SugestaoFiliado | null) ?? null
}
