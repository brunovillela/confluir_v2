import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { correcoesDaRemessa, type DiaSimples } from "@/lib/db/ponto-lancamentos-externos"
import { formatarDataHora } from "@/lib/formato"
import { rotuloDia } from "@/lib/ponto-ocorrencias"
import { textoDiaMarcado } from "@/lib/ponto-marcacoes-ajuste"

import { MarcarLancamento } from "./forms"

export const metadata: Metadata = { title: "Correções para o Secullum — Confluir" }

const dia = (d: DiaSimples | null, vazio: string) => (d ? textoDiaMarcado(d) : vazio)

/**
 * CORREÇÕES PARA LANÇAR NO SECULLUM (01/12/2026): na transição, o espelho
 * oficial continua no sistema do relógio. Aqui, o que o Confluir mudou nos
 * dias da remessa (justificativa aprovada, ajuste do Pessoal) — o que o
 * relógio trouxe e como ficou —, para o Pessoal lançar lá e marcar.
 */
export default async function CorrecoesSecullumPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("pessoal_gestao")
  const { id } = await params
  const { disponivel, remessa, correcoes } = await correcoesDaRemessa(id)
  if (!remessa) notFound()
  const aLancar = correcoes.filter((c) => c.situacao !== "lancado")
  const mudou = correcoes.filter((c) => c.situacao === "mudou").length

  return (
    <>
      <RotuloTrilha valores={{ [id]: remessa, secullum: "Correções para o Secullum" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={`/painel/pessoal/ponto/${id}`}>
            <ArrowLeft />
            {remessa}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Correções para o Secullum</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          O espelho oficial continua no Secullum. Aqui estão os dias que o Confluir mudou nesta remessa — horários corrigidos, dia incluído
          ou retirado, abono — com o que o relógio trouxe e como ficou. Lance cada um no Secullum e marque. Justificativa que não mexeu
          no dia (hora extra explicada, atraso explicado) não aparece: no Secullum não há o que lançar.
        </p>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>A lista ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {mudou > 0 && (
        <Alert variant="warning">
          <AlertDescription>{mudou} dia(s) mudaram de novo depois de lançados: confira no Secullum e marque outra vez.</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <TileIndicador rotulo="A lançar" valor={String(aLancar.length)} nota="dias corrigidos ainda não marcados" />
        <TileIndicador rotulo="Lançados" valor={String(correcoes.length - aLancar.length)} nota="marcados como lançados" />
        <TileIndicador rotulo="Pessoas" valor={String(new Set(correcoes.map((c) => c.funcionarioId)).size)} nota="com dia corrigido" />
      </div>

      {correcoes.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhum dia corrigido nesta remessa.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Funcionário</TableHead>
                <TableHead>Dia</TableHead>
                <TableHead>O relógio trouxe</TableHead>
                <TableHead>Lançar no Secullum</TableHead>
                <TableHead>Por quê</TableHead>
                <TableHead>Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {correcoes.map((c) => (
                <TableRow key={`${c.registroId}-${c.data}`}>
                  <TableCell className="font-medium">
                    <Link href={`/painel/pessoal/ponto/funcionario/${c.funcionarioId}/${c.registroId}?de=remessa`} className="hover:underline">
                      {c.nome}
                    </Link>
                  </TableCell>
                  <TableCell className="text-sm whitespace-nowrap">{rotuloDia(c.data)}</TableCell>
                  <TableCell className="font-mono text-xs">{dia(c.original, "(sem o dia)")}</TableCell>
                  <TableCell className="font-mono text-xs font-semibold">{dia(c.atual, "retirar o dia")}</TableCell>
                  <TableCell className="text-xs">
                    {c.motivo ?? "—"}
                    <span className="text-muted-foreground block">
                      {c.porNome ?? "—"} · {formatarDataHora(c.em)}
                    </span>
                  </TableCell>
                  <TableCell className="text-xs">
                    <div className="grid gap-1">
                      {c.situacao === "lancado" ? (
                        <Badge variant="outline">lançado</Badge>
                      ) : c.situacao === "mudou" ? (
                        <Badge variant="warning">mudou depois de lançado</Badge>
                      ) : (
                        <Badge variant="secondary">a lançar</Badge>
                      )}
                      {c.lancadoEm && (
                        <span className="text-muted-foreground">
                          {c.lancadoPor ?? "—"} · {formatarDataHora(c.lancadoEm)}
                        </span>
                      )}
                      <MarcarLancamento remessaId={id} registroId={c.registroId} data={c.data} lancado={c.situacao === "lancado"} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  )
}
