import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { carregarBasePonto } from "@/lib/db/ponto-analise"
import { indicadoresOperacao } from "@/lib/db/ponto-operacao"
import { filtroDaUrl } from "@/lib/db/ponto-relatorio-geral"
import { percentualNaoAutorizada, type HeEmGrupos } from "@/lib/ponto-operacao"
import { rotuloMesCurto } from "@/lib/ponto-relatorio-geral"

export const metadata: Metadata = { title: "Operação do ponto — Confluir" }
export const maxDuration = 300

const SELECT = "border-input bg-background text-foreground h-9 rounded-md border px-3 text-sm shadow-xs [color-scheme:light] dark:[color-scheme:dark]"

const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, "0")}`

function CelulasHe({ he }: { he: HeEmGrupos }) {
  const p = percentualNaoAutorizada(he)
  return (
    <>
      <TableCell className="text-right tabular-nums">{hm(he.antesMin)}</TableCell>
      <TableCell className="text-right tabular-nums">{hm(he.depoisMin)}</TableCell>
      <TableCell className={`text-right tabular-nums ${he.naoMin ? "text-warning-fg" : ""}`}>
        {hm(he.naoMin)}
        {p !== null && he.naoMin > 0 && <span className="text-muted-foreground ml-1 text-xs">({p}%)</span>}
      </TableCell>
    </>
  )
}

const CabecalhoHe = () => (
  <>
    <TableHead className="text-right">HE autorizada antes</TableHead>
    <TableHead className="text-right">Autorizada depois</TableHead>
    <TableHead className="text-right">Não autorizada</TableHead>
  </>
)

/**
 * OPERAÇÃO DO PONTO (Onda 5 — 29/11/2026): hora extra em três grupos,
 * ajustes feitos à mão, motivos das justificativas e contestações do espelho,
 * por mês, departamento e pessoa.
 */
export default async function OperacaoPontoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermissao("pessoal_gestao")
  const sp = await searchParams
  const base = await carregarBasePonto({ jornada: false })
  const comps = base.registros.map((r) => r.competencia).sort()
  const filtro = filtroDaUrl(sp, comps[comps.length - 1] ?? null)
  const ind = await indicadoresOperacao(filtro.de, filtro.ate, filtro.departamento, base)
  const pNao = percentualNaoAutorizada(ind.he)

  return (
    <>
      <RotuloTrilha valores={{ operacao: "Operação" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto">
            <ArrowLeft />
            Controle de ponto
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Operação do ponto</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Hora extra autorizada antes (autorização prévia), depois (justificativa aprovada) ou não autorizada; ajustes feitos à mão; o que os
          funcionários justificam e contestam. Só entram os espelhos com as marcações dia a dia ({ind.registrosComBase} de {ind.registros} no
          período).
        </p>
      </div>

      <form className="flex flex-wrap items-end gap-2 text-sm">
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">De</span>
          <input type="month" name="de" defaultValue={filtro.de} className={SELECT} />
        </label>
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Até</span>
          <input type="month" name="ate" defaultValue={filtro.ate} className={SELECT} />
        </label>
        <label className="grid gap-1">
          <span className="text-muted-foreground text-xs">Departamento</span>
          <select name="departamento" defaultValue={filtro.departamento ?? ""} className={SELECT}>
            <option value="">Todos</option>
            {base.departamentos.map((d) => (
              <option key={d.chave} value={d.chave}>
                {d.nome}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" variant="outline">
          Filtrar
        </Button>
      </form>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador rotulo="HE autorizada antes" valor={hm(ind.he.antesMin)} />
        <TileIndicador rotulo="HE autorizada depois" valor={hm(ind.he.depoisMin)} nota="justificativa aprovada" />
        <TileIndicador rotulo="HE não autorizada" valor={hm(ind.he.naoMin)} nota={pNao !== null ? `${pNao}% da hora extra` : undefined} />
        <TileIndicador
          rotulo="Justificativas fora do prazo"
          valor={`${ind.justificativas.foraDoPrazo} de ${ind.justificativas.total}`}
          nota={`${ind.justificativas.recusadas} recusada(s) · ${ind.justificativas.aDecidir} a decidir`}
        />
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Mês a mês</CardTitle>
        </CardHeader>
        <CardContent>
          {ind.porMes.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhum registro no período.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Mês</TableHead>
                    <CabecalhoHe />
                    <TableHead className="text-right">Ajustes à mão</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {ind.porMes.map((m) => (
                    <TableRow key={m.competencia}>
                      <TableCell>{rotuloMesCurto(m.competencia)}</TableCell>
                      <CelulasHe he={m.he} />
                      <TableCell className="text-right tabular-nums">{m.ajustes}</TableCell>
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
          <CardTitle className="text-base">Por departamento</CardTitle>
          <CardDescription>Do que mais tem hora extra não autorizada para o que menos tem.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/50">
                  <TableHead>Departamento</TableHead>
                  <TableHead className="text-right">Pessoas</TableHead>
                  <CabecalhoHe />
                  <TableHead className="text-right">Ajustes à mão</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ind.porDepartamento.map((d) => (
                  <TableRow key={d.nome}>
                    <TableCell>{d.nome}</TableCell>
                    <TableCell className="text-right tabular-nums">{d.pessoas}</TableCell>
                    <CelulasHe he={d.he} />
                    <TableCell className="text-right tabular-nums">{d.ajustes}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Quem mais tem ajuste ou hora extra não autorizada</CardTitle>
            <CardDescription>Ajuste à mão repetido costuma ser batida esquecida (ou relógio com problema).</CardDescription>
          </CardHeader>
          <CardContent>
            {ind.ajustesPorPessoa.length === 0 ? (
              <p className="text-muted-foreground text-sm">Ninguém no período.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {ind.ajustesPorPessoa.map((p) => (
                  <li key={p.funcionarioId} className="flex justify-between gap-2 border-b pb-1 last:border-0">
                    <Link href={`/painel/pessoal/ponto/funcionario/${p.funcionarioId}`} className="hover:underline">
                      {p.nome} <span className="text-muted-foreground text-xs">· {p.departamento}</span>
                    </Link>
                    <span className="text-muted-foreground tabular-nums">
                      {p.ajustes} ajuste(s){p.naoMin ? ` · ${hm(p.naoMin)} não autorizada` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Motivos das justificativas</CardTitle>
            <CardDescription>
              Contestações do espelho no período: {ind.contestacoes.total} ({ind.contestacoes.aceitas} aceita(s), {ind.contestacoes.mantidas}{" "}
              mantida(s), {ind.contestacoes.abertas} sem resposta).
            </CardDescription>
          </CardHeader>
          <CardContent>
            {ind.motivos.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhuma justificativa no período.</p>
            ) : (
              <ul className="grid gap-1 text-sm">
                {ind.motivos.map((m) => (
                  <li key={m.chave} className="flex justify-between gap-2 border-b pb-1 last:border-0">
                    <span>{m.rotulo}</span>
                    <span className="text-muted-foreground tabular-nums">{m.total}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  )
}
