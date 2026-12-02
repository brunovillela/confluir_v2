import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { MessageSquareWarning } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  CamposItemViagem,
  SituacaoViagemBadge,
  TituloItemViagem,
} from "@/components/viagens"
import { requirePermissao } from "@/lib/auth"
import { listarFornecedores } from "@/lib/db/compras"
import {
  buscarViagem,
  nomeDoEvento,
  obterConfigViagens,
  opcoesDoFormViagem,
  pedidoEmCimaDaHora,
  pedidoParaEdicao,
  podeEditarViagem,
} from "@/lib/db/viagens"
import { alteracoesDaViagem, ROTULO_ALTERACAO } from "@/lib/db/viagens-alteracoes"
import { quartosDaViagem } from "@/lib/db/viagens-quartos"
import { ViagemForm } from "@/components/viagem-form"
import { VoltarLista } from "@/components/voltar-lista"
import { urlVoucher } from "@/lib/db/viagens-atendimento"
import { formatarCnpjCpf, formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { ROTULO_BENEFICIARIO } from "@/lib/viagens-constantes"

import { projetosAbertosParaTransferencia } from "@/lib/db/projetos"

import { editarViagemGestaoAction } from "../actions"
import { AcoesViagem, ItemAtendimento, ReservaItemForm, ResolverAlteracaoForm } from "./atendimento"
import { QuartoHospedagem } from "./quarto"
import { VincularProjetoViagem } from "./vincular-projeto"

export const metadata: Metadata = { title: "Viagem — Confluir" }

/** Uma viagem na gestão: os dados de quem viaja, a reserva de cada item e o fecho. */
export default async function ViagemGestaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ salvo?: string; editado?: string }>
}) {
  const sessao = await requirePermissao("viagens_gestao")
  const [{ id }, { salvo, editado }] = await Promise.all([params, searchParams])
  const viagem = await buscarViagem(id)
  if (!viagem) notFound()

  const encerrada = viagem.situacao === "cancelada" || viagem.situacao === "recusada"
  const config = await obterConfigViagens().catch(() => null)
  const emCimaDaHora =
    (viagem.situacao === "solicitada" || viagem.situacao === "em_atendimento") &&
    pedidoEmCimaDaHora(viagem, config?.antecedenciaDias ?? null)
  const editavel = podeEditarViagem(viagem, { usuarioId: sessao.usuario.id as string, gestao: true })
  const [fornecedores, projetos, vouchers, alteracoes, opcoes, quartos] = await Promise.all([
    encerrada ? Promise.resolve([]) : listarFornecedores(),
    viagem.projetoId || encerrada ? Promise.resolve([]) : projetosAbertosParaTransferencia().catch(() => []),
    Promise.all(viagem.itens.map(async (i) => [i.id, await urlVoucher(i.voucher)] as const)),
    alteracoesDaViagem(viagem.id),
    editavel ? opcoesDoFormViagem() : null,
    quartosDaViagem(viagem),
  ])
  const paraEditar = opcoes ? pedidoParaEdicao(viagem, opcoes.eventos, opcoes.departamentos) : null
  const abertas = alteracoes.filter((a) => !a.resolvidoEm)
  const urls = new Map(vouchers)
  const opcoesFornecedor = fornecedores.map((f) => ({
    id: f.id,
    nome: f.nome,
    cnpj_cpf: f.cnpj_cpf,
    razao: f.nome_razao ?? null,
    bloqueado: f.bloqueado,
  }))
  const convidado = viagem.beneficiarioTipo === "convidado"
  const pendentes = viagem.itens.filter((i) => !i.reservado).length
  const total = viagem.itens.reduce((s, i) => s + (i.valor ?? 0), 0)

  return (
    <>
      <div>
        <VoltarLista
          chave="viagens-solicitacoes"
          base="/painel/institucional/viagens/solicitacoes"
          rotulo="Solicitações"
          className="-ml-2 mb-2"
        />
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">
            Viagem nº {viagem.numero ?? "—"}
          </h1>
          <SituacaoViagemBadge situacao={viagem.situacao} />
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Pedida em {formatarDataHora(viagem.createdAt)}
          {viagem.solicitanteNome ? ` por ${viagem.solicitanteNome}` : ""}
          {viagem.atendidoEm &&
            ` · atendida em ${formatarDataHora(viagem.atendidoEm)}${viagem.atendidoPorNome ? ` por ${viagem.atendidoPorNome}` : ""}`}
          {!viagem.atendidoEm &&
            viagem.atendidoPorNome &&
            ` · com ${viagem.atendidoPorNome}`}
        </p>
      </div>

      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Viagem lançada.</AlertDescription>
        </Alert>
      )}
      {editado === "1" && (
        <Alert variant="success">
          <AlertDescription>Pedido atualizado.</AlertDescription>
        </Alert>
      )}
      {abertas.length > 0 && (
        <Alert variant="warning">
          <MessageSquareWarning />
          <AlertDescription>
            {abertas.length === 1
              ? `Quem viaja pediu ${abertas[0].tipo === "cancelamento" ? "o cancelamento" : "uma alteração"} — veja abaixo, em Pedidos de quem viaja.`
              : `${abertas.length} pedidos de quem viaja esperando resposta — veja abaixo.`}
          </AlertDescription>
        </Alert>
      )}
      {emCimaDaHora && (
        <Alert variant="warning">
          <AlertDescription>
            Pedido em cima da hora: a viagem começa antes dos {config?.antecedenciaDias} dias de
            antecedência recomendados.
          </AlertDescription>
        </Alert>
      )}
      {encerrada && viagem.motivoSituacao && (
        <Alert>
          <AlertDescription>
            {viagem.situacao === "recusada" ? "Recusada" : "Cancelada"}: {viagem.motivoSituacao}
          </AlertDescription>
        </Alert>
      )}

      <AcoesViagem id={viagem.id} situacao={viagem.situacao} pendentes={pendentes} />

      {paraEditar && (
        <ViagemForm
          acao={editarViagemGestaoAction}
          rotulo="Editar pedido"
          departamentos={paraEditar.departamentos}
          departamentoPadrao={null}
          eventos={paraEditar.eventos}
          edicao={paraEditar.edicao}
        />
      )}

      {alteracoes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pedidos de quem viaja</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {alteracoes.map((a) => (
              <div key={a.id} className="grid gap-2 rounded-lg border p-4 text-sm">
                <p className="text-muted-foreground text-xs">
                  <strong className="text-foreground">{ROTULO_ALTERACAO[a.tipo]}</strong> pedido em{" "}
                  {formatarDataHora(a.createdAt)}
                  {a.pedidoPorNome ? ` por ${a.pedidoPorNome}` : ""}
                </p>
                <p className="whitespace-pre-line">{a.texto}</p>
                {a.resolvidoEm ? (
                  <p className="text-muted-foreground border-t pt-2 text-xs">
                    Resolvido em {formatarDataHora(a.resolvidoEm)}
                    {a.resolvidoPorNome ? ` por ${a.resolvidoPorNome}` : ""}
                    {a.resposta ? `: ${a.resposta}` : "."}
                  </p>
                ) : (
                  <div className="border-t pt-2">
                    <ResolverAlteracaoForm id={a.id} />
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Quem viaja</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Campo
              rotulo="Nome"
              valor={`${viagem.beneficiarioNome} · ${ROTULO_BENEFICIARIO[viagem.beneficiarioTipo]}`}
            />
            {convidado && (
              <>
                <Campo
                  rotulo="CPF"
                  valor={viagem.convidadoCpf ? formatarCnpjCpf(viagem.convidadoCpf) : null}
                />
                <Campo
                  rotulo="Nascimento"
                  valor={
                    viagem.convidadoNascimento ? formatarData(viagem.convidadoNascimento) : null
                  }
                />
                <Campo rotulo="E-mail" valor={viagem.convidadoEmail} />
                <Campo rotulo="Telefone" valor={viagem.convidadoTelefone} />
              </>
            )}
            <Campo rotulo="Motivo" valor={viagem.motivo} />
            <Campo rotulo="Departamento que banca" valor={viagem.departamentoNome} />
            <Campo rotulo="Evento" valor={nomeDoEvento(viagem)} />
            {viagem.projetoId && (
              <div>
                <dt className="text-muted-foreground text-xs">Projeto</dt>
                <dd>
                  <Link href={`/painel/ferramentas/projetos/${viagem.projetoId}`} className="text-primary hover:underline">
                    {viagem.projetoTitulo ?? "(projeto)"}
                  </Link>
                </dd>
              </div>
            )}
          </dl>
          {!viagem.projetoId && !encerrada && projetos.length > 0 && (
            <div className="mt-4 border-t pt-4">
              <VincularProjetoViagem viagemId={viagem.id} projetos={projetos} />
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <CardTitle className="text-base">Passagens e hospedagens</CardTitle>
            {total > 0 && (
              <span className="text-muted-foreground text-sm">
                Total reservado: <strong className="text-foreground">{formatarMoeda(total)}</strong>
              </span>
            )}
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {viagem.itens.map((item, indice) => (
            <ItemAtendimento
              key={item.id}
              titulo={
                <>
                  <TituloItemViagem item={item} indice={indice} />
                  {item.quartoId && !item.reservado && !encerrada && (
                    <span className="border-warning/40 text-warning-fg rounded-full border px-2 py-0.5 text-xs">
                      Falta reservar o quarto
                    </span>
                  )}
                  {item.faturaId && (
                    <Link
                      href={`/painel/institucional/viagens/faturas/${item.faturaId}`}
                      className="border-info/40 text-info-fg rounded-full border px-2 py-0.5 text-xs hover:underline"
                    >
                      Faturado
                    </Link>
                  )}
                </>
              }
              reservado={item.reservado}
              editavel={!encerrada && !item.faturaId && !item.quartoId}
              resumo={
                <>
                  <CamposItemViagem item={item} voucherUrl={urls.get(item.id) ?? null} mostrarValor />
                  {quartos.porItem.has(item.id) && (
                    <QuartoHospedagem
                      {...quartos.porItem.get(item.id)!}
                      fornecedores={opcoesFornecedor}
                      editavel={!encerrada && !item.faturaId}
                    />
                  )}
                </>
              }
            >
              <ReservaItemForm
                item={{
                  id: item.id,
                  fornecedorId: item.fornecedorId,
                  localizador: item.localizador,
                  reservaDescricao: item.reservaDescricao,
                  valor: item.valor,
                  dataViagem: item.dataViagem,
                  reservaPartida: item.reservaPartida,
                  reservaChegada: item.reservaChegada,
                  reservaChegadaData: item.reservaChegadaData,
                  reservaEndereco: item.reservaEndereco,
                }}
                outrosSemReserva={
                  viagem.itens.filter((o) => o.id !== item.id && !o.reservado && !o.faturaId && !o.quartoId).length
                }
                viagemAtendida={viagem.situacao === "atendida"}
                fornecedores={opcoesFornecedor}
                temVoucher={!!item.voucher}
                tipo={item.tipo}
              />
            </ItemAtendimento>
          ))}
        </CardContent>
      </Card>
    </>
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
