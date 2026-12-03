import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { listarCentrosCustoParaCompra, listarDepartamentos } from "@/lib/db/compras"
import { buscarCentroCusto } from "@/lib/db/financeiro"
import { obterProjeto, projetoTemOrdemPagaOuProcessando } from "@/lib/db/projetos"
import { podeAcessar } from "@/lib/permissoes"

import { atualizarProjetoAction } from "../../actions"
import { ProjetoForm } from "../../projeto-form"
import { rotuloCentroCusto } from "@/lib/centros-custo-rotulo"

export const metadata: Metadata = { title: "Editar projeto — Confluir" }

export default async function EditarProjetoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const sessao = await requirePermissao("ferramentas_projetos_edicao")
  const { id } = await params
  const financeiro = podeAcessar(sessao.permissoes, "financeiro_pagamento")

  const [projeto, centros, departamentos, temOrdemPaga] = await Promise.all([
    obterProjeto(id),
    listarCentrosCustoParaCompra(),
    listarDepartamentos(),
    financeiro ? Promise.resolve(false) : projetoTemOrdemPagaOuProcessando(id),
  ])
  if (!projeto) notFound()
  // O centro atual que não aceita mais lançamento continua na lista (sem ele,
  // salvar o projeto apagaria o centro sem ninguém pedir).
  if (projeto.centroCustoId && !centros.some((c) => c.id === projeto.centroCustoId)) {
    const atual = await buscarCentroCusto(projeto.centroCustoId)
    if (atual)
      centros.unshift({ id: atual.id, nome: rotuloCentroCusto(atual), departamentoId: atual.departamento_id ?? null })
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/painel/ferramentas/projetos/${id}`}>
            <ArrowLeft />
            Voltar ao projeto
          </Link>
        </Button>
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">Editar projeto</h1>

      <Card>
        <CardContent className="pt-6">
          <ProjetoForm
            action={atualizarProjetoAction}
            dados={{
              id: projeto.id,
              titulo: projeto.titulo,
              tipo: projeto.tipo,
              detalhamento: projeto.detalhamento,
              orcamento: projeto.orcamento,
              inicio: projeto.inicio,
              termino_previsao: projeto.termino_previsao,
              centro_custo_id: projeto.centroCustoId,
              departamento_id: projeto.departamentoId,
              estrategico: projeto.estrategico,
            }}
            centros={centros.map((c) => ({ id: c.id, rotulo: c.nome, departamentoId: c.departamentoId }))}
            departamentos={departamentos}
            travaCentro={
              temOrdemPaga
                ? "O projeto tem ordem de pagamento em Processando ou paga: o departamento e o centro de custo só podem ser trocados pelo Financeiro."
                : null
            }
          />
        </CardContent>
      </Card>
    </>
  )
}
