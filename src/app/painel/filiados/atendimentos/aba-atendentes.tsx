import Link from "next/link"
import { Users } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { SEM_ATENDENTE, type LinhaAtendente, type RelatorioAtendentes } from "@/lib/atendimentos-relatorio"
import { formatarData } from "@/lib/formato"
import { cn } from "@/lib/utils"

import { Indicador } from "./aba-portal"
import { FormFiltros, urlAtendimentos, type FiltrosAtendimento } from "./filtros"

function num(n: number): string {
  return n.toLocaleString("pt-BR")
}

/**
 * Aba "Por atendente": quantos atendimentos cada pessoa registrou no período,
 * a média por semana e o quadro semana a semana (mês a mês em períodos longos).
 */
export function AbaAtendentes({
  f,
  rel,
  verPortal,
}: {
  f: FiltrosAtendimento
  rel: RelatorioAtendentes
  /** A pessoa lê as solicitações do portal (mostra a coluna de respostas). */
  verPortal: boolean
}) {
  const comAtendente = rel.linhas.filter((l) => l.chave !== SEM_ATENDENTE && l.total > 0)
  const semAtendente = rel.linhas.find((l) => l.chave === SEM_ATENDENTE)
  const maiorFaixa = Math.max(1, ...rel.linhas.flatMap((l) => l.porFaixa))
  const linkLista = (l: LinhaAtendente) => urlAtendimentos({ ...f, aba: "registrados" }, { atendente: l.chave, ordem: "", busca: "" })

  return (
    <>
      <p className="text-muted-foreground text-xs">
        De {formatarData(rel.de)} a {formatarData(rel.ate)} ({num(rel.semanas)} semanas). A média por semana é o total dividido pelas semanas
        do período. Atendente é quem registrou o atendimento no prontuário.
      </p>

      <FormFiltros f={f} atendentes={[]} comBusca={false} />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Indicador rotulo="Atendimentos" valor={num(rel.total.total)} nota={`${num(rel.total.filiados)} filiados diferentes`} />
        <Indicador rotulo="Média por semana" valor={num(rel.total.mediaSemana)} nota="a equipe toda" />
        <Indicador
          rotulo="Atendentes"
          valor={String(comAtendente.length)}
          nota={comAtendente.length > 0 && rel.semanas > 0 ? `média de ${num(Math.round((comAtendente.reduce((s, l) => s + l.total, 0) / rel.semanas / comAtendente.length) * 10) / 10)} por pessoa/semana` : "nenhum no período"}
        />
        <Indicador
          rotulo="Feito pelo próprio filiado"
          valor={num(semAtendente?.total ?? 0)}
          nota="autoatendimento sem ninguém da equipe"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Por atendente</CardTitle>
        </CardHeader>
        <CardContent>
          {rel.linhas.length === 0 ? (
            <p className="text-muted-foreground flex items-center gap-2 py-8 text-sm">
              <Users className="size-4" />
              Nenhum atendimento no período.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Atendente</TableHead>
                  <TableHead className="text-right">Atendimentos</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Autoatend.</TableHead>
                  <TableHead className="text-right">Filiados</TableHead>
                  <TableHead className="text-right">Média/semana</TableHead>
                  <TableHead className="hidden text-right lg:table-cell">Dias com atendimento</TableHead>
                  <TableHead className="hidden lg:table-cell">Melhor semana</TableHead>
                  <TableHead className="hidden md:table-cell">Último</TableHead>
                  {verPortal && <TableHead className="text-right">Respostas no portal</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rel.linhas.map((l) => (
                  <TableRow key={l.chave} className={l.chave === SEM_ATENDENTE ? "text-muted-foreground" : undefined}>
                    <TableCell className="font-medium">
                      {l.total > 0 ? (
                        <Link href={linkLista(l)} className="underline-offset-4 hover:underline">
                          {l.nome}
                        </Link>
                      ) : (
                        l.nome
                      )}
                    </TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{num(l.total)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">{num(l.porCategoria.autoatendimento)}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(l.filiados)}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{num(l.mediaSemana)}</TableCell>
                    <TableCell className="hidden text-right tabular-nums lg:table-cell">{num(l.diasComAtendimento)}</TableCell>
                    <TableCell className="hidden whitespace-nowrap lg:table-cell">
                      {l.melhorSemana ? `${num(l.melhorSemana.total)} em ${formatarData(l.melhorSemana.inicio)}` : "—"}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap md:table-cell">{l.ultimo ? formatarData(l.ultimo) : "—"}</TableCell>
                    {verPortal && <TableCell className="text-right tabular-nums">{num(l.respostasPortal)}</TableCell>}
                  </TableRow>
                ))}
                <TableRow className="bg-muted/40 font-medium">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{num(rel.total.total)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums md:table-cell">{num(rel.total.porCategoria.autoatendimento)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(rel.total.filiados)}</TableCell>
                  <TableCell className="text-right tabular-nums">{num(rel.total.mediaSemana)}</TableCell>
                  <TableCell className="hidden text-right tabular-nums lg:table-cell">{num(rel.total.diasComAtendimento)}</TableCell>
                  <TableCell className="hidden lg:table-cell" />
                  <TableCell className="hidden md:table-cell">{rel.total.ultimo ? formatarData(rel.total.ultimo) : "—"}</TableCell>
                  {verPortal && <TableCell className="text-right tabular-nums">{num(rel.total.respostasPortal)}</TableCell>}
                </TableRow>
              </TableBody>
            </Table>
          )}
          <p className="text-muted-foreground mt-3 text-xs">
            &quot;Atendimentos&quot; soma os dois tipos; a coluna Autoatend. mostra quantos deles foram autoatendimento.
            {verPortal && " Respostas no portal são as mensagens escritas às solicitações dos filiados, contadas à parte."}
          </p>
        </CardContent>
      </Card>

      {rel.linhas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{rel.granularidade === "semana" ? "Semana a semana" : "Mês a mês"}</CardTitle>
            <p className="text-muted-foreground text-xs">
              {rel.granularidade === "semana"
                ? "Cada coluna é uma semana, de segunda a domingo, pela data da segunda-feira."
                : "Períodos acima de 16 semanas aparecem por mês."}
            </p>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="bg-background sticky left-0">Atendente</TableHead>
                  {rel.faixas.map((x) => (
                    <TableHead key={x.inicio} className="text-right text-xs whitespace-nowrap" title={`${formatarData(x.inicio)} a ${formatarData(x.fim)}`}>
                      {x.rotulo}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...rel.linhas, rel.total].map((l) => (
                  <TableRow key={l.chave} className={l.chave === "total" ? "bg-muted/40 font-medium" : undefined}>
                    <TableCell className="bg-background sticky left-0 max-w-48 truncate">{l.nome}</TableCell>
                    {l.porFaixa.map((n, i) => (
                      <TableCell
                        key={rel.faixas[i].inicio}
                        className={cn("text-right tabular-nums", n === 0 && "text-muted-foreground/50")}
                        style={l.chave !== "total" && n > 0 ? { backgroundColor: `color-mix(in oklab, var(--primary) ${Math.round((n / maiorFaixa) * 25) + 6}%, transparent)` } : undefined}
                      >
                        {n}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </>
  )
}
