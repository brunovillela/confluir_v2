import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { nomesDasSedes } from "@/lib/db/organizacao"
import {
  buscarVeiculo,
  listarCondutores,
  listarMovimentacoes,
} from "@/lib/db/veiculos"
import { horaSP, momentoBR } from "@/lib/veiculos-constantes"
import { voltarSeguro } from "@/lib/voltar-lista"

import { CabecalhoVeiculo } from "../../cabecalho-veiculo"
import { ExcluirMovimentacao } from "./excluir-movimentacao"
import { MovimentacaoEditarForm } from "./movimentacao-editar-form"

export const metadata: Metadata = { title: "Corrigir movimentação — Confluir" }

/** Gestão da frota corrige um lançamento de saída/devolução. */
export default async function EditarMovimentacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; movimentacaoId: string }>
  searchParams: Promise<{ voltar?: string; excluir?: string }>
}) {
  await requirePermissao("veiculos_gestao")
  const { id, movimentacaoId } = await params
  const sp = await searchParams
  // Volta à lista com os filtros, a página e a linha em que se clicou.
  const lista = `/painel/veiculos/${id}/historico`
  const voltar = voltarSeguro(sp.voltar, lista, `${lista}#reg-${movimentacaoId}`)
  const veiculo = await buscarVeiculo(id)
  if (!veiculo) notFound()

  const [movimentacoes, condutoresRes, sedes] = await Promise.all([
    listarMovimentacoes({ veiculoId: id, ids: [movimentacaoId], limite: 1 }),
    listarCondutores(),
    nomesDasSedes(),
  ])
  const m = movimentacoes[0]
  if (!m) notFound()

  return (
    <>
      <CabecalhoVeiculo
        veiculo={veiculo}
        titulo="Corrigir movimentação"
        descricao={`Saída em ${momentoBR(m.data_retirada, m.retirada_em)}${m.condutorNome ? ` com ${m.condutorNome}` : ""}${m.saidaRegistradaPor ? ` (registrada por ${m.saidaRegistradaPor})` : ""}${m.aberta ? " · em aberto" : ` · devolução em ${momentoBR(m.data_devolucao, m.devolucao_em)}${m.entradaRegistradaPor ? ` (registrada por ${m.entradaRegistradaPor})` : ""}`}`}
      />

      <div>
        <Button variant="ghost" size="sm" asChild>
          <Link href={voltar}>
            <ArrowLeft />
            Voltar ao histórico
          </Link>
        </Button>
      </div>

      <Alert variant="info">
        <AlertDescription>
          A correção recalcula a quilometragem rodada e a situação do veículo.
          Use para consertar erro de lançamento — o registro original não é
          guardado.
        </AlertDescription>
      </Alert>

      <Card>
        <CardContent>
          <MovimentacaoEditarForm
            movimentacaoId={m.id}
            veiculoId={veiculo.id}
            voltar={voltar}
            valores={{
              condutor_id: m.condutor_id,
              data_retirada: m.data_retirada,
              hora_retirada: horaSP(m.retirada_em),
              hora_devolucao: horaSP(m.devolucao_em),
              hodometro_retirada: m.hodometro_retirada,
              sede_retirada: m.sede_retirada,
              destino: m.destino,
              previsao_retorno: m.previsao_retorno,
              data_devolucao: m.data_devolucao,
              hodometro_devolucao: m.hodometro_devolucao,
              sede_devolucao: m.sede_devolucao,
              observacao_retorno: m.observacao_retorno,
            }}
            condutores={condutoresRes.condutores.map((c) => ({
              id: c.usuario_id,
              nome: c.usuarioNome ?? "(sem nome)",
            }))}
            sedes={sedes}
          />
        </CardContent>
      </Card>

      <Card className="border-destructive/30" id="excluir">
        <CardContent>
          <ExcluirMovimentacao
            movimentacaoId={m.id}
            voltar={voltar}
            abrir={sp.excluir === "1"}
            resumo={`saída em ${momentoBR(m.data_retirada, m.retirada_em)}${m.condutorNome ? ` com ${m.condutorNome}` : ""}${m.aberta ? " (em aberto)" : `, devolução em ${momentoBR(m.data_devolucao, m.devolucao_em)}`}`}
            temAgendamento={Boolean(m.agendamento_id)}
          />
        </CardContent>
      </Card>
    </>
  )
}
