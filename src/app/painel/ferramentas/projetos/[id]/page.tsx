import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CircleAlert, Flag, Pencil, Plus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Progress } from "@/components/ui/progress"
import { Gantt } from "@/components/gantt"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { custeioVisivelPara } from "@/lib/custeio-constantes"
import { demandaDoProjeto, listarPessoasAtribuiveis, listarTarefas, listarTarefasAvulsas } from "@/lib/db/nucleo"
import { hojeSP } from "@/lib/db/comum"
import { listarMarcos, listarTransferencias, obterProjeto, projetosAbertosParaTransferencia } from "@/lib/db/projetos"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { situacaoDoProjeto } from "@/lib/projetos-constantes"

import { Dado } from "../../dados-resumo"
import { IncluirTarefas } from "../../tarefas/tarefa-forms"
import { TarefasLista } from "../../tarefas/tarefas-lista"
import { SeloSituacaoProjeto } from "../selo-situacao"
import { listarModelos } from "@/lib/db/modelos"

import { UsarModelo } from "../../demandas/modelos/usar-modelo"
import { MarcosProjeto } from "./marcos"
import { ProjetoAcoes } from "./projeto-acoes"
import { DespesasDoProjeto } from "./despesas"
import { EventosDoProjeto } from "./eventos"

export const metadata: Metadata = { title: "Projeto — Confluir" }

export default async function ProjetoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** incluir: abre o cartão vazio de Marcos ou de Tarefas com o formulário (botões do topo). */
  /** ordens/ficaram/quais: resultado da troca do centro do projeto nas ordens (Editar). */
  searchParams: Promise<{ salvo?: string; incluir?: string; ordens?: string; ficaram?: string; quais?: string }>
}) {
  const sessao = await requirePermissao("ferramentas_projetos", [
    "ferramentas_projetos_edicao",
  ])
  const editor = podeAcessar(sessao.permissoes, "ferramentas_projetos_edicao")
  // Mexe nas tarefas do projeto quem edita o projeto ou cuida de Tarefas/Demandas.
  const editaTarefas = editor || podeAcessar(sessao.permissoes, "ferramentas_tarefas", ["ferramentas_demandas"])
  const veDemandas = podeAcessar(sessao.permissoes, "ferramentas_demandas", ["ferramentas_tarefas"])
  // Mesma chave da página do reembolso: o nome e o tipo só para quem a abre.
  const veReembolsos = podeAcessar(sessao.permissoes, "filiacao_reembolsos", ["filiacao_gestao"])
  const { id } = await params
  const { salvo, incluir, ordens: ordensTrocadas, ficaram, quais } = await searchParams

  const [projeto, tarefas, demanda, pessoas, avulsas, marcos, modelos, destinos, transferencias] = await Promise.all([
    obterProjeto(id, { comFiliados: veReembolsos }),
    listarTarefas({ paiTipo: "projeto", paiId: id }),
    demandaDoProjeto(id),
    editaTarefas ? listarPessoasAtribuiveis() : Promise.resolve([]),
    editaTarefas ? listarTarefasAvulsas() : Promise.resolve([]),
    listarMarcos(id),
    editor ? listarModelos("projeto") : Promise.resolve([]),
    editor ? projetosAbertosParaTransferencia(id) : Promise.resolve([]),
    listarTransferencias(id),
  ])
  if (!projeto) notFound()
  // Transfere despesa quem edita projetos, com este projeto em andamento.
  const transfere = editor && projeto.finalizado !== true
  const concluidas = tarefas.tarefas.filter((t) => t.concluido).length
  const pendentes = tarefas.tarefas.length - concluidas
  // Marcos e Tarefas só aparecem com histórico; vazios, quem edita os começa
  // pelos botões do topo (que abrem o cartão com o formulário).
  const criaMarco = editor && !projeto.finalizado
  const criaTarefa = editaTarefas && !projeto.finalizado
  const mostraMarcos = marcos.length > 0 || (criaMarco && incluir === "marco")
  const mostraTarefas = tarefas.tarefas.length > 0 || (criaTarefa && incluir === "tarefa")

  const saldo =
    projeto.orcamento != null ? projeto.orcamento - projeto.gasto.total : null

  const periodo =
    projeto.inicio || projeto.termino_previsao
      ? `${projeto.inicio ? formatarData(projeto.inicio) : "?"}${
          projeto.termino_previsao ? ` a ${formatarData(projeto.termino_previsao)}` : ""
        }`
      : "—"
  const hoje = hojeSP()
  // A mesma conta da carteira (lista de projetos), com as tarefas já lidas.
  const situacao = situacaoDoProjeto(
    {
      finalizado: projeto.finalizado === true,
      terminoPrevisao: projeto.termino_previsao,
      marcos: marcos.map((m) => ({ titulo: m.titulo, dataPrevista: m.dataPrevista, concluido: Boolean(m.concluidoEm) })),
      tarefasAtrasadas: tarefas.tarefas.filter((t) => t.situacao === "atrasada").length,
      saldo,
    },
    hoje
  )
  const usoOrcamento =
    projeto.orcamento != null && projeto.orcamento > 0
      ? (projeto.gasto.total / projeto.orcamento) * 100
      : null

  return (
    <>
      <Button variant="ghost" size="sm" asChild className="self-start">
        <Link href="/painel/ferramentas/projetos">
          <ArrowLeft />
          Projetos
        </Link>
      </Button>

      {salvo && (
        <Alert variant="success">
          <AlertDescription>
            Projeto salvo com sucesso.
            {ordensTrocadas != null &&
              (Number(ordensTrocadas) > 0
                ? ` O centro de custo novo passou para ${ordensTrocadas} ${Number(ordensTrocadas) === 1 ? "ordem" : "ordens"} de pagamento do projeto.`
                : " Nenhuma ordem de pagamento do projeto precisou trocar de centro.")}
          </AlertDescription>
        </Alert>
      )}
      {salvo && Number(ficaram) > 0 && (
        <Alert variant="warning">
          <CircleAlert />
          <AlertDescription>
            <p>
              {ficaram} {Number(ficaram) === 1 ? "ordem" : "ordens"} do projeto {Number(ficaram) === 1 ? "ficou" : "ficaram"} no centro
              antigo:
            </p>
            {quais && (
              <ul className="mt-1 grid gap-0.5 text-xs">
                {quais.split(" | ").map((q) => (
                  <li key={q}>{q}</li>
                ))}
              </ul>
            )}
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">
            {projeto.titulo ?? "(sem título)"}
          </h1>
          <SeloSituacaoProjeto nivel={situacao.nivel} motivos={situacao.motivos} />
          {projeto.estrategico && <Badge variant="secondary">Estratégico</Badge>}
        </div>
        {(editor || (criaTarefa && !mostraTarefas)) && (
          <div className="flex flex-wrap items-start gap-2">
            {criaMarco && !mostraMarcos && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/ferramentas/projetos/${id}?incluir=marco#marcos`} scroll={false}>
                  <Flag />
                  Novo marco
                </Link>
              </Button>
            )}
            {criaTarefa && !mostraTarefas && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/ferramentas/projetos/${id}?incluir=tarefa#tarefas`} scroll={false}>
                  <Plus />
                  Nova tarefa
                </Link>
              </Button>
            )}
            {editor && (
            <>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/painel/ferramentas/projetos/${id}/editar`}>
                <Pencil />
                Editar
              </Link>
            </Button>
            {!projeto.finalizado && (
              <UsarModelo modo="projeto" alvoId={id} modelos={modelos.map((m) => ({ id: m.id, nome: m.nome }))} />
            )}
            <ProjetoAcoes projetoId={id} finalizado={projeto.finalizado === true} pendentes={pendentes} />
            </>
            )}
          </div>
        )}
      </div>

      {situacao.motivos.length > 0 && (
        <Alert variant={situacao.nivel === "atrasado" ? "destructive" : "warning"}>
          <CircleAlert />
          <AlertDescription>
            <ul className="grid gap-0.5">
              {situacao.motivos.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {/* Centro que não serve (03/12/2026): as ordens do projeto o herdam. O
          formulário só oferece centros usáveis, mas o centro pode ser
          desativado ou apagado depois — o aviso fica até a troca. */}
      {projeto.centroCustoProblema && (
        <Alert variant="destructive">
          <CircleAlert />
          <AlertDescription className="grid gap-2">
            <p>
              {projeto.centroCustoProblema === "nao_usavel"
                ? `O centro de custo deste projeto${projeto.centroCustoNome ? ` (${projeto.centroCustoNome})` : ""} não aceita lançamentos.`
                : "O centro de custo deste projeto foi excluído do plano de contas."}{" "}
              As compras, os custeios e os reembolsos a filiados do projeto vão para ele.{" "}
              {editor
                ? "Troque o centro em Editar: as ordens do projeto passam para o centro novo (com ordem já paga, a troca é do Financeiro)."
                : "Peça a quem edita projetos para trocar o centro."}
            </p>
            {editor && (
              <Button variant="outline" size="sm" asChild className="self-start">
                <Link href={`/painel/ferramentas/projetos/${id}/editar`}>
                  <Pencil />
                  Trocar o centro de custo
                </Link>
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Dados e orçamento em faixas na largura toda: lado a lado, o cartão de
          dados (uma linha) ficava com um vazio do tamanho do resumo do orçamento. */}
      <Card>
        <CardContent className="grid gap-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm xl:grid-cols-4">
            <Dado rotulo="Tipo">{projeto.tipo ?? "—"}</Dado>
            <Dado rotulo="Período">{periodo}</Dado>
            <Dado rotulo="Centro de custo">{projeto.centroCustoNome ?? "—"}</Dado>
            <Dado rotulo="Departamento">
              {projeto.departamentoNome ?? (projeto.departamentos.length > 0 ? projeto.departamentos.join(", ") : "—")}
            </Dado>
          </dl>
          {projeto.detalhamento && (
            <div className="border-t pt-4">
              <p className="text-muted-foreground mb-1 text-xs">Detalhamento</p>
              <p className="text-sm whitespace-pre-wrap">{projeto.detalhamento}</p>
            </div>
          )}
          <div className="grid gap-4 border-t pt-4 lg:grid-cols-[minmax(13rem,1fr)_3fr] lg:gap-8">
            <div className="grid content-start gap-2">
              <p className="text-muted-foreground text-xs">Orçamento</p>
              <p className="text-2xl font-semibold tabular-nums">
                {projeto.orcamento != null ? formatarMoeda(projeto.orcamento) : "—"}
              </p>
              {usoOrcamento != null && (
                <div className="grid gap-1">
                  <Progress
                    value={Math.min(usoOrcamento, 100)}
                    className={`h-2 ${usoOrcamento > 100 ? "[&>[data-slot=progress-indicator]]:bg-destructive" : ""}`}
                    aria-label="Parte do orçamento já gasta"
                  />
                  <p className="text-muted-foreground text-xs">
                    {usoOrcamento.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}% do orçamento gasto
                  </p>
                </div>
              )}
            </div>
            <div className="grid content-start gap-3">
              <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-3 xl:grid-cols-5">
                <Dado rotulo="Pago">
                  <span className="font-medium tabular-nums">{formatarMoeda(projeto.gasto.pago)}</span>
                </Dado>
                <Dado rotulo="A pagar">
                  <span className="font-medium tabular-nums">{formatarMoeda(projeto.gasto.aPagar)}</span>
                </Dado>
                <Dado rotulo="Comprometido">
                  <span className="font-medium tabular-nums">{formatarMoeda(projeto.gasto.comprometido)}</span>
                </Dado>
                <Dado rotulo="Gasto">
                  <span className="font-medium tabular-nums">{formatarMoeda(projeto.gasto.total)}</span>
                </Dado>
                <Dado rotulo="Saldo">
                  <span className={`font-medium tabular-nums ${saldo != null && saldo < 0 ? "text-destructive" : ""}`}>
                    {saldo != null ? formatarMoeda(saldo) : "—"}
                  </span>
                </Dado>
              </dl>
              <p className="text-muted-foreground text-xs">
                O gasto soma as ordens de pagamento do projeto (as das compras, dos custeios e dos reembolsos
                também), sem as canceladas. Comprometido é a compra ou o custeio ainda sem ordem.
                {projeto.reembolsos.length > 0 &&
                  ` Inclui ${projeto.reembolsos.length.toLocaleString("pt-BR")} reembolso${projeto.reembolsos.length === 1 ? "" : "s"} a filiados (${formatarMoeda(projeto.gasto.reembolsos.total)}).`}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {mostraMarcos && (
        <Card id="marcos">
          <CardContent>
            <MarcosProjeto
              projetoId={id}
              marcos={marcos}
              hoje={hoje}
              editor={criaMarco}
              abertoInicial={marcos.length === 0}
            />
          </CardContent>
        </Card>
      )}

      {(marcos.length > 0 || tarefas.tarefas.some((t) => t.inicio || t.prazo)) && (
        <Card>
          <CardContent className="grid gap-3">
            <div>
              <p className="text-sm font-medium">Linha do tempo</p>
              <p className="text-muted-foreground text-xs">
                As tarefas do projeto do início ao prazo, com as dependências entre elas, e os marcos no alto.
              </p>
            </div>
            <Gantt
              hoje={hoje}
              marcos={marcos.map((m) => ({ id: m.id, titulo: m.titulo, data: m.dataPrevista, concluido: Boolean(m.concluidoEm) }))}
              tarefas={tarefas.tarefas.map((t) => ({
                id: t.id,
                titulo: t.titulo,
                inicio: t.inicio,
                prazo: t.prazo,
                concluido: t.concluido,
                atrasada: t.situacao === "atrasada",
                dependeDe: t.dependeDe,
                responsavel: t.demandadoNome,
              }))}
            />
          </CardContent>
        </Card>
      )}

      {mostraTarefas && (
      <Card id="tarefas">
        <CardContent className="grid gap-4">
          {(() => {
            const titulo = (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <p className="text-sm font-medium">
                  Tarefas{" "}
                  <span className="text-muted-foreground font-normal">
                    ({concluidas}/{tarefas.tarefas.length})
                  </span>
                </p>
                {demanda && veDemandas && (
                  <Link href={`/painel/ferramentas/demandas/${demanda.id}`} className="text-primary text-xs hover:underline">
                    Ver a demanda do projeto
                  </Link>
                )}
              </div>
            )
            return editaTarefas && !projeto.finalizado ? (
              <IncluirTarefas
                pessoas={pessoas}
                pai={{ campo: "projeto_id", id }}
                avulsas={avulsas}
                cabecalho={titulo}
                abertoInicial={tarefas.tarefas.length === 0}
                dica={
                  demanda
                    ? undefined
                    : "Na primeira tarefa, o projeto cria a demanda dele, e as tarefas seguem a rotina das demandas: o responsável é avisado e elas aparecem em Tarefas."
                }
              />
            ) : (
              titulo
            )
          })()}
          <TarefasLista
            tarefas={tarefas.tarefas}
            pai={{ campo: "projeto_id", id }}
            vazio="Nenhuma tarefa neste projeto ainda."
            desvincular={editaTarefas}
            pessoas={editaTarefas ? pessoas : undefined}
          />
        </CardContent>
      </Card>
      )}

      <EventosDoProjeto eventos={projeto.eventos} />
      <DespesasDoProjeto
        projetoId={id}
        solicitacoes={projeto.solicitacoes}
        custeios={projeto.custeios}
        viagens={projeto.viagens}
        ordens={projeto.ordens}
        reembolsos={projeto.reembolsos}
        diarias={projeto.diarias}
        veReembolsos={veReembolsos}
        veDiariasPessoal={podeAcessar(sessao.permissoes, "pessoal_gestao", ["pessoal_diarias"])}
        veDiariasDiretoria={podeAcessar(sessao.permissoes, "diretoria_diarias", ["configuracoes"])}
        custeiosQueAbre={
          podeAcessar(sessao.permissoes, "custeio_institucional", [
            "custeio_institucional_edicao",
            "custeio_institucional_autorizacao",
            "custeio_institucional_todos",
          ])
            ? projeto.custeios
                .filter((c) => custeioVisivelPara(sessao.permissoes, String(sessao.usuario.id), c.criadoPorId))
                .map((c) => c.id)
            : []
        }
        transfere={transfere}
        destinos={destinos}
      />
      {transferencias.length > 0 && (
        <Card>
          <CardContent>
            <p className="mb-3 text-sm font-medium">Transferências de despesa</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Quando</TableHead>
                  <TableHead>Despesa</TableHead>
                  <TableHead>Projeto</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transferencias.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {formatarData(t.quando)}
                      {t.quem && <span className="text-muted-foreground block text-xs">{t.quem}</span>}
                    </TableCell>
                    <TableCell className="max-w-72">
                      <span className="line-clamp-2">{t.descricao ?? (t.tipo === "compra" ? "Compra" : t.tipo === "custeio" ? "Custeio" : t.tipo === "viagem" ? "Viagem" : "Ordem")}</span>
                    </TableCell>
                    <TableCell className="max-w-56">
                      <span className="text-muted-foreground block text-xs">{t.sentido === "saiu" ? "Foi para" : "Veio de"}</span>
                      <Link href={`/painel/ferramentas/projetos/${t.outroProjetoId}`} className="text-primary line-clamp-1 hover:underline">
                        {t.outroProjeto}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-72">
                      <span className="line-clamp-3 text-sm">{t.motivo}</span>
                    </TableCell>
                    <TableCell className={`text-right tabular-nums whitespace-nowrap ${t.sentido === "saiu" ? "text-muted-foreground" : ""}`}>
                      {t.sentido === "saiu" ? "−" : "+"}
                      {formatarMoeda(t.valor)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  )
}
