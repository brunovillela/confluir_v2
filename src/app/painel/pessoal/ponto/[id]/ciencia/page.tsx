import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FileText } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { cienciasDaRemessa, contestacaoAberta, historicoFechamentos, resumoFechamento } from "@/lib/db/ponto-ciencia"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { ROTULO_CIENCIA, pendenciasDoFechamento, type SituacaoCiencia } from "@/lib/ponto-ciencia"

import { ContestacaoCartao, PedirNovaCienciaBotao } from "../../ciencia/componentes"

export const metadata: Metadata = { title: "Ciência dos espelhos — Confluir" }

const dataHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

const COR: Record<SituacaoCiencia, "default" | "secondary" | "outline" | "destructive"> = {
  concordou: "secondary",
  mantida: "secondary",
  pendente: "outline",
  espelho_mudou: "outline",
  contestada: "destructive",
  aceita: "default",
}

/** Ciência dos espelhos de uma remessa e o histórico do fechamento (Onda 4 — 29/11/2026). */
export default async function CienciaRemessaPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("pessoal_gestao")
  const uid = String(sessao.usuario.id)
  const { id } = await params
  const admin = await createAdminClient()
  const { data: remessa } = await admin
    .from("pessoal_registro_ponto_remessas")
    .select("id, nome_remessa, finalizada")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!remessa) notFound()
  const [c, resumo, historico] = await Promise.all([cienciasDaRemessa(id), resumoFechamento(id), historicoFechamentos(id)])
  const nome = String(remessa.nome_remessa ?? "Remessa")
  const abertas = c.espelhos.map((e) => ({ e, a: contestacaoAberta(e) })).filter((x) => x.a && x.e.funcionarioId !== uid)
  const faltas = resumo ? pendenciasDoFechamento(resumo) : []

  return (
    <>
      <RotuloTrilha valores={{ [id]: nome, ciencia: "Ciência dos espelhos" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/pessoal/ponto/${id}`}>
            <ArrowLeft />
            {nome}
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-2xl font-semibold tracking-tight">Ciência dos espelhos</h1>
          <Button variant="outline" asChild>
            <a href={`/painel/pessoal/ponto/${id}/fiscalizacao`} target="_blank" rel="noopener">
              <FileText />
              Dossiê para fiscalização (PDF)
            </a>
          </Button>
        </div>
        <p className="text-muted-foreground mt-1 text-sm">
          Cada funcionário responde ao espelho liberado no Meu perfil → Ponto: de acordo, ou contesta com o motivo. Se o espelho mudar depois, a
          ciência é pedida de novo. Só os espelhos liberados pelo sistema novo pedem ciência.
        </p>
      </div>

      {!c.disponivel && (
        <Alert variant="warning">
          <AlertDescription>A ciência do espelho ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {!remessa.finalizada && faltas.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>Para fechar o mês ainda falta: {faltas.join("; ")}.</AlertDescription>
        </Alert>
      )}

      {resumo && (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <TileIndicador rotulo="De acordo ou respondidos" valor={`${resumo.comCiencia} de ${resumo.liberados}`} />
          <TileIndicador rotulo="Sem ciência" valor={String(resumo.semCiencia)} />
          <TileIndicador rotulo="Contestações sem resposta" valor={String(resumo.contestacoesAbertas)} />
          <TileIndicador rotulo="Aceitas, aguardando correção" valor={String(resumo.aguardandoCorrecao)} />
        </section>
      )}

      {abertas.length > 0 && (
        <Card className="border-warning/50">
          <CardHeader>
            <CardTitle className="text-base">Contestações sem resposta ({abertas.length})</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3">
            {abertas.map(({ e, a }) => (
              <ContestacaoCartao
                key={a!.id}
                c={{
                  cienciaId: a!.id,
                  remessaId: id,
                  remessaNome: nome,
                  registroId: e.registroId,
                  nome: e.nome,
                  funcionarioId: e.funcionarioId,
                  motivo: a!.motivo ?? "",
                  respondidoEm: a!.respondidoEm,
                  espelhoMudou: e.ultima?.id !== a!.id || e.situacao === "espelho_mudou",
                }}
              />
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Funcionários ({c.espelhos.length})</CardTitle>
          <CardDescription>Espelhos liberados desta remessa e a última resposta de cada um.</CardDescription>
        </CardHeader>
        <CardContent>
          {c.espelhos.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhum espelho liberado (pelo sistema novo) nesta remessa ainda.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Funcionário</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Última resposta</TableHead>
                    <TableHead className="w-20" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {c.espelhos.map((e) => (
                    <TableRow key={e.registroId}>
                      <TableCell>
                        <Link href={`/painel/pessoal/ponto/funcionario/${e.funcionarioId}/${e.registroId}`} className="font-medium hover:underline">
                          {e.nome}
                        </Link>
                        <div className="text-muted-foreground text-xs">liberado em {dataHora(e.liberadoEm)}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={COR[e.situacao]}>{ROTULO_CIENCIA[e.situacao]}</Badge>
                        {e.situacao === "espelho_mudou" && e.ultima && (
                          <div className="text-muted-foreground mt-1 text-xs">
                            {e.ultima.reabertaEm ? `nova ciência pedida em ${dataHora(e.ultima.reabertaEm)}` : `respondeu antes da mudança, em ${dataHora(e.ultima.respondidoEm)}`}
                          </div>
                        )}
                        {e.situacao === "aceita" && e.ultima && !e.remessaFinalizada && (
                          <PedirNovaCienciaBotao cienciaId={e.ultima.id} remessaId={id} />
                        )}
                      </TableCell>
                      <TableCell className="max-w-md text-sm">
                        {e.ultima ? (
                          <>
                            {e.ultima.resposta === "concordo" ? "De acordo" : "Contestou"} em {dataHora(e.ultima.respondidoEm)}
                            {e.ultima.motivo && <div className="text-muted-foreground text-xs whitespace-pre-wrap">“{e.ultima.motivo}”</div>}
                            {e.ultima.respostaGestao && <div className="text-xs">Resposta do Pessoal: {e.ultima.respostaGestao}</div>}
                          </>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell>
                        <a
                          href={`/painel/pessoal/ponto/${id}/fiscalizacao?funcionario=${e.funcionarioId}`}
                          target="_blank"
                          rel="noopener"
                          className="text-xs underline underline-offset-4"
                        >
                          Dossiê
                        </a>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Fechamento</CardTitle>
          <CardDescription>
            Finalizar e reabrir a remessa ficam aqui, com quem, quando e o que faltava. Para finalizar ou reabrir: na remessa, Editar remessa.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {historico.length === 0 ? (
            <p className="text-muted-foreground text-sm">{remessa.finalizada ? "Finalizada antes do registro do fechamento." : "Remessa aberta."}</p>
          ) : (
            <ul className="grid gap-2 text-sm">
              {historico.map((h, i) => (
                <li key={i} className="border-b pb-2 last:border-0">
                  <span className="font-medium">{h.acao === "finalizada" ? "Finalizada" : "Reaberta"}</span> em {dataHora(h.em)} por {h.por}
                  {h.motivo && <div className="text-muted-foreground text-xs">Motivo: {h.motivo}</div>}
                  {h.acao === "finalizada" && h.pendencias && "liberados" in h.pendencias && (
                    <div className="text-muted-foreground text-xs">
                      {pendenciasDoFechamento({
                        liberados: h.pendencias.liberados ?? 0,
                        comCiencia: h.pendencias.comCiencia ?? 0,
                        semCiencia: h.pendencias.semCiencia ?? 0,
                        contestacoesAbertas: h.pendencias.contestacoesAbertas ?? 0,
                        aguardandoCorrecao: h.pendencias.aguardandoCorrecao ?? 0,
                        justificativasADecidir: h.pendencias.justificativasADecidir ?? 0,
                      }).join("; ") || "Sem pendências ao finalizar."}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  )
}
