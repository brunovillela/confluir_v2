import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import {
  ArrowLeft,
  Award,
  BellRing,
  DoorOpen,
  ExternalLink,
  ListChecks,
  LockKeyhole,
  Pencil,
  TriangleAlert,
  UserPlus,
} from "lucide-react"

import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import {
  indicadoresDoEvento,
  inscricoesAbertas,
  eventoAindaVaiComecar,
  lembradosNaVespera,
  listarFechamentosInscricoes,
  listarInscricoes,
  obterEvento,
  podeFecharInscricoes,
  podeReabrirInscricoes,
  SITUACOES_EVENTO,
  SITUACOES_INSCRICAO,
} from "@/lib/db/eventos"
import { nomesDosUsuarios } from "@/lib/db/comum"
import { contarFiliados } from "@/lib/db/eventos-filiados"
import { recepcoesDoEvento } from "@/lib/acesso-pessoas"
import { configDoPortal } from "@/lib/db/portal-partes"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { fraseDaParada, paradaNoPortal } from "@/lib/portal-partes-constantes"
import { projetoDoEvento } from "@/lib/db/projetos"

import { BaixarRelacao } from "./baixar-relacao"
import { CatracasDoEvento } from "./catracas"
import { FecharInscricoesForm, ReabrirInscricoesForm } from "./fechar-inscricoes"
import { HistoricoFechamentos } from "./historico-fechamentos"
import {
  AvaliarInscricao,
  ConciliarFiliadosForm,
  EnviarRsvpForm,
  SituacaoEventoForm,
} from "../evento-forms"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Evento — Confluir" }

const ROTULO_EVENTO = new Map(SITUACOES_EVENTO.map((s) => [s.valor, s.rotulo]))
const ROTULO_INSC = new Map(SITUACOES_INSCRICAO.map((s) => [s.valor, s.rotulo]))

export default async function EventoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ salvo?: string }>
}) {
  const sessao = await requirePermissao("eventos", ["eventos_gestao"])
  const gestor = podeAcessar(sessao.permissoes, "eventos_gestao")
  const { id } = await params
  const { salvo } = await searchParams

  const evento = await obterEvento(id)
  if (!evento) notFound()

  const [indicadores, inscricoes, filiacao, nomes, projeto, fechamentos, lembrados, catracas] = await Promise.all([
    indicadoresDoEvento(evento),
    listarInscricoes({ eventoId: id, situacao: "todas" }),
    contarFiliados(id),
    nomesDosUsuarios(evento.inscricoes_encerradas_por ? [evento.inscricoes_encerradas_por] : []),
    projetoDoEvento(id),
    listarFechamentosInscricoes(id),
    lembradosNaVespera(evento),
    recepcoesDoEvento(id),
  ])
  // Véspera (29/11/2026): o dia anterior ao início, no calendário de São Paulo.
  const vespera = evento.inicio
    ? new Date(new Date(evento.inicio).getTime() - 86_400_000).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })
    : null
  const eventoFuturo = eventoAindaVaiComecar(evento)
  const { capacidade } = indicadores
  const abertura = inscricoesAbertas(evento, capacidade)
  const encerradasPor = evento.inscricoes_encerradas_por
    ? (nomes.get(evento.inscricoes_encerradas_por) ?? null)
    : null
  // Reabrir só devolve o link público: pelo portal, a inscrição passa por
  // bloqueioDaParte("eventos"). Com Eventos ou o portal parados na Área do
  // associado, a confirmação diz isso. Só lê quando o botão aparece; na
  // dúvida (leitura falhou), a frase de sempre.
  const mostraReabrir =
    gestor && !!evento.inscricoes_encerradas_em && evento.situacao === "publicado" && podeReabrirInscricoes(evento)
  const paradaInscricaoPortal = mostraReabrir
    ? await configDoPortal()
        .then((cfg) => {
          const parada = paradaNoPortal({ portal: cfg.partes.portal.estado, parte: cfg.partes.eventos.estado })
          return parada ? fraseDaParada("eventos", parada) : null
        })
        .catch(() => null)
    : null

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/eventos">
            <ArrowLeft />
            Eventos
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">
                {evento.titulo ?? "(sem título)"}
              </h1>
              <Badge
                variant={
                  evento.situacao === "publicado"
                    ? "success"
                    : evento.situacao === "cancelado"
                      ? "destructive"
                      : evento.situacao === "adiado"
                        ? "warning"
                        : "secondary"
                }
              >
                {ROTULO_EVENTO.get(evento.situacao) ?? evento.situacao}
              </Badge>
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              {formatarDataHora(evento.inicio)}
              {evento.termino ? ` até ${formatarDataHora(evento.termino)}` : ""}
              {evento.local ? ` · ${evento.local}` : ""}
            </p>
            {projeto && (
              <p className="text-muted-foreground mt-0.5 text-xs">
                Projeto:{" "}
                <Link href={`/painel/ferramentas/projetos/${projeto.id}`} className="text-primary hover:underline">
                  {projeto.titulo}
                </Link>
              </p>
            )}
          </div>
          {gestor && (
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link href={`/painel/eventos/${id}/editar`}>
                  <Pencil />
                  Editar
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={`/painel/eventos/${id}/convidados`}>
                  <UserPlus />
                  Convidados
                </Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link href={`/painel/eventos/${id}/campos`}>
                  <ListChecks />
                  Campos
                </Link>
              </Button>
              {evento.situacao === "publicado" && (
                <Button asChild variant="outline" size="sm">
                  <Link href={`/recepcao?evento=${id}`}>
                    <DoorOpen />
                    Abrir recepção
                  </Link>
                </Button>
              )}
              {evento.situacao === "publicado" && (
                <Button asChild variant="outline" size="sm">
                  <a
                    href={`/evento/${evento.slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <ExternalLink />
                    Ver página pública
                  </a>
                </Button>
              )}
              {podeFecharInscricoes(evento) && (
                <FecharInscricoesForm eventoId={evento.id} />
              )}
            </div>
          )}
        </div>
      </div>

      {salvo && (
        <Alert variant="success">
          <AlertDescription>Evento salvo.</AlertDescription>
        </Alert>
      )}

      {capacidade.excedeLotacao && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertDescription>
            <strong>
              Os confirmados ({capacidade.confirmadas}) já passaram da lotação do
              local ({capacidade.lotacao}).
            </strong>{" "}
            A lotação máxima é limitada pelas normas de prevenção e combate a
            incêndio e pânico e não pode ser ultrapassada no dia — parte das
            pessoas pode ficar sem acomodação.
          </AlertDescription>
        </Alert>
      )}

      {evento.inscricoes_encerradas_em && evento.situacao === "publicado" && (
        <Alert variant="warning">
          <LockKeyhole />
          <AlertDescription>
            <span>
              <strong>Inscrições fechadas pela equipe</strong>
              {encerradasPor ? ` por ${encerradasPor}` : ""} em{" "}
              {formatarDataHora(evento.inscricoes_encerradas_em)}. O link
              público e o portal não aceitam novas inscrições.
              {evento.inscricoes_encerradas_mensagem && (
                <> Recado mostrado: &ldquo;{evento.inscricoes_encerradas_mensagem}&rdquo;</>
              )}
              {!podeReabrirInscricoes(evento) &&
                " O prazo de inscrição configurado já terminou; para reabrir, mude o prazo em Editar."}
            </span>
            {gestor && podeReabrirInscricoes(evento) && (
              <div className="mt-3">
                <ReabrirInscricoesForm eventoId={evento.id} paradaPortal={paradaInscricaoPortal} />
              </div>
            )}
            {fechamentos.length > 1 && (
              <div className="mt-3">
                <HistoricoFechamentos itens={fechamentos} />
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {!evento.inscricoes_encerradas_em && fechamentos.length > 0 && (
        <HistoricoFechamentos itens={fechamentos} />
      )}

      {!abertura.aberta &&
        evento.situacao === "publicado" &&
        !evento.inscricoes_encerradas_em && (
        <Alert variant="warning">
          <AlertDescription>
            Inscrições fechadas: {abertura.motivo}
          </AlertDescription>
        </Alert>
      )}

      {evento.motivo_situacao &&
        (evento.situacao === "cancelado" || evento.situacao === "adiado") && (
          <Alert variant="warning">
            <AlertDescription>
              <strong>
                {evento.situacao === "cancelado" ? "Cancelado" : "Adiado"}
                {evento.situacao === "adiado" && !evento.adiado_para
                  ? " (sem nova data)"
                  : evento.adiado_para
                    ? ` para ${formatarData(evento.adiado_para)}`
                    : ""}
                :
              </strong>{" "}
              {evento.motivo_situacao}
            </AlertDescription>
          </Alert>
        )}

      <div className={GRADE_INDICADORES}>
        <TileIndicador
          rotulo="Confirmados"
          valor={capacidade.confirmadas}
          nota={
            capacidade.vagas !== null
              ? `de ${capacidade.vagas} vagas${capacidade.overbookingPercentual > 0 ? ` (lotação ${capacidade.lotacao} +${capacidade.overbookingPercentual}%)` : ""}${capacidade.cotaRestante > 0 ? `, ${capacidade.vagasPublicas} no link público` : ""}`
              : "sem lotação definida"
          }
        />
        <TileIndicador
          rotulo="Aguardando"
          valor={capacidade.pendentes}
          nota={
            capacidade.listaEspera > 0
              ? `${capacidade.listaEspera} em lista de espera`
              : undefined
          }
        />
        <TileIndicador
          rotulo="Convidados"
          valor={indicadores.convidados}
          nota={
            capacidade.cotaConvidados > 0
              ? `cota de ${capacidade.cotaConvidados}, ${capacidade.cotaRestante} livre(s)`
              : "sem cota reservada"
          }
        />
        <TileIndicador
          rotulo="Filiados"
          valor={filiacao.filiados}
          nota={
            filiacao.filiados + filiacao.naoFiliados > 0
              ? `de ${filiacao.filiados + filiacao.naoFiliados} inscritos; ${filiacao.naoFiliados} não filiado(s)`
              : "nenhum inscrito ainda"
          }
        />
        <TileIndicador
          rotulo="Comparecimento"
          valor={
            indicadores.comparecimentoPercentual !== null
              ? `${indicadores.comparecimentoPercentual}%`
              : "—"
          }
          nota="maior presença de um dia sobre os confirmados"
        />
      </div>

      {evento.exige_rsvp && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">RSVP</CardTitle>
            <CardDescription>
              Intenção de comparecer, declarada antes do evento.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-6 text-sm">
            <span>
              <strong className="tabular-nums">{indicadores.rsvpSim}</strong> vêm
            </span>
            <span>
              <strong className="tabular-nums">{indicadores.rsvpNao}</strong> não
              vêm
            </span>
            <span className="text-muted-foreground">
              <strong className="tabular-nums">
                {indicadores.rsvpSemResposta}
              </strong>{" "}
              sem resposta
            </span>
          </CardContent>
          {gestor && (
            <CardContent className="border-t pt-6">
              <EnviarRsvpForm
                eventoId={evento.id}
                abreEm={evento.rsvp_abre_em}
                enviadoEm={evento.rsvp_enviado_lote_em}
                jaEnviados={indicadores.rsvpEnviados}
                semResposta={indicadores.rsvpSemResposta}
              />
            </CardContent>
          )}
        </Card>
      )}

      {evento.situacao === "publicado" && (lembrados > 0 || eventoFuturo) && (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <BellRing className="mt-0.5 size-4 shrink-0" />
          <span>
            {lembrados > 0
              ? `Lembrete da véspera enviado a ${lembrados} confirmado(s), com data, local e o código de entrada.`
              : evento.lembrete_vespera
                ? `Lembrete da véspera: sai por e-mail aos confirmados na manhã de ${vespera}, com data, local e o código de entrada.`
                : "Lembrete da véspera desligado para este evento."}
            {gestor && !evento.lembrete_vespera && lembrados === 0 && " Para ligar, use Editar."}
          </span>
        </p>
      )}

      {catracas.recepcoes.length > 0 && (
        <CatracasDoEvento eventoId={evento.id} gestor={gestor} publicado={evento.situacao === "publicado"} recepcoes={catracas.recepcoes} />
      )}

      {indicadores.presencasPorDia.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Presença por dia</CardTitle>
            <CardDescription>
              O evento tem {indicadores.presencasPorDia.length} dia(s) e a
              presença é registrada em cada um.
            </CardDescription>
            {gestor && (
              <CardAction className="flex flex-wrap gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/painel/eventos/${evento.id}/presencas`}>
                    <ListChecks />
                    Lançar presenças
                  </Link>
                </Button>
                {evento.certificado && (
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/painel/eventos/${evento.id}/certificados`}>
                      <Award />
                      Certificados
                    </Link>
                  </Button>
                )}
              </CardAction>
            )}
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Dia</TableHead>
                    <TableHead className="text-right">Presentes</TableHead>
                    <TableHead className="text-right">
                      Sobre os confirmados
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {indicadores.presencasPorDia.map((p) => (
                    <TableRow key={p.dia.id}>
                      <TableCell>
                        {formatarData(p.dia.data)}
                        {p.dia.rotulo ? ` — ${p.dia.rotulo}` : ""}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {p.presentes}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-right tabular-nums">
                        {capacidade.confirmadas > 0
                          ? `${Math.round((p.presentes / capacidade.confirmadas) * 100)}%`
                          : "—"}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Inscrições</CardTitle>
          <CardDescription>
            {inscricoes.length === 0
              ? "Nenhuma inscrição ainda."
              : `${inscricoes.length} no total.`}
          </CardDescription>
          {gestor && capacidade.confirmadas + capacidade.listaEspera > 0 && (
            <CardAction>
              <BaixarRelacao
                eventoId={id}
                confirmados={capacidade.confirmadas}
                listaEspera={capacidade.listaEspera}
                convidados={capacidade.convidadosConfirmados}
                temPresenca={indicadores.presencasPorDia.some((p) => p.presentes > 0)}
                dias={indicadores.presencasPorDia.map((p) => ({
                  id: p.dia.id,
                  rotulo: `${formatarData(p.dia.data)}${p.dia.rotulo ? ` — ${p.dia.rotulo}` : ""}`,
                }))}
              />
            </CardAction>
          )}
        </CardHeader>
        <CardContent>
          {inscricoes.length > 0 && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Origem</TableHead>
                    <TableHead className="text-right">Presenças</TableHead>
                    <TableHead>Inscrita em</TableHead>
                    {gestor && <TableHead>Avaliar</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {inscricoes.map((i) => (
                    <TableRow key={i.id}>
                      <TableCell>
                        {i.anonimizada_em ? (
                          <span className="font-medium">(participante anonimizado)</span>
                        ) : (
                          <NomeFiliado id={i.filiacao_id} nome={i.nome} className="font-medium" abre={podeAbrirCadastro(sessao.permissoes)} />
                        )}
                        {i.reservada_por && (
                          <Badge variant="secondary" className="ml-2">
                            convidado
                          </Badge>
                        )}
                        {i.filiacao_id && (
                          <Badge variant="outline" className="ml-2">
                            filiado
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            i.situacao === "confirmada"
                              ? "success"
                              : i.situacao === "recusada" ||
                                  i.situacao === "cancelada"
                                ? "destructive"
                                : "secondary"
                          }
                        >
                          {ROTULO_INSC.get(i.situacao) ?? i.situacao}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">
                        {i.origem}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {i.presencas || "—"}
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatarData(i.created_at)}
                      </TableCell>
                      {gestor && (
                        <TableCell>
                          {i.anonimizada_em ? (
                            <span className="text-muted-foreground text-xs">
                              —
                            </span>
                          ) : (
                            <AvaliarInscricao
                              inscricaoId={i.id}
                              situacao={
                                ROTULO_INSC.get(i.situacao) ?? i.situacao
                              }
                              podeCancelar={i.situacao !== "recusada" && i.situacao !== "cancelada"}
                            />
                          )}
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {gestor && inscricoes.length > 0 && (
            <div className="mt-4 border-t pt-4">
              <ConciliarFiliadosForm eventoId={evento.id} />
              <p className="text-muted-foreground mt-2 text-xs">
                Liga por CPF quem se inscreveu a quem é filiado. Vale rodar
                depois que alguém se filia tendo se inscrito antes — é o
                vínculo que leva a inscrição, o RSVP e a presença ao prontuário
                da pessoa.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {gestor && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Situação do evento</CardTitle>
            <CardDescription>
              Publicar coloca o link público no ar. Adiar e cancelar avisam quem
              se inscreveu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <SituacaoEventoForm eventoId={evento.id} situacao={evento.situacao} />
          </CardContent>
        </Card>
      )}
    </>
  )
}
