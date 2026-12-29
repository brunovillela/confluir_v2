import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileText } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { CabecalhoFuncionario } from "@/components/pessoal/cabecalho-funcionario"
import { SemRegistros } from "@/components/pessoal/sem-registros"
import { RiscoBadge } from "@/components/pessoal/risco-badge"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { VoltarLista } from "@/components/voltar-lista"
import { requirePermissao } from "@/lib/auth"
import { documentosDasAtividades } from "@/lib/db/atividade-documentos"
import { funcionarioDaArea } from "@/lib/db/pessoal-area"
import { horarioDoDiaJornada } from "@/lib/pessoal-sst-constantes"
import { jornadaDoFuncionario, matrizTreinamento, relatorioDeFuncionarios } from "@/lib/db/pessoal-sst"

export const metadata: Metadata = { title: "SST do funcionário — Confluir" }

const DIAS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"]
const hm = (min: number) => `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")}`

/**
 * Nível 2 de Atribuições e SST: a ficha SST do funcionário — função,
 * ocupação da jornada, atividades, riscos avaliados para ele, jornada,
 * treinamentos exigidos e a Ordem de Serviço (NR-01).
 */
export default async function SstFuncionarioPage({ params }: { params: Promise<{ usuarioId: string }> }) {
  const sessao = await requirePermissao("pessoal_gestao")
  const { usuarioId } = await params
  const [funcionario, relatorio, jornadaVinculada, matriz] = await Promise.all([
    funcionarioDaArea(usuarioId),
    relatorioDeFuncionarios([usuarioId]).catch(() => []),
    jornadaDoFuncionario(usuarioId).catch(() => null),
    matrizTreinamento().catch(() => []),
  ])
  if (!funcionario) notFound()
  const r = relatorio[0]
  const documentos = await documentosDasAtividades((r?.atividades ?? []).map((a) => a.atividadeId))
  const jornada = jornadaVinculada?.dias ?? []
  const exigidos = matriz.find((m) => m.funcionarioId === usuarioId)
  const riscos = [...(r?.riscos ?? [])].sort((a, b) => ((b.piorResidual ?? b.pior)?.valor ?? 0) - ((a.piorResidual ?? a.pior)?.valor ?? 0))

  // Os quadros vazios somem; o que falta fica numa linha só (01/12/2026).
  const faltam = [
    riscos.length === 0 && "Nenhum risco avaliado",
    jornada.length === 0 && "Sem jornada cadastrada",
    (!r || r.atividades.length === 0) && "Nenhuma atividade atribuída",
  ].filter((x): x is string => Boolean(x))

  return (
    <>
      <RotuloTrilha valores={{ funcionario: "Funcionários", [usuarioId]: funcionario.nome }} />
      <VoltarLista chave="sst-funcionarios" base="/painel/pessoal/atribuicoes/funcionarios" rotulo="SST por funcionário" />
      <CabecalhoFuncionario funcionario={funcionario} area="sst" permissoes={sessao.permissoes} titulo={`SST — ${funcionario.nome}`} />

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" asChild>
          <a href={`/painel/pessoal/atribuicoes/documentos/os/${usuarioId}`} target="_blank" rel="noreferrer">
            <FileText />
            Ordem de Serviço (PDF)
          </a>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={`/painel/pessoal/atribuicoes/relatorios?escopo=funcionario&id=${usuarioId}`}>Relatório completo</Link>
        </Button>
        <Button variant="outline" size="sm" asChild>
          <Link href={jornadaVinculada ? `/painel/pessoal/atribuicoes/jornadas/${jornadaVinculada.jornadaId}` : "/painel/pessoal/atribuicoes/jornadas"}>{jornadaVinculada ? "Abrir jornada" : "Vincular jornada"}</Link>
        </Button>
      </div>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador rotulo="Função" valor={r?.funcaoNome ?? "Sem função"} />
        <TileIndicador
          rotulo="Ocupação da jornada"
          valor={r?.ocupacaoPct == null ? "—" : `${Math.round(r.ocupacaoPct)}%`}
          nota={r ? `${hm(r.tempoTotalMin)} de atividades por mês${r.jornadaMinMes ? ` · jornada ${hm(r.jornadaMinMes)}` : " · sem jornada cadastrada"}` : undefined}
        />
        <TileIndicador
          rotulo="Presença física"
          valor={r?.presencaFisicaPct == null ? "—" : `${Math.round(r.presencaFisicaPct)}%`}
          nota={`${r?.atividades.length ?? 0} atividade(s) · ${r?.perigos ?? 0} perigo(s)`}
        />
        <TileIndicador
          rotulo="Treinamentos exigidos pendentes"
          valor={String(exigidos?.pendentes ?? 0)}
          href={`/painel/pessoal/treinamentos/funcionario/${usuarioId}`}
        />
      </section>

      {faltam.length > 0 && <SemRegistros>{faltam.join(" · ")}</SemRegistros>}

      {(riscos.length > 0 || jornada.length > 0) && (
      <div className="grid gap-4 lg:grid-cols-2">
        {riscos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Riscos avaliados para a pessoa</CardTitle>
            <CardDescription>Pior nível por categoria — antes e depois das medidas de controle.</CardDescription>
          </CardHeader>
          <CardContent>
            {riscos.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhum risco avaliado.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Categoria</TableHead>
                    <TableHead>Pior</TableHead>
                    <TableHead>Residual</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {riscos.map((x) => (
                    <TableRow key={x.categoria}>
                      <TableCell className="font-medium">
                        {x.categoria} <span className="text-muted-foreground text-xs">({x.quantidade})</span>
                      </TableCell>
                      <TableCell>
                        <RiscoBadge nivel={x.pior} />
                      </TableCell>
                      <TableCell>
                        <RiscoBadge nivel={x.piorResidual} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        )}

        {jornada.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Jornada contratada</CardTitle>
            {jornadaVinculada && <CardDescription>{jornadaVinculada.nome}</CardDescription>}
          </CardHeader>
          <CardContent>
            {jornada.length === 0 ? (
              <p className="text-muted-foreground text-sm">Sem jornada cadastrada.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {[...jornada]
                  .sort((a, b) => a.dia_semana - b.dia_semana)
                  .map((d) => (
                    <li key={d.dia_semana} className="flex justify-between gap-2">
                      <span>{DIAS[d.dia_semana] ?? d.dia_semana}</span>
                      <span className="tabular-nums">
                        {horarioDoDiaJornada(d)}
                      </span>
                    </li>
                  ))}
              </ul>
            )}
          </CardContent>
        </Card>
        )}
      </div>
      )}

      {r && r.atividades.length > 0 && (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Atividades que executa</CardTitle>
        </CardHeader>
        <CardContent>
          {!r || r.atividades.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma atividade atribuída.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Atividade</TableHead>
                    <TableHead>Recorrência</TableHead>
                    <TableHead className="hidden md:table-cell">Presença</TableHead>
                    <TableHead className="text-right">Tempo/mês</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {r.atividades.map((a) => (
                    <TableRow key={a.atividadeId}>
                      <TableCell className="font-medium">
                        <Link href={`/painel/pessoal/atribuicoes/atividades/${a.atividadeId}`} className="hover:underline">
                          {a.nome ?? "(sem nome)"}
                        </Link>
                        {documentos
                          .filter((d) => d.atividadeId === a.atividadeId)
                          .map((d) => (
                            <span key={d.id} className="text-muted-foreground block text-xs font-normal whitespace-normal">
                              {d.versaoId ? (
                                <a
                                  href={`/painel/pessoal/atribuicoes/documentos/procedimento/${d.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="hover:underline"
                                >
                                  {d.nome}
                                </a>
                              ) : (
                                d.nome
                              )}
                            </span>
                          ))}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{a.recorrencia ?? "—"}</TableCell>
                      <TableCell className="hidden md:table-cell">
                        {a.presenca ? <Badge variant="outline">{a.presenca}</Badge> : "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{a.tempoMinMes != null ? hm(a.tempoMinMes) : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
      )}
    </>
  )
}
