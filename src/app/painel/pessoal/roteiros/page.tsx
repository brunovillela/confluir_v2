import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, UserPlus } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { avisosExperiencia, itensDaEntidade, listarRoteiros, type RoteiroResumo } from "@/lib/db/pessoal-roteiro"
import { MANUAIS_PADRAO, ROTULO_TIPO } from "@/lib/pessoal-roteiro"

import { ExperienciaForm, ItensEntidadeForm } from "./forms"

export const metadata: Metadata = { title: "Admissões e desligamentos — Confluir" }

const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/")

function Linhas({ lista, abertos }: { lista: RoteiroResumo[]; abertos: boolean }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow className="bg-muted/50">
            <TableHead>Funcionário</TableHead>
            <TableHead>Roteiro</TableHead>
            <TableHead>Data</TableHead>
            <TableHead className="text-right">{abertos ? "Andamento" : "Concluído em"}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {lista.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <Link href={`/painel/pessoal/roteiros/${r.id}`} className="font-medium hover:underline">
                  {r.nome}
                </Link>
                {r.cargo && <span className="text-muted-foreground text-xs"> · {r.cargo}</span>}
              </TableCell>
              <TableCell>
                <Badge variant="outline">{ROTULO_TIPO[r.tipo]}</Badge>
              </TableCell>
              <TableCell className="text-sm">{br(r.dataReferencia)}</TableCell>
              <TableCell className="text-right text-sm tabular-nums">
                {abertos ? (
                  <span className={r.faltam ? "text-warning-fg" : "text-success-fg"}>
                    {r.total - r.faltam} de {r.total}
                    {r.faltam ? ` · ${r.faltam === 1 ? "falta 1" : `faltam ${r.faltam}`}` : " · pronto para concluir"}
                  </span>
                ) : (
                  br(r.concluidoEm ?? "")
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}

/**
 * ADMISSÕES E DESLIGAMENTOS (30/11/2026): os roteiros abertos, os avisos do
 * contrato de experiência e os itens próprios da entidade.
 */
export default async function RoteirosPage() {
  await requirePermissao("pessoal_gestao")
  const [r, exp, proprios] = await Promise.all([listarRoteiros(), avisosExperiencia(), itensDaEntidade()])

  return (
    <>
      <RotuloTrilha valores={{ roteiros: "Admissões e desligamentos" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
            <Link href="/painel/pessoal">
              <ArrowLeft />
              Pessoal
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Admissões e desligamentos</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            O roteiro de cada entrada e saída: o sistema confere sozinho o que está nos dados (ASO, jornada, relógio, plano de saúde, banco de
            horas, carro, patrimônio, acesso…) e você marca o resto. Para desligar, abra o funcionário e use &quot;Desligar&quot;.
          </p>
        </div>
        <Button asChild>
          <Link href="/painel/pessoal/roteiros/admitir">
            <UserPlus />
            Admitir funcionário
          </Link>
        </Button>
      </div>

      {!r.disponivel && (
        <Alert variant="warning">
          <AlertDescription>O roteiro ainda não está ligado nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}

      {exp.length > 0 && (
        <Card className="border-warning/40">
          <CardHeader>
            <CardTitle className="text-base">Contrato de experiência terminando</CardTitle>
            <CardDescription>Decida antes do fim: prorrogar, efetivar ou desligar.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {exp.map((a) => (
              <div key={`${a.vinculoId}-${a.etapa}`} className="grid gap-2 border-b pb-3 last:border-0 last:pb-0">
                <p className="text-sm">
                  <Link href={`/painel/pessoal/${a.funcionarioId}`} className="font-medium hover:underline">
                    {a.nome}
                  </Link>{" "}
                  — {a.etapa === "primeiro" ? "primeiro período" : "prorrogação"} termina em {br(a.fim)}{" "}
                  <span className={a.dias <= 3 ? "text-warning-fg" : "text-muted-foreground"}>
                    ({a.dias > 0 ? `em ${a.dias} dia(s)` : a.dias === 0 ? "hoje" : `há ${-a.dias} dia(s)`})
                  </span>
                </p>
                <ExperienciaForm vinculoId={a.vinculoId} etapa={a.etapa} dias1={a.dias1} />
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Em andamento ({r.abertos.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {r.abertos.length === 0 ? <p className="text-muted-foreground text-sm">Nenhum roteiro aberto.</p> : <Linhas lista={r.abertos} abertos />}
        </CardContent>
      </Card>

      {r.concluidos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Concluídos recentemente</CardTitle>
          </CardHeader>
          <CardContent>
            <Linhas lista={r.concluidos} abertos={false} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Itens da entidade</CardTitle>
          <CardDescription>
            Além da lista padrão ({MANUAIS_PADRAO.admissao.map((m) => m.titulo.toLowerCase()).join("; ")} — e o equivalente na saída), acrescente o
            que é próprio daqui. Vale para os roteiros abertos e os próximos.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 lg:grid-cols-2">
          <ItensEntidadeForm tipo="admissao" itens={proprios.admissao} />
          <ItensEntidadeForm tipo="desligamento" itens={proprios.desligamento} />
        </CardContent>
      </Card>
    </>
  )
}
