import type { Metadata } from "next"
import { CalendarCheck } from "lucide-react"

import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { VoltarPerfil } from "@/components/voltar-perfil"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { FaltasCanceladas } from "@/components/pessoal/faltas-canceladas"
import { requireSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import {
  AVISO_SQL_FALTAS,
  lerConfigFaltas,
  minhasFaltas,
  ultimaAutorizadaSemComprovacao,
} from "@/lib/db/faltas"
import { exigirFuncionario } from "@/lib/db/perfil"
import { urlArquivoPessoal } from "@/lib/db/pessoal"
import { podeCancelar, ROTULO_SITUACAO_FALTA, type SituacaoFalta } from "@/lib/faltas-constantes"
import { formatarData } from "@/lib/formato"

import { AnexarComprovacaoForm, CancelarFaltaBotao, SolicitarFaltaForm } from "./faltas-forms"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Minhas faltas justificadas — Confluir" }

const CLASSE_SITUACAO: Record<SituacaoFalta, string> = {
  aguardando: "border-warning/40 bg-warning/10 text-warning-fg",
  autorizada: "border-success/40 bg-success/10 text-success-fg",
  recusada: "border-error/40 bg-error/10 text-error-fg",
}

/** Uso × limite; sem limite configurado, só o uso. */
function Medidor({ rotulo, usado, limite }: { rotulo: string; usado: number; limite: number | null }) {
  const esgotado = limite !== null && usado >= limite
  return (
    <div className="bg-card rounded-xl border p-4 shadow-xs">
      <p className="text-muted-foreground text-xs">{rotulo}</p>
      <p className={`text-2xl font-semibold tabular-nums ${esgotado ? "text-destructive" : ""}`}>
        {usado}
        <span className="text-muted-foreground text-base font-normal">
          {limite === null ? "" : ` de ${limite}`}
        </span>
      </p>
      <p className="text-muted-foreground text-xs">
        {limite === null ? "sem limite" : esgotado ? "limite atingido" : `${limite - usado} disponível(is)`}
      </p>
    </div>
  )
}

export default async function MinhasFaltasPage() {
  const sessao = await requireSessaoPainel()
  await exigirFuncionario(sessao.usuario.id as string)
  const hoje = hojeSP()
  const [{ disponivel, faltas, canceladas, uso, periodo }, { config }] = await Promise.all([
    minhasFaltas(sessao.usuario.id),
    lerConfigFaltas(),
  ])
  const urls = new Map<string, string | null>()
  for (const f of faltas) urls.set(f.id, await urlArquivoPessoal(f.comprovacao))
  // A trava: a última falta autorizada (já ocorrida) sem comprovação.
  const travadaPor = config.travaSemComprovacao
    ? await ultimaAutorizadaSemComprovacao(sessao.usuario.id, hoje)
    : null
  // Pode anexar depois: sem arquivo e não recusada (com obrigatoriedade ou
  // trava, é o que destrava; sem elas, segue opcional).
  const anexavel = (f: (typeof faltas)[number]) => !f.comprovacao && f.situacao !== "recusada"
  const exigida = (f: (typeof faltas)[number]) =>
    anexavel(f) && !f.doSistemaAnterior && (config.exigeComprovacao || config.travaSemComprovacao)

  return (
    <>
      <VoltarPerfil />
      <CabecalhoPagina titulo="Minhas faltas justificadas">
        Peça a falta justificada pelas hipóteses do acordo coletivo e acompanhe a autorização do
        departamento de pessoal.
      </CabecalhoPagina>

      {!disponivel && (
        <Alert>
          <AlertDescription>{AVISO_SQL_FALTAS}</AlertDescription>
        </Alert>
      )}

      {uso && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Medidor rotulo={`No período ${periodo ?? ""}`} usado={uso.ano} limite={config.limiteAno} />
          <Medidor rotulo="Neste mês" usado={uso.mes} limite={config.limiteMes} />
          <Medidor rotulo="Nesta semana" usado={uso.semana} limite={config.limiteSemana} />
        </div>
      )}

      {travadaPor && (
        <Alert variant="warning">
          <AlertDescription>
            Para pedir outra falta, anexe antes a comprovação da falta de {formatarData(travadaPor)}{" "}
            no histórico abaixo.
          </AlertDescription>
        </Alert>
      )}

      <GrupoColapsavel titulo="Pedir falta justificada" descricao="Vai para a autorização do departamento de pessoal">
        <SolicitarFaltaForm tipos={config.tipos} hoje={hoje} exigeComprovacao={config.exigeComprovacao} />
      </GrupoColapsavel>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Histórico</CardTitle>
          <CardDescription>
            Contam para os limites as faltas aguardando e as autorizadas; a recusada não conta. Dá
            para cancelar o pedido enquanto aguarda autorização, mesmo depois do dia da falta; autorizada,
            só o departamento de pessoal cancela.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {faltas.length === 0 ? (
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-8 text-sm">
              <CalendarCheck className="size-6" />
              Nenhuma falta justificada registrada.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Data</TableHead>
                    <TableHead>Justificativa</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead className="hidden sm:table-cell">Comprovação</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {faltas.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell className="whitespace-nowrap">{formatarData(f.data)}</TableCell>
                      <TableCell className="max-w-80">
                        <span className="line-clamp-2 text-sm">
                          {f.tipo ?? (f.doSistemaAnterior ? "Não informada no sistema anterior" : "—")}
                        </span>
                        {/* A observação do pedido (19/12/2026: era gravada e não aparecia aqui). */}
                        {f.observacao && (
                          <span className="text-muted-foreground line-clamp-3 text-xs break-words">{f.observacao}</span>
                        )}
                        {f.situacao === "recusada" && f.motivoRecusa && (
                          <span className="text-destructive line-clamp-2 text-xs">Recusa: {f.motivoRecusa}</span>
                        )}
                        {/* Celular (19/12/2026): as colunas Comprovação e Ações não cabem na tela —
                            a comprovação e as ações vêm para dentro da linha. */}
                        <div className="mt-1.5 grid gap-1.5 sm:hidden">
                          <span className="text-xs">
                            {urls.get(f.id) ? (
                              <>
                                Comprovação:{" "}
                                <a href={urls.get(f.id)!} target="_blank" rel="noopener noreferrer" className="text-primary font-medium hover:underline">
                                  abrir o arquivo
                                </a>
                              </>
                            ) : exigida(f) ? (
                              <Badge variant="warning">Comprovação pendente</Badge>
                            ) : (
                              <span className="text-muted-foreground">Sem comprovação</span>
                            )}
                          </span>
                          {(anexavel(f) || podeCancelar(f)) && (
                            <div className="flex flex-wrap items-center gap-1">
                              {anexavel(f) && <AnexarComprovacaoForm id={f.id} />}
                              {podeCancelar(f) && <CancelarFaltaBotao id={f.id} />}
                            </div>
                          )}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={`whitespace-normal sm:whitespace-nowrap ${CLASSE_SITUACAO[f.situacao]}`}>
                          {ROTULO_SITUACAO_FALTA[f.situacao]}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        {exigida(f) && !urls.get(f.id) && (
                          <Badge variant="warning" className="mb-1">
                            Comprovação pendente
                          </Badge>
                        )}
                        {urls.get(f.id) ? (
                          <a href={urls.get(f.id)!} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                            Abrir
                          </a>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="hidden text-right sm:table-cell">
                        <div className="flex flex-wrap items-center justify-end gap-1">
                          {anexavel(f) && <AnexarComprovacaoForm id={f.id} />}
                          {podeCancelar(f) && <CancelarFaltaBotao id={f.id} />}
                          {f.situacao === "autorizada" && (
                            <span className="text-muted-foreground text-xs">
                              Autorizada: cancelar só pelo departamento de pessoal
                            </span>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <FaltasCanceladas
            canceladas={canceladas}
            funcionarioId={sessao.usuario.id as string}
            doProprio
            className="mt-3"
          />
        </CardContent>
      </Card>
    </>
  )
}
