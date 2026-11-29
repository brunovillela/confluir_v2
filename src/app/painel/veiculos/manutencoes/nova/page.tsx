import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarFornecedores } from "@/lib/db/compras"
import { listarVeiculos } from "@/lib/db/veiculos"
import {
  comprasParaVinculo,
  listarPlanos,
} from "@/lib/db/veiculos-manutencoes"

import { ManutencaoForm } from "../manutencao-forms"

export const metadata: Metadata = { title: "Nova manutenção — Confluir" }

export default async function NovaManutencaoPage({
  searchParams,
}: {
  searchParams: Promise<{ veiculo?: string; tipo?: string; apontamento?: string; plano?: string }>
}) {
  await requirePermissao("veiculos_manutencao", ["veiculos_gestao"])
  const { veiculo, tipo, apontamento, plano } = await searchParams

  const [frota, fornecedores, { ativo, planos }, compras] = await Promise.all([
    listarVeiculos({ situacao: "ativos" }),
    listarFornecedores(),
    listarPlanos(),
    comprasParaVinculo(),
  ])

  const veiculos = frota.map((v) => ({
    id: v.id,
    rotulo:
      [v.codigo, v.placa, v.marca_modelo].filter(Boolean).join(" · ") ||
      "(sem identificação)",
  }))

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/veiculos/manutencoes">
            <ArrowLeft />
            Manutenções
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Registrar manutenção
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Entra no prontuário do veículo. Se cumprir uma preventiva programada,
          aponte qual — é assim que o próximo vencimento é recalculado.
        </p>
      </div>

      {!ativo ? (
        <Alert variant="destructive">
          <AlertDescription>
            As tabelas de manutenção ainda não existem no banco. Rode
            <code className="mx-1">supabase/veiculos-manutencoes.sql</code>
            no SQL Editor do Supabase.
          </AlertDescription>
        </Alert>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Dados do serviço</CardTitle>
            <CardDescription>
              Com a compra do serviço vinculada, a oficina, o valor e a nota
              fiscal vêm de lá — aqui fica o que é do veículo.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ManutencaoForm
              veiculos={veiculos}
              fornecedores={fornecedores.map((f) => ({
                id: f.id,
                nome: f.nome,
                cnpj_cpf: f.cnpj_cpf,
                razao: f.nome_razao ?? null,
                bloqueado: f.bloqueado,
              }))}
              planos={planos.map((p) => ({
                id: p.id,
                descricao: p.descricao,
                veiculo_id: p.veiculo_id,
              }))}
              compras={compras}
              veiculoFixo={veiculo}
              tipoInicial={tipo === "corretiva" ? "corretiva" : tipo === "preventiva" ? "preventiva" : undefined}
              apontamentoId={apontamento}
              planoInicial={
                plano && planos.some((p) => p.id === plano && p.veiculo_id === veiculo) ? plano : undefined
              }
            />
          </CardContent>
        </Card>
      )}
    </>
  )
}
