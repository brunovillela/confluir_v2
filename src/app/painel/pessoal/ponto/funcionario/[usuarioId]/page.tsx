import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileText, MoonStar, UserX } from "lucide-react"

import { GraficoColunas } from "@/components/graficos/colunas"
import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoFuncionario } from "@/components/pessoal/cabecalho-funcionario"
import { SemRegistros } from "@/components/pessoal/sem-registros"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { VoltarLista } from "@/components/voltar-lista"
import { requirePermissao } from "@/lib/auth"
import { funcionarioDaArea } from "@/lib/db/pessoal-area"
import { carregarBasePonto, comparacaoAnos, indicadoresDe, jornadaDoRegistro, OCORRENCIAS, rotuloCompetenciaPonto } from "@/lib/db/ponto-analise"
import { faixasHoraExtra } from "@/lib/db/ponto-config"
import { listarIsencoesPonto } from "@/lib/db/ponto-isencoes"
import { acertosDoFuncionario } from "@/lib/db/ponto-acertos"
import { AcertosBancoCard } from "@/components/pessoal/acertos-banco-card"

import { ComparacaoAnosCard, horas } from "../../analise/componentes"
import { IsencaoPontoForm } from "../../isencoes-form"
import { TabelaIsencoes } from "../../isencoes-tabela"

export const metadata: Metadata = { title: "Ponto do funcionário — Confluir" }

/** Nível 2 do Ponto: o funcionário — indicadores do ano, alertas e o histórico mês a mês. */
export default async function PontoFuncionarioPage({
  params,
  searchParams,
}: {
  params: Promise<{ usuarioId: string }>
  searchParams: Promise<{ ano?: string; nova?: string }>
}) {
  const sessao = await requirePermissao("pessoal_gestao")
  const { usuarioId } = await params
  const sp = await searchParams
  const [funcionario, base, faixas, isencoes, acertos] = await Promise.all([
    funcionarioDaArea(usuarioId),
    carregarBasePonto(),
    faixasHoraExtra(),
    listarIsencoesPonto(usuarioId),
    acertosDoFuncionario(usuarioId).catch(() => []),
  ])
  if (!funcionario) notFound()

  const registros = base.registros
    .filter((r) => r.funcionarioId === usuarioId)
    .sort((a, b) => b.competencia.localeCompare(a.competencia))
  const anos = [...new Set(registros.map((r) => r.competencia.slice(0, 4)))].sort().reverse()
  const ano = sp.ano && anos.includes(sp.ano) ? sp.ano : anos[0]
  const doAno = registros.filter((r) => ano && r.competencia.startsWith(ano))
  const pessoa = ano ? indicadoresDe(base, { escopo: "ano", ano }).pessoas.find((p) => p.id === usuarioId) : undefined
  const serie = [...doAno].reverse()

  return (
    <>
      <RotuloTrilha valores={{ funcionario: "Funcionários", [usuarioId]: funcionario.nome }} />
      <VoltarLista chave="ponto-funcionarios" base="/painel/pessoal/ponto" rotulo="Controle de ponto" />
      <CabecalhoFuncionario funcionario={funcionario} area="ponto" permissoes={sessao.permissoes} />

      {registros.length === 0 ? (
        <SemRegistros>Nenhum registro de ponto deste funcionário.</SemRegistros>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
          <nav className="bg-muted flex w-fit max-w-full flex-wrap gap-1 rounded-lg p-1 text-sm" aria-label="Ano">
            {anos.map((a) => (
              <Link
                key={a}
                href={`/painel/pessoal/ponto/funcionario/${usuarioId}?ano=${a}`}
                className={`rounded-md px-3 py-1 tabular-nums transition-colors ${a === ano ? "bg-background text-foreground font-medium shadow-xs" : "text-muted-foreground hover:text-foreground hover:bg-background/50"}`}
              >
                {a}
              </Link>
            ))}
          </nav>
            <Button variant="outline" size="sm" asChild>
              <a href={`/painel/pessoal/ponto/funcionario/${usuarioId}/relatorio`} target="_blank" rel="noreferrer">
                <FileText />
                Relatório do ponto (PDF)
              </a>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/painel/pessoal/ponto/fora-do-expediente?funcionario=${usuarioId}#detalhe`}>
                <MoonStar />
                Uso fora do expediente
              </Link>
            </Button>
          </div>

          {pessoa && (
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <TileIndicador rotulo={`Horas extras em ${ano}`} valor={horas(pessoa.he)} nota={`${horas(pessoa.he100)} a ${faixas["100"]}`} />
              <TileIndicador rotulo="Meses com horas extras" valor={`${pessoa.mesesComHE} de ${pessoa.meses}`} />
              <TileIndicador rotulo="Maior mês" valor={horas(pessoa.maiorHEMes)} />
              <TileIndicador rotulo="Banco de horas" valor={horas(pessoa.saldo)} nota="na última remessa do ano" />
              <TileIndicador
                rotulo="Atestados"
                valor={String(pessoa.atestados)}
                nota={`${pessoa.diasAtestado} dia(s) · ${pessoa.faltasInjustificadas} falta(s) injustificada(s)`}
              />
            </section>
          )}

          {pessoa && pessoa.alertas.length > 0 && (
            <Card className="border-warning/50">
              <CardHeader>
                <CardTitle className="text-base">Alertas de {ano}</CardTitle>
                <CardDescription>Regras fixas da CLT e do TST sobre as horas lançadas e as marcações lidas.</CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="list-disc pl-5 text-sm">
                  {pessoa.alertas.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}

          {serie.length > 1 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Horas extras por mês</CardTitle>
              </CardHeader>
              <CardContent>
                <GraficoColunas
                  titulo="Horas extras por mês"
                  categorias={serie.map((r) => rotuloCompetenciaPonto(r.competencia).replace(/^(\w{3})\w*\//, "$1/"))}
                  series={[
                    { nome: faixas["70"], valores: serie.map((r) => r.he70) },
                    { nome: faixas["100"], valores: serie.map((r) => r.he100) },
                  ]}
                  empilhado
                />
              </CardContent>
            </Card>
          )}

          <ComparacaoAnosCard
            comp={comparacaoAnos(base, { funcionarioId: usuarioId })}
            faixa100={faixas["100"]}
            porFuncionario
            hrefAno={(a) => `/painel/pessoal/ponto/funcionario/${usuarioId}?ano=${a}`}
          />

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Registros de {ano}</CardTitle>
              <CardDescription>
                Horas extras realizadas e o saldo ao fim do mês, em horas e minutos. Clique no mês para ver as horas, o
                espelho e as marcações dia a dia.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Mês</TableHead>
                      <TableHead className="text-right">HE {faixas["70"]}</TableHead>
                      <TableHead className="text-right">HE {faixas["100"]}</TableHead>
                      <TableHead className="hidden text-right md:table-cell">Pagas</TableHead>
                      <TableHead className="text-right">Saldo HE {faixas["70"]}</TableHead>
                      <TableHead className="text-right">Saldo HE {faixas["100"]}</TableHead>
                      <TableHead>Marcações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {doAno.map((r) => {
                      const jornada = jornadaDoRegistro(base, r)
                      const ocorr = jornada ? OCORRENCIAS.reduce((s, o) => s + jornada[o.id].length, 0) : 0
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-medium">
                            <Link href={`/painel/pessoal/ponto/funcionario/${usuarioId}/${r.id}`} className="hover:underline">
                              {rotuloCompetenciaPonto(r.competencia)}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{horas(r.he70)}</TableCell>
                          <TableCell className="text-right tabular-nums">{horas(r.he100)}</TableCell>
                          <TableCell className="hidden text-right tabular-nums md:table-cell">{horas(r.pagas)}</TableCell>
                          <TableCell className="text-right tabular-nums">{horas(r.saldo70)}</TableCell>
                          <TableCell className="text-right tabular-nums">{horas(r.saldo100)}</TableCell>
                          <TableCell>
                            {r.lido ? (
                              ocorr > 0 ? (
                                <Badge variant="warning">{ocorr} ocorrência(s)</Badge>
                              ) : (
                                <Badge variant="success">Sem ocorrências</Badge>
                              )
                            ) : (
                              <span className="text-muted-foreground text-xs">
                                {!r.temEspelho
                                  ? "Sem espelho"
                                  : r.espelhoErro
                                    ? /escaneado/i.test(r.espelhoErro)
                                      ? "Escaneado, não lido"
                                      : "Erro na leitura"
                                    : "Ainda não lidas"}
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <AcertosBancoCard acertos={acertos} faixas={faixas} comLink />

      {isencoes.length === 0 && sp.nova !== "1" ? (
        <SemRegistros
          acao={
            <Button variant="outline" size="sm" asChild>
              <Link href={`/painel/pessoal/ponto/funcionario/${usuarioId}?${ano ? `ano=${ano}&` : ""}nova=1#isencoes`}>
                <UserX />
                Nova isenção
              </Link>
            </Button>
          }
        >
          Sem isenção de registro de ponto.
        </SemRegistros>
      ) : (
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle className="text-base">Isenções de registro de ponto</CardTitle>
            <CardDescription>
              Períodos em que {funcionario.nome} não registra ponto, com a justificativa. No mês inteiro isento, não
              aparece como pendente na remessa.
            </CardDescription>
          </div>
          {sp.nova !== "1" && (
            <Button variant="outline" size="sm" asChild>
              <Link href={`/painel/pessoal/ponto/funcionario/${usuarioId}?${ano ? `ano=${ano}&` : ""}nova=1#isencoes`}>
                <UserX />
                Nova isenção
              </Link>
            </Button>
          )}
        </CardHeader>
        <CardContent id="isencoes" className="grid gap-4">
          {sp.nova === "1" && (
            <IsencaoPontoForm
              funcionarios={[{ usuarioId, nome: funcionario.nome }]}
              funcionarioId={usuarioId}
              voltar={`/painel/pessoal/ponto/funcionario/${usuarioId}${ano ? `?ano=${ano}` : ""}`}
            />
          )}
          {isencoes.length > 0 && <TabelaIsencoes isencoes={isencoes} comFuncionario={false} />}
        </CardContent>
      </Card>
      )}
    </>
  )
}
