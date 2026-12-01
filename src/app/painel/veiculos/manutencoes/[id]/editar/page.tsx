import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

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
  compraParaVinculo,
  comprasParaVinculo,
  listarPlanos,
  obterManutencao,
} from "@/lib/db/veiculos-manutencoes"

import { ManutencaoForm } from "../../manutencao-forms"
import { voltarSeguro } from "@/lib/voltar-lista"

export const metadata: Metadata = { title: "Editar manutenção — Confluir" }

/**
 * Corrige uma manutenção lançada errado (km, valor, data, plano, compra) —
 * só a gestão da frota. Mesmo formulário do registro, já preenchido.
 */
export default async function EditarManutencaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ voltar?: string }>
}) {
  await requirePermissao("veiculos_gestao")
  const { id } = await params
  const voltar = voltarSeguro((await searchParams).voltar, "/painel/veiculos", "")
  const detalhe = `/painel/veiculos/manutencoes/${id}${voltar ? `?voltar=${encodeURIComponent(voltar)}` : ""}`
  const m = await obterManutencao(id)
  if (!m) notFound()

  const [frota, fornecedores, { planos }, compras, compraAtual] = await Promise.all([
    listarVeiculos({ situacao: "todos" }),
    listarFornecedores(),
    listarPlanos(),
    comprasParaVinculo(),
    m.compra_id ? compraParaVinculo(m.compra_id) : Promise.resolve(null),
  ])
  // A compra já vinculada pode ser antiga e ter saído das recentes.
  const opcoesCompra =
    compraAtual && !compras.some((c) => c.id === compraAtual.id)
      ? [compraAtual, ...compras]
      : compras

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
          <Link href={detalhe}>
            <ArrowLeft />
            Manutenção
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Editar manutenção
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          {m.veiculoRotulo ?? "Veículo"} — corrija o que foi lançado errado.
          Se a manutenção cumpre uma preventiva, a contagem é refeita com os
          dados novos.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Dados do serviço</CardTitle>
          <CardDescription>
            Com a compra do serviço vinculada, a oficina, o valor e a nota
            fiscal vêm de lá.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ManutencaoForm
            voltar={voltar || undefined}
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
            compras={opcoesCompra}
            inicial={{
              id: m.id,
              veiculo_id: m.veiculo_id,
              tipo: m.tipo,
              descricao: m.descricao,
              realizada_em: m.realizada_em,
              hodometro: m.hodometro,
              local_id: m.local_id,
              valor: m.valor,
              compra_id: m.compra_id,
              nota_fiscal_numero: m.nota_fiscal_numero,
              garantia_meses: m.garantia_meses,
              garantia_km: m.garantia_km,
              plano_id: m.plano_id,
              observacoes: m.observacoes,
            }}
          />
        </CardContent>
      </Card>
    </>
  )
}
