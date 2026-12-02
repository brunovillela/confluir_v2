import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CalendarPlus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ItensViagemDetalhe, SituacaoViagemBadge } from "@/components/viagens"
import { requireSessaoPainel } from "@/lib/auth"
import {
  buscarViagem,
  nomeDoEvento,
  opcoesDoFormViagem,
  pedidoParaEdicao,
  podeEditarViagem,
} from "@/lib/db/viagens"
import { alteracoesDaViagem, ROTULO_ALTERACAO } from "@/lib/db/viagens-alteracoes"
import { colegasDeQuarto } from "@/lib/db/viagens-quartos"
import { ViagemForm } from "@/components/viagem-form"
import { viagemPorVir } from "@/lib/viagens-agenda"
import { hojeSP } from "@/lib/db/comum"
import { urlVoucher } from "@/lib/db/viagens-atendimento"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { ROTULO_BENEFICIARIO } from "@/lib/viagens-constantes"

import { editarMinhaViagemAction } from "../actions"
import { CancelarViagemBotao } from "../cancelar-viagem"
import { PedirAlteracao } from "../pedir-alteracao"

export const metadata: Metadata = { title: "Viagem — Confluir" }

/** Uma viagem vista por quem viaja ou por quem a pediu. */
export default async function MinhaViagemPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ salvo?: string; editado?: string }>
}) {
  const sessao = await requireSessaoPainel()
  const usuarioId = sessao.usuario.id as string
  const [{ id }, { salvo, editado }] = await Promise.all([params, searchParams])
  const viagem = await buscarViagem(id)
  if (
    !viagem ||
    (viagem.beneficiarioUsuarioId !== usuarioId && viagem.solicitanteId !== usuarioId)
  ) {
    notFound()
  }

  const paraSi = viagem.beneficiarioUsuarioId === usuarioId
  const editavel = podeEditarViagem(viagem, { usuarioId, gestao: false })
  const [vouchers, alteracoes, opcoes, colegas] = await Promise.all([
    Promise.all(viagem.itens.map(async (i) => [i.id, await urlVoucher(i.voucher)] as const)).then(
      (l) => new Map(l)
    ),
    alteracoesDaViagem(viagem.id),
    editavel ? opcoesDoFormViagem() : null,
    colegasDeQuarto(viagem.itens),
  ])
  const paraEditar = opcoes ? pedidoParaEdicao(viagem, opcoes.eventos, opcoes.departamentos) : null
  const podePedir = viagem.situacao === "em_atendimento" || viagem.situacao === "atendida"
  const porVir = viagemPorVir(viagem, hojeSP())

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
          <Link href="/painel/perfil/viagens">
            <ArrowLeft />
            Minhas viagens
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Viagem nº {viagem.numero ?? "—"}
          </h1>
          <SituacaoViagemBadge situacao={viagem.situacao} />
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Pedida em {formatarDataHora(viagem.createdAt)}
          {viagem.solicitanteNome && !paraSi ? ` por ${viagem.solicitanteNome}` : ""}
        </p>
      </div>

      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>
            Solicitação enviada. A equipe de viagens vai cotar com as agências, e você recebe um
            e-mail quando estiver tudo reservado.
          </AlertDescription>
        </Alert>
      )}

      {editado === "1" && (
        <Alert variant="success">
          <AlertDescription>Pedido atualizado.</AlertDescription>
        </Alert>
      )}

      {viagem.motivoSituacao && (viagem.situacao === "recusada" || viagem.situacao === "cancelada") && (
        <Alert>
          <AlertDescription>{viagem.motivoSituacao}</AlertDescription>
        </Alert>
      )}

      {paraEditar && (
        <ViagemForm
          acao={editarMinhaViagemAction}
          rotulo="Editar pedido"
          departamentos={paraEditar.departamentos}
          departamentoPadrao={null}
          eventos={paraEditar.eventos}
          edicao={paraEditar.edicao}
        />
      )}
      {podePedir && <PedirAlteracao viagemId={viagem.id} />}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-base">Dados da viagem</CardTitle>
            {viagem.situacao === "solicitada" && <CancelarViagemBotao id={viagem.id} />}
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Campo
              rotulo="Quem viaja"
              valor={`${paraSi ? "Você" : viagem.beneficiarioNome} · ${ROTULO_BENEFICIARIO[viagem.beneficiarioTipo]}`}
            />
            <Campo rotulo="Motivo" valor={viagem.motivo} />
            <Campo rotulo="Departamento que banca" valor={viagem.departamentoNome} />
            <Campo rotulo="Evento" valor={nomeDoEvento(viagem)} />
            {viagem.atendidoEm && (
              <Campo rotulo="Atendida em" valor={formatarData(viagem.atendidoEm)} />
            )}
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Passagens e hospedagens</CardTitle>
            {viagem.situacao === "atendida" && (
              // Rota de download: <a> comum, não Link.
              <Button asChild variant="outline" size="sm">
                <a href={`/painel/perfil/viagens/${viagem.id}/calendario`}>
                  <CalendarPlus />
                  {porVir ? "Pôr na agenda" : "Baixar para a agenda"}
                </a>
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <ItensViagemDetalhe itens={viagem.itens} vouchers={vouchers} colegas={colegas} />
        </CardContent>
      </Card>

      <Pedidos alteracoes={alteracoes} />
    </>
  )
}

function Pedidos({
  alteracoes,
}: {
  alteracoes: Awaited<ReturnType<typeof alteracoesDaViagem>>
}) {
  if (alteracoes.length === 0) return null
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Seus pedidos à equipe</CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3">
        {alteracoes.map((a) => (
          <div key={a.id} className="grid gap-1 rounded-lg border p-4 text-sm">
            <p className="text-muted-foreground text-xs">
              <strong className="text-foreground">{ROTULO_ALTERACAO[a.tipo]}</strong> pedido em{" "}
              {formatarDataHora(a.createdAt)}
              {a.pedidoPorNome ? ` por ${a.pedidoPorNome}` : ""}
            </p>
            <p className="whitespace-pre-line">{a.texto}</p>
            <p className="text-muted-foreground border-t pt-2 text-xs">
              {a.resolvidoEm
                ? `Resolvido em ${formatarDataHora(a.resolvidoEm)}${a.resposta ? `: ${a.resposta}` : "."}`
                : "Aguardando a equipe de viagens."}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function Campo({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd>{valor ?? "—"}</dd>
    </div>
  )
}
