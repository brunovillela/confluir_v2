import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight, Download } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { horarioDoDiaJornada } from "@/lib/pessoal-sst-constantes"
import { competenciaValida, usoForaDoExpediente, usoForaDoFuncionario } from "@/lib/db/uso-fora-expediente"
import { CATEGORIAS_FORA, LIMITE_AVISO_MES_MIN, TOLERANCIA_DIARIA_MIN, textoMinutos } from "@/lib/uso-fora-expediente"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import {
  LegendaLinhaDoDia,
  LinhaDoDia,
  dataBr,
  deslocarMes,
  mesAtualSP,
  rotuloMes,
  textoOndeCaiu,
} from "@/components/pessoal/uso-linha-do-dia"

import { DesfazerVistoForm, MarcarVistoForm } from "./visto"

export const metadata: Metadata = { title: "Uso fora do expediente — Confluir" }


async function Detalhe({ usuarioId, mes, hrefMes }: { usuarioId: string; mes: string; hrefMes: string }) {
  const d = await usoForaDoFuncionario(usuarioId, mes)
  const comFora = d.dias.filter((x) => x.foraTotal > 0)
  return (
    <Card id="detalhe">
      <CardHeader>
        <CardTitle>{d.nome}</CardTitle>
        <CardDescription>
          {d.jornada ? (
            <>
              Jornada {d.jornada.nome}:{" "}
              {d.jornada.dias
                .slice()
                .sort((a, b) => a.dia_semana - b.dia_semana)
                .map((j) => `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][j.dia_semana]} ${horarioDoDiaJornada(j)}`)
                .join(" · ")}
            </>
          ) : (
            "Sem jornada vinculada."
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <span>
            Uso no mês: <strong>{textoMinutos(d.resumo.total)}</strong>
          </span>
          <span>
            Fora do expediente: <strong>{textoMinutos(d.resumo.foraTotal)}</strong>
          </span>
          <span>
            A considerar: <strong>{textoMinutos(d.resumo.considerado)}</strong> em {d.resumo.diasAcimaTolerancia} dia(s)
          </span>
        </div>
        {d.dias.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum uso do painel registrado em {rotuloMes(mes)}.</p>
        ) : (
          <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dia</TableHead>
                  <TableHead>Uso ao longo do dia (0h–24h)</TableHead>
                  <TableHead className="text-right">Uso</TableHead>
                  <TableHead className="text-right">Fora</TableHead>
                  <TableHead>Onde caiu o tempo fora</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {d.dias.map((dia) => {
                  return (
                    <TableRow key={dia.data} className={`[&>td]:align-top ${dia.foraTotal === 0 ? "text-muted-foreground" : ""}`}>
                      <TableCell>
                        {dataBr(dia.data)} <span className="text-muted-foreground text-xs">{dia.nomeDia.slice(0, 3).toLowerCase()}</span>
                        {dia.situacao && <div className="text-xs">{dia.situacao}</div>}
                      </TableCell>
                      <TableCell className="pt-3">
                        <LinhaDoDia dia={dia} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{textoMinutos(dia.total)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {textoMinutos(dia.foraTotal)}
                        {dia.foraTotal > 0 && dia.considerado === 0 && (
                          <div className="text-muted-foreground text-xs font-normal">na tolerância</div>
                        )}
                      </TableCell>
                      <TableCell className="min-w-56 text-xs whitespace-normal">
                        {textoOndeCaiu(dia)}
                        {d.motivos.get(dia.data) && (
                          <div className="mt-1">
                            Motivo informado: <strong>{d.motivos.get(dia.data)}</strong>
                          </div>
                        )}
                        {dia.foraTotal > 0 && !d.motivos.get(dia.data) && (
                          <div className="text-muted-foreground mt-1">Sem motivo informado</div>
                        )}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
          </Table>
        )}
        <LegendaLinhaDoDia />
        {comFora.length > 0 && (
          <p className="text-muted-foreground text-xs">
            {comFora.length} dia(s) com uso fora do expediente.{" "}
            <Link href={hrefMes} className="text-primary hover:underline">
              Fechar
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/** Tempo de uso do painel fora da jornada de cada funcionário, por mês. */
export default async function UsoForaDoExpedientePage({
  searchParams,
}: {
  searchParams: Promise<{ mes?: string; funcionario?: string }>
}) {
  const sessao = await requirePermissao("pessoal_gestao")
  const uid = String(sessao.usuario.id)
  const sp = await searchParams
  const atual = mesAtualSP()
  const mes = competenciaValida(sp.mes) ?? atual
  const dados = await usoForaDoExpediente(mes)
  const href = (m: string, f?: string) => `/painel/pessoal/ponto/fora-do-expediente?mes=${m}${f ? `&funcionario=${f}#detalhe` : ""}`
  const funcionario = sp.funcionario && dados.linhas.some((l) => l.usuarioId === sp.funcionario) ? sp.funcionario : null

  const comFora = dados.linhas.filter((l) => l.resumo.considerado > 0)
  const soma = (f: (l: (typeof dados.linhas)[number]) => number) => dados.linhas.reduce((s, l) => s + f(l), 0)
  const considerado = soma((l) => l.resumo.considerado)
  const diaLivre = soma((l) => l.resumo.fora.sem_expediente + l.resumo.fora.feriado)
  const afastado = soma((l) => l.resumo.fora.afastado)
  const intervalo = soma((l) => l.resumo.fora.intervalo)

  return (
    <>
      <RotuloTrilha valores={{ "fora-do-expediente": "Uso fora do expediente" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto">
            <ArrowLeft />
            Controle de ponto
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Uso fora do expediente</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
          Quanto tempo cada funcionário usou o Confluir fora da jornada vinculada: antes da entrada, depois da saída, no
          intervalo, em dia sem expediente, em feriado e em férias ou afastamento. Conta só o tempo com a aba aberta, à
          vista e em uso.
        </p>
      </div>

      <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Mês">
        <Button variant="outline" size="sm" asChild>
          <Link href={href(deslocarMes(mes, -1))} aria-label="Mês anterior">
            <ChevronLeft />
          </Link>
        </Button>
        <span className="min-w-40 text-center font-medium">{rotuloMes(mes).replace(/^./, (c) => c.toUpperCase())}</span>
        {mes < atual ? (
          <Button variant="outline" size="sm" asChild>
            <Link href={href(deslocarMes(mes, 1))} aria-label="Mês seguinte">
              <ChevronRight />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="sm" disabled aria-label="Mês seguinte">
            <ChevronRight />
          </Button>
        )}
      </nav>

      {!dados.disponivel ? (
        <Alert>
          <AlertDescription>
            O registro do uso ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados).
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <TileIndicador
              rotulo="Fora do expediente"
              valor={textoMinutos(considerado)}
              nota={`a considerar, sem os dias até ${TOLERANCIA_DIARIA_MIN} min`}
            />
            <TileIndicador rotulo="Pessoas com uso fora" valor={`${comFora.length} de ${dados.linhas.length}`} nota="com jornada vinculada" />
            <TileIndicador rotulo="Fim de semana e feriado" valor={textoMinutos(diaLivre)} nota={`intervalo: ${textoMinutos(intervalo)}`} />
            <TileIndicador rotulo="Em férias ou afastamento" valor={textoMinutos(afastado)} />
          </div>

          {funcionario && <Detalhe usuarioId={funcionario} mes={mes} hrefMes={href(mes)} />}

          <Card>
            <CardHeader>
              <CardTitle>Por funcionário</CardTitle>
              <CardDescription>
                {dados.desde
                  ? `Registrando desde ${new Date(dados.desde).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}. `
                  : "Nenhum uso registrado ainda. "}
                Clique no nome para ver o dia a dia. Variações de até {TOLERANCIA_DIARIA_MIN} minutos num dia de trabalho não
                entram no &quot;a considerar&quot; (como no art. 58, § 1º, da CLT). A caixa de entrada avisa quem passa de{" "}
                {LIMITE_AVISO_MES_MIN / 60} h a considerar no mês ou usa o sistema por mais de {TOLERANCIA_DIARIA_MIN} minutos
                num dia de férias ou afastamento. Marcar como visto tira a pessoa desse aviso até surgir algo novo no mês.
              </CardDescription>
              {dados.linhas.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <Button variant="outline" size="sm" asChild>
                    <a href={`/painel/pessoal/ponto/fora-do-expediente/csv?mes=${mes}`}>
                      <Download />
                      Planilha por funcionário
                    </a>
                  </Button>
                  <Button variant="outline" size="sm" asChild>
                    <a href={`/painel/pessoal/ponto/fora-do-expediente/csv?mes=${mes}&detalhe=dias`}>
                      <Download />
                      Planilha dia a dia
                    </a>
                  </Button>
                </div>
              )}
            </CardHeader>
            <CardContent>
              {dados.linhas.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Ninguém tem jornada vinculada. Vincule as jornadas em{" "}
                  <Link href="/painel/pessoal/atribuicoes/jornadas" className="text-primary hover:underline">
                    Atribuições e SST › Jornadas
                  </Link>
                  : o uso só é registrado e comparado para quem tem jornada.
                </p>
              ) : (
                <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Funcionário</TableHead>
                        <TableHead className="text-right">Uso no mês</TableHead>
                        {CATEGORIAS_FORA.map((c) => (
                          <TableHead key={c.chave} className="text-right" title={c.dica}>
                            {c.rotulo}
                          </TableHead>
                        ))}
                        <TableHead className="text-right">A considerar</TableHead>
                        <TableHead className="text-right">Dias</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {dados.linhas.map((l) => (
                        <TableRow
                          key={l.usuarioId}
                          className={`${l.resumo.foraTotal === 0 ? "text-muted-foreground" : ""} ${l.usuarioId === funcionario ? "bg-muted/50" : ""}`}
                        >
                          <TableCell className="whitespace-normal">
                            <Link href={href(mes, l.usuarioId)} className="text-primary font-medium hover:underline">
                              {l.nome}
                            </Link>
                            <div className="text-muted-foreground text-xs">{l.jornada}</div>
                            {(l.aviso.acimaDoLimite || l.aviso.diasEmAfastamento > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {l.aviso.acimaDoLimite && (
                                  <Badge variant="warning">Acima de {LIMITE_AVISO_MES_MIN / 60} h no mês</Badge>
                                )}
                                {l.aviso.diasEmAfastamento > 0 && (
                                  <Badge variant="error">
                                    Uso em férias ou afastamento: {l.aviso.diasEmAfastamento} dia(s)
                                  </Badge>
                                )}
                              </div>
                            )}
                            {l.visto && (
                              <div className="text-muted-foreground mt-1 text-xs">
                                Visto por {l.visto.por ?? "—"} em{" "}
                                {new Date(l.visto.em).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}
                                {l.visto.observacao && <>: {l.visto.observacao}</>}
                                {l.usuarioId !== uid && (
                                  <>
                                    {" · "}
                                    <DesfazerVistoForm usuarioId={l.usuarioId} nome={l.nome} mes={mes} />
                                  </>
                                )}
                                {l.pendente && <div className="text-foreground font-medium">Há uso novo depois do visto.</div>}
                              </div>
                            )}
                            {dados.vistoDisponivel &&
                              l.pendente &&
                              (l.usuarioId === uid ? (
                                <p className="text-muted-foreground mt-1 text-xs">Outra pessoa da gestão do Pessoal marca o seu uso como visto.</p>
                              ) : (
                                <MarcarVistoForm
                                  // Depois do visto, um uso novo abre um formulário novo.
                                  key={`${mes}|${l.visto?.em ?? "novo"}`}
                                  usuarioId={l.usuarioId}
                                  nome={l.nome}
                                  mes={mes}
                                  considerado={l.retrato.considerado}
                                  dias={l.retrato.diasAfastamento}
                                />
                              ))}
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{textoMinutos(l.resumo.total)}</TableCell>
                          {CATEGORIAS_FORA.map((c) => (
                            <TableCell key={c.chave} className="text-right tabular-nums">
                              {textoMinutos(l.resumo.fora[c.chave])}
                            </TableCell>
                          ))}
                          <TableCell className="text-right font-semibold tabular-nums">{textoMinutos(l.resumo.considerado)}</TableCell>
                          <TableCell className="text-right tabular-nums" title="dias acima da tolerância / dias com algum uso fora">
                            {l.resumo.diasComFora ? `${l.resumo.diasAcimaTolerancia}/${l.resumo.diasComFora}` : "—"}
                            {l.diasComMotivo > 0 && (
                              <div className="text-muted-foreground text-xs font-normal">{l.diasComMotivo} com motivo</div>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
