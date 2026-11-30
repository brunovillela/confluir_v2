import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink, Pencil } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoFuncionario } from "@/components/pessoal/cabecalho-funcionario"
import { GozosCancelados } from "@/components/pessoal/gozos-cancelados"
import { NavegacaoRegistro } from "@/components/pessoal/navegacao-registro"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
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
import { buscarPeriodoFerias, listarPeriodosFerias, resumoPeriodo, somarDias } from "@/lib/db/ferias"
import { funcionariosParaSelecao, urlArquivoPessoal } from "@/lib/db/pessoal"
import { funcionarioDaArea } from "@/lib/db/pessoal-area"
import { situacaoDosAvisos } from "@/lib/db/ferias-aviso"
import { formatarMomentoAssinatura } from "@/lib/db/assinatura-comum"
import { hojeSP } from "@/lib/db/comum"
import { abonoSoDesteGozo, podeCancelarSemGestao } from "@/lib/ferias-painel"
import { formatarData } from "@/lib/formato"
import { recorteDaLista, urlNaLista } from "@/lib/lista-estado"
import { VoltarLista } from "@/components/voltar-lista"

import { ExcluirPeriodoBotao } from "../excluir-periodo"
import { PeriodoFeriasForm } from "../periodo-form"
import {
  AutorizarGozoBotao,
  AvisoFeriasSituacao,
  CancelarGozoBotao,
  GozoForm,
} from "./gozo-itens"

export const metadata: Metadata = { title: "Período de férias — Confluir" }

const Tile = ({ rotulo, valor }: { rotulo: string; valor: React.ReactNode }) => (
  <TileIndicador rotulo={rotulo} valor={String(valor ?? "—")} />
)

export default async function PeriodoFeriasPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  /** de: "area" (fila da área) ou "periodos" (aba Períodos); sem ele, volta ao funcionário. */
  searchParams: Promise<{ salvo?: string; editar?: string; de?: string; linha?: string }>
}) {
  const sessao = await requirePermissao("pessoal_gestao")

  const { id } = await params
  const hoje = hojeSP()
  const paramsBusca = await searchParams
  const { salvo, editar, de, linha } = paramsBusca
  // Editar e Cancelar mantêm o ?de= (o voltar ao topo da página depende dele).
  const naPagina = (extras: Record<string, string> = {}, ancora?: string) =>
    urlNaLista(`/painel/pessoal/ferias/${id}`, recorteDaLista(paramsBusca), extras, ancora)
  const [periodo, funcionarios, todos] = await Promise.all([
    buscarPeriodoFerias(id),
    funcionariosParaSelecao(),
    listarPeriodosFerias(),
  ])
  if (!periodo) notFound()

  const trabalhador = periodo.trabalhador_id
  const funcionario = trabalhador ? await funcionarioDaArea(trabalhador) : null
  const anos = `${(periodo.aquisitivo_inicio ?? "").slice(0, 4)}/${(periodo.aquisitivo_termino ?? "").slice(0, 4)}`
  const voltar =
    de === "area" || !trabalhador
      ? { href: "/painel/pessoal/ferias", rotulo: "Férias" }
      : de === "periodos"
        ? { href: "/painel/pessoal/ferias?aba=periodos", rotulo: "Períodos de férias" }
        : { href: `/painel/pessoal/ferias/funcionario/${trabalhador}`, rotulo: periodo.funcionarioNome ?? "Funcionário" }
  const daPessoa = todos
    .filter((p) => trabalhador && p.trabalhador_id === trabalhador)
    .sort((a, b) => (a.aquisitivo_inicio ?? "").localeCompare(b.aquisitivo_inicio ?? ""))
  const iP = daPessoa.findIndex((p) => p.id === id)
  const destino = (p: (typeof daPessoa)[number] | undefined) =>
    p
      ? {
          href: `/painel/pessoal/ferias/${p.id}${de ? `?de=${de}` : ""}`,
          rotulo: `${formatarData(p.aquisitivo_inicio)} – ${formatarData(p.aquisitivo_termino)}`,
        }
      : null

  const r = resumoPeriodo(periodo)
  const editandoPeriodo = editar === "periodo"
  const gozoEmEdicao =
    editar && editar !== "periodo"
      ? (periodo.gozos.find((g) => g.id === editar) ?? null)
      : null

  const avisos = await situacaoDosAvisos(periodo.gozos.map((g) => g.id))
  const urls = new Map<string, string | null>()
  for (const g of periodo.gozos) {
    urls.set(g.id, await urlArquivoPessoal(g.aviso_ferias_url))
  }

  const finalizado = periodo.finalizado === true

  return (
    <>
      <RotuloTrilha valores={{ [id]: `Período ${anos}` }} />
      {de === "periodos" || de === "area" ? (
        // Volta à lista de onde veio como estava (página, filtros); na aba Períodos, na linha.
        <VoltarLista
          chave={de === "periodos" ? "ferias-periodos" : "ferias-funcionarios"}
          base="/painel/pessoal/ferias"
          rotulo={voltar.rotulo}
          padrao={voltar}
          ancora={de === "periodos" ? `registro-${id}` : undefined}
          className="-ml-2 mb-1 self-start"
        />
      ) : (
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-1 self-start">
          <Link href={voltar.href}>
            <ArrowLeft />
            {voltar.rotulo}
          </Link>
        </Button>
      )}
      {funcionario ? (
        <CabecalhoFuncionario
          funcionario={funcionario}
          area="ferias"
          permissoes={sessao.permissoes}
          titulo={`${funcionario.nome} — período ${anos}`}
        />
      ) : (
        <h1 className="text-2xl font-semibold tracking-tight">{periodo.funcionarioNome ?? "(sem nome)"}</h1>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {finalizado ? (
            <Badge variant="outline" className="text-muted-foreground">
              Finalizado
            </Badge>
          ) : (
            <Badge variant="outline" className="border-success/40 text-success-fg">
              Em aberto
            </Badge>
          )}
          <span className="text-muted-foreground text-xs">
            Aquisitivo {formatarData(periodo.aquisitivo_inicio)} – {formatarData(periodo.aquisitivo_termino)} · concessivo{" "}
            {formatarData(periodo.concessivo_inicio)} – {formatarData(periodo.concessivo_termino)}
          </span>
        </div>
        {!editandoPeriodo && (
          <div className="flex flex-wrap gap-2">
            {periodo.gozos.length === 0 && (
              <ExcluirPeriodoBotao
                periodoId={id}
                voltarPara={periodo.trabalhador_id ? `/painel/pessoal/ferias/funcionario/${periodo.trabalhador_id}` : undefined}
              />
            )}
            <Button variant="outline" size="sm" asChild>
              <Link href={naPagina({ editar: "periodo" })}>
                <Pencil />
                Editar período
              </Link>
            </Button>
          </div>
        )}
      </div>

      <NavegacaoRegistro
        eixos={[
          {
            titulo: `Períodos do funcionário (${iP + 1} de ${daPessoa.length})`,
            anterior: destino(daPessoa[iP - 1]),
            proximo: destino(daPessoa[iP + 1]),
          },
        ]}
      />

      {/* Gozo salvo: o aviso fica junto da tabela, onde a tela volta. */}
      {salvo === "1" && !linha && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Salvo com sucesso.</AlertDescription>
        </Alert>
      )}

      {editandoPeriodo ? (
        <PeriodoFeriasForm
          voltarHref={naPagina()}
          funcionarios={funcionarios}
          periodo={{
            id: periodo.id,
            trabalhador_id: periodo.trabalhador_id,
            funcionarioNome: periodo.funcionarioNome,
            aquisitivo_inicio: periodo.aquisitivo_inicio,
            aquisitivo_termino: periodo.aquisitivo_termino,
            concessivo_inicio: periodo.concessivo_inicio,
            concessivo_termino: periodo.concessivo_termino,
            dias_disponiveis: periodo.dias_disponiveis,
            abono_pecuniario: periodo.abono_pecuniario,
            finalizado: periodo.finalizado,
            gozos: periodo.gozos.length,
          }}
        />
      ) : (
        <>
          {r.saldo < 0 && (
            <Alert className="border-warning/40 text-warning-fg">
              <AlertDescription>
                Saldo negativo: no dado migrado do Bubble, “dias de direito”
                guardava o SALDO restante (aqui há {r.gozados} dias gozados
                contra {r.direito} de direito). Corrija os dias de direito em
                “Editar período” (ex.: 30).
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <Tile rotulo="Dias de direito" valor={r.direito} />
            <Tile
              rotulo="Abono pecuniário"
              valor={
                periodo.abono_pecuniario === true ? `${r.abono} dias` : "—"
              }
            />
            <Tile rotulo="Descanso disponível" valor={r.descanso} />
            <Tile rotulo="Dias gozados" valor={r.gozados} />
            <Tile rotulo="Saldo" valor={r.saldo} />
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Gozos do período
                <span className="text-muted-foreground ml-2 text-sm font-normal">
                  {periodo.gozos.length} de até 3
                </span>
              </CardTitle>
              <CardDescription>
                O dia de início conta como o primeiro dia; o retorno é o dia seguinte
                ao último. Autorizar
                avisa o funcionário por notificação e email.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {salvo === "1" && linha && (
                <Alert className="border-success/40 text-success-fg">
                  <AlertDescription>Gozo salvo.</AlertDescription>
                </Alert>
              )}
              <div className="overflow-x-auto rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead>Início</TableHead>
                      <TableHead>Último dia</TableHead>
                      <TableHead className="text-right">Dias</TableHead>
                      <TableHead>Autorização</TableHead>
                      <TableHead className="hidden md:table-cell">
                        Observações
                      </TableHead>
                      <TableHead>Aviso</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {periodo.gozos.length === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={7}
                          className="text-muted-foreground h-20 text-center text-sm"
                        >
                          Nenhum gozo registrado neste período.
                        </TableCell>
                      </TableRow>
                    )}
                    {periodo.gozos.map((g) => (
                      <TableRow
                        key={g.id}
                        id={`registro-${g.id}`}
                        className={`scroll-mt-20 ${linha === g.id ? "bg-success/10" : editar === g.id ? "bg-muted/50" : ""}`}
                      >
                        <TableCell className="font-medium whitespace-nowrap">
                          {formatarData(g.inicio)}
                        </TableCell>
                        <TableCell className="text-muted-foreground whitespace-nowrap">
                          {formatarData(g.termino)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {g.dias ?? "—"}
                          {Number(g.dias_em_dobro ?? 0) > 0 && (
                            <div className="text-warning-fg text-xs whitespace-nowrap">{g.dias_em_dobro} em dobro</div>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1">
                            {g.autorizado === true ? (
                              <Badge
                                variant="outline"
                                className="border-success/40 text-success-fg"
                              >
                                Autorizado
                                {g.data_autorizacao
                                  ? ` em ${formatarData(g.data_autorizacao)}`
                                  : ""}
                              </Badge>
                            ) : g.data_autorizacao ? (
                              <Badge variant="outline" className="text-muted-foreground">
                                Não autorizado em {formatarData(g.data_autorizacao)}
                              </Badge>
                            ) : (
                              <Badge
                                variant="outline"
                                className="border-warning/40 text-warning-fg"
                              >
                                Aguardando
                              </Badge>
                            )}
                            {g.abono_solicitado === true && (
                              <Badge
                                variant="outline"
                                className="border-info/40 text-info-fg"
                                title="Funcionário pediu vender 1/3 (abono). Autorizar o gozo confirma o abono."
                              >
                                Abono 1/3
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-muted-foreground hidden max-w-48 truncate md:table-cell">
                          {g.autorizador_observacoes ?? "—"}
                        </TableCell>
                        <TableCell>
                          {urls.get(g.id) ? (
                            <a
                              href={urls.get(g.id)!}
                              target="_blank"
                              rel="noreferrer"
                              className="text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                            >
                              Abrir <ExternalLink className="size-3" />
                            </a>
                          ) : (
                            <span className="text-muted-foreground text-xs">
                              —
                            </span>
                          )}
                          <AvisoFeriasSituacao
                            periodoId={id}
                            gozoId={g.id}
                            autorizado={g.autorizado === true}
                            situacao={avisos.get(g.id)?.situacao ?? null}
                            quando={avisos.get(g.id)?.assinadoEm ? formatarMomentoAssinatura(avisos.get(g.id)!.assinadoEm).slice(0, 10) : null}
                            motivoRecusa={avisos.get(g.id)?.motivoRecusa ?? null}
                          />
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center justify-end gap-1">
                            <AutorizarGozoBotao
                              periodoId={id}
                              gozoId={g.id}
                              autorizado={g.autorizado === true}
                              temAbono={g.abono_solicitado === true}
                            />
                            <Button
                              variant="ghost"
                              size="sm"
                              asChild
                              className="h-7 px-2"
                            >
                              <Link
                                href={naPagina({ editar: g.id }, "formulario-gozo")}
                              >
                                Editar
                              </Link>
                            </Button>
                            <CancelarGozoBotao
                              periodoId={id}
                              gozoId={g.id}
                              dias={g.dias}
                              comecou={!podeCancelarSemGestao(g.inicio, hoje)}
                              abonoConfirmado={abonoSoDesteGozo(periodo, g.id)}
                            />
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <GozosCancelados
                cancelados={periodo.cancelados}
                funcionarioId={periodo.trabalhador_id}
                className="mt-3"
              />
            </CardContent>
          </Card>

          {finalizado ? (
            <Alert>
              <AlertDescription>
                Período finalizado — para registrar novos gozos, reabra o
                período em “Editar período”.
              </AlertDescription>
            </Alert>
          ) : periodo.gozos.length >= 3 && !gozoEmEdicao ? (
            <Alert>
              <AlertDescription>
                O período já tem 3 gozos — o máximo permitido pela CLT.
              </AlertDescription>
            </Alert>
          ) : (
            /* key força remontagem ao alternar criar/editar (defaultValue). */
            <GozoForm
              key={gozoEmEdicao?.id ?? "novo"}
              voltarHref={gozoEmEdicao ? naPagina({}, `registro-${gozoEmEdicao.id}`) : undefined}
              periodoId={id}
              concessivoTermino={
                periodo.concessivo_termino && periodo.concessivo_termino <= somarDias(hojeSP(), 60) ? periodo.concessivo_termino : null
              }
              saldo={gozoEmEdicao ? r.saldo + (gozoEmEdicao.dias ?? 0) : r.saldo}
              jaTemGozos={
                gozoEmEdicao
                  ? periodo.gozos.length > 1
                  : periodo.gozos.length >= 1
              }
              gozo={
                gozoEmEdicao
                  ? {
                      id: gozoEmEdicao.id,
                      inicio: gozoEmEdicao.inicio,
                      dias: gozoEmEdicao.dias,
                      autorizador_observacoes:
                        gozoEmEdicao.autorizador_observacoes,
                      temAviso: Boolean(gozoEmEdicao.aviso_ferias_url),
                    }
                  : undefined
              }
            />
          )}
        </>
      )}
    </>
  )
}
