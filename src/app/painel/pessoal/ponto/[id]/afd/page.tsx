import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { funcionariosDaArea } from "@/lib/db/pessoal-area"
import { situacaoAfdDaRemessa } from "@/lib/db/ponto-afd"
import { rotuloAplicacao, ultimaAplicacao } from "@/lib/db/ponto-desfazer"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { repCurto } from "@/lib/ponto-afd"

import { DesfazerAplicacao } from "../desfazer-aplicacao"
import { AplicarAfdForm, CriarEspelhoSemBatidasForm, ExcluirArquivoAfdForm, ImportarAfdForm, LigarIdentificadorForm } from "./forms"

export const metadata: Metadata = { title: "AFD do relógio — Confluir" }
export const maxDuration = 300

const dataBR = (d: string | null) => (d ? d.split("-").reverse().join("/") : "—")

/**
 * AFD DO RELÓGIO NA REMESSA DE PONTO (onda do AFD — 29/11/2026): importar o
 * arquivo de cada relógio, ligar os PIS que o sistema não conhece e aplicar
 * as batidas nas marcações do mês, sem IA.
 */
/** O arquivo só cobre o mês da remessa (o de vários meses não sai daqui). */
const cabeNoMes = (a: { periodoInicio: string | null; periodoFim: string | null }, comp: string | null) =>
  Boolean(comp && a.periodoInicio && a.periodoFim && a.periodoInicio.slice(0, 7) === comp && a.periodoFim.slice(0, 7) === comp)

export default async function AfdRemessaPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("pessoal_gestao")
  const { id } = await params
  const [s, funcs, aplicacao] = await Promise.all([situacaoAfdDaRemessa(id), funcionariosDaArea(), ultimaAplicacao(id, "afd")])
  if (!s.remessa) notFound()
  const remessa = s.remessa
  const funcionarios = funcs.filter((f) => f.ativo).map((f) => ({ id: f.usuarioId, nome: f.nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
  const semId = s.arquivos.flatMap((a) => a.semIdentificador.map((b) => ({ ...b, rep: a.rep })))
  const novos = s.pessoas.filter((p) => p.registro === "novo" && !p.isento).length

  return (
    <>
      <RotuloTrilha valores={{ [id]: remessa.nome, afd: "AFD do relógio" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/pessoal/ponto/${id}`}>
            <ArrowLeft />
            {remessa.nome}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">AFD do relógio de ponto</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          O Arquivo Fonte de Dados que o relógio gera (Portaria 1510 ou 671): as batidas como foram registradas, sem IA. O arquivo
          original fica guardado e cada batida também — é a marcação original sobre a qual o funcionário justifica.
        </p>
      </div>

      {!s.disponivel && (
        <Alert variant="warning">
          <AlertDescription>A importação do AFD ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {remessa.finalizada && (
        <Alert variant="warning">
          <AlertDescription>A remessa está finalizada: reabra para importar ou aplicar.</AlertDescription>
        </Alert>
      )}
      {s.semBatidas.some((p) => !p.temRegistro) && (
        <Alert variant="warning">
          <AlertDescription>
            {s.semBatidas.filter((p) => !p.temRegistro).length} funcionário(s) ativo(s) sem nenhuma batida no mês e sem espelho: veja o item 4.
          </AlertDescription>
        </Alert>
      )}
      {s.desconhecidos.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {s.desconhecidos.length} PIS sem funcionário: ligue cada um a quem é (uma vez só) para as batidas dele entrarem.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Importar</CardTitle>
          <CardDescription>
            No Secullum: Manutenções → Exportação de Dados → Batidas no layout AFD, ou o AFD tirado pela porta fiscal do relógio
            (com pendrive). O período deve cobrir o mês da remessa; se cobrir vários meses, o mesmo arquivo já aparece nas remessas
            dos outros meses, sem importar de novo.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {!remessa.finalizada && s.disponivel && <ImportarAfdForm remessaId={id} />}
          {s.arquivos.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Relógio</TableHead>
                    <TableHead>Período</TableHead>
                    <TableHead className="text-right">Batidas</TableHead>
                    <TableHead>Importado</TableHead>
                    <TableHead>Aplicado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.arquivos.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell>
                        <span className="font-medium">{repCurto(a.rep)}</span>
                        <div className="text-muted-foreground text-xs">
                          {a.nome} · layout {a.layout}
                        </div>
                      </TableCell>
                      <TableCell className="text-sm">
                        {dataBR(a.periodoInicio)} a {dataBR(a.periodoFim)}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {a.totalBatidas}
                        {a.semIdentificador.length > 0 && <div className="text-warning-fg text-xs">+{a.semIdentificador.length} sem PIS</div>}
                      </TableCell>
                      <TableCell className="text-sm">
                        {formatarData(a.importadoEm)}
                        {a.importadoNaRemessa && <div className="text-muted-foreground text-xs">na remessa {a.importadoNaRemessa}</div>}
                      </TableCell>
                      <TableCell className="text-sm">
                        {a.aplicadoEm ? formatarDataHora(a.aplicadoEm) : "—"}
                        {!a.aplicadoEm && !a.importadoNaRemessa && !remessa.finalizada && cabeNoMes(a, remessa.competencia) && (
                          <div>
                            <ExcluirArquivoAfdForm remessaId={id} arquivoId={a.id} nome={a.nome ?? repCurto(a.rep)} />
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {s.foraDoMes > 0 && <p className="text-muted-foreground text-xs">{s.foraDoMes} batida(s) dos arquivos estão fora do mês da remessa e não entram nela.</p>}
        </CardContent>
      </Card>

      {(s.desconhecidos.length > 0 || semId.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">2. Quem é cada PIS</CardTitle>
            <CardDescription>
              O relógio identifica a pessoa pelo PIS (ou pelo CPF, nos novos). Ligue cada PIS desconhecido ao funcionário — o Secullum mostra o
              PIS no cadastro de cada um. A ligação vale para as próximas importações.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {s.desconhecidos.map((d) => (
              <div key={d.identificador} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                <div className="text-sm">
                  <span className="font-mono">{d.tipo === "cpf" ? "CPF" : "PIS"} {d.identificador}</span>
                  <div className="text-muted-foreground text-xs">
                    {d.batidas} batida(s) de {dataBR(d.primeiro)} a {dataBR(d.ultimo)} · {d.reps.map(repCurto).join(", ")}
                  </div>
                </div>
                {!remessa.finalizada && <LigarIdentificadorForm remessaId={id} identificador={d.identificador} tipo={d.tipo} funcionarios={funcionarios} />}
              </div>
            ))}
            {semId.length > 0 && (
              <div className="text-sm">
                <span className="font-medium">{semId.length} batida(s) sem PIS</span>
                <span className="text-muted-foreground">
                  {" "}
                  — provavelmente incluídas à mão no programa do relógio e exportadas sem a pessoa. Não dá para saber de quem são: se faltarem
                  para alguém, o funcionário justifica o dia.
                </span>
                <div className="text-muted-foreground mt-1 text-xs">
                  {semId.map((b) => `${dataBR(b.data)} ${b.hora} (${repCurto(b.rep)})`).join(" · ")}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {s.pessoas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">3. Conferir e aplicar</CardTitle>
            <CardDescription>
              Cada pessoa ganha os dias do mês: as batidas (as repetidas entre relógios contam uma vez), e nos dias sem batida as férias e
              ausências cadastradas e os feriados (nacionais e os{" "}
              <Link href="/painel/pessoal/ponto/feriados" className="underline">
                estaduais e municipais
              </Link>{" "}
              da sede de cada um). Dia de trabalho sem nada vira falta para justificar. Os dias ajustados à mão continuam como estão; registro novo nasce sem liberar.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Funcionário</TableHead>
                    <TableHead>Relógio</TableHead>
                    <TableHead className="text-right">Dias com batida</TableHead>
                    <TableHead className="text-right">Batidas</TableHead>
                    <TableHead className="text-right">Dias ímpares</TableHead>
                    <TableHead>Registro</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {s.pessoas.map((p) => (
                    <TableRow key={p.funcionarioId}>
                      <TableCell className="font-medium">{p.nome}</TableCell>
                      <TableCell className="text-sm">{p.reps.map(repCurto).join(", ")}</TableCell>
                      <TableCell className="text-right text-sm">{p.diasComBatida}</TableCell>
                      <TableCell className="text-right text-sm">{p.batidas}</TableCell>
                      <TableCell className="text-right text-sm">{p.diasImpares ? <span className="text-warning-fg">{p.diasImpares}</span> : "—"}</TableCell>
                      <TableCell className="text-sm">
                        {p.isento ? (
                          <Badge variant="secondary" title="Isento de registro de ponto no mês: não entra ao aplicar">
                            isento
                          </Badge>
                        ) : p.registro === "novo" ? (
                          <Badge variant="outline">novo</Badge>
                        ) : (
                          "atualiza"
                        )}
                        {p.diasAjustados > 0 && <div className="text-muted-foreground text-xs">{p.diasAjustados} dia(s) ajustado(s) mantido(s)</div>}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {!remessa.finalizada && <AplicarAfdForm remessaId={id} pessoas={s.pessoas.filter((p) => !p.isento).length} novos={novos} />}
            {!remessa.finalizada && aplicacao && (
              <DesfazerAplicacao remessaId={id} lote={aplicacao.lote} rotulo={rotuloAplicacao(aplicacao)} oque="do AFD" />
            )}
          </CardContent>
        </Card>
      )}

      {s.semBatidas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">4. Ativos sem nenhuma batida no mês</CardTitle>
            <CardDescription>
              Ninguém destes aparece nos arquivos: nem no relógio nem no aplicativo. Marcação incluída no Secullum a pedido (&quot;Solicitado pelo
              funcionário&quot;) não vai para o AFD. Se a pessoa deveria bater ponto, crie o espelho: os dias de trabalho ficam em branco e ela
              justifica cada um informando os horários, com aprovação. Quem está de férias ou afastado o mês todo, com a ausência cadastrada, não
              precisa; quem é dispensado do controle ganha uma{" "}
              <Link href="/painel/pessoal/ponto?aba=isencoes" className="underline">
                isenção
              </Link>
              .
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {s.semBatidas.map((p) => (
              <div key={p.funcionarioId} className="flex flex-wrap items-center justify-between gap-3 border-b pb-3 last:border-0 last:pb-0">
                <div className="text-sm">
                  <span className="font-medium">{p.nome}</span>
                  {p.isencaoParcial && <div className="text-muted-foreground text-xs">isento em parte do mês</div>}
                </div>
                {p.temRegistro ? (
                  <span className="text-muted-foreground text-xs">já tem registro nesta remessa</span>
                ) : (
                  !remessa.finalizada && <CriarEspelhoSemBatidasForm remessaId={id} funcionarioId={p.funcionarioId} nome={p.nome} />
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
