import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CalendarPlus, Gift, Pencil } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { FormularioDaPagina } from "@/components/pessoal/formulario-da-pagina"
import { SemRegistros } from "@/components/pessoal/sem-registros"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { cadastroFeriados } from "@/lib/db/feriados"
import { abonosSugeridos, compensacaoDoPeriodo, periodoEmendas, sugestoesDoPeriodo } from "@/lib/db/ponto-emendas"
import { rotuloDia } from "@/lib/ponto-ocorrencias"
import { rotuloMinutos } from "@/lib/ponto-emendas"

import { AdotarSugestoes, DiaForm, ExcluirPeriodo, PeriodoForm, RemoverDia } from "../forms"

export const metadata: Metadata = { title: "Período de emendas — Confluir" }

const dataBR = (d: string) => d.split("-").reverse().join("/")

/**
 * Um período de emendas (01/12/2026): os dias (emendas e abonos), as
 * sugestões de ponte ainda não lançadas e a compensação de cada funcionário.
 */
export default async function PeriodoEmendasPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requirePermissao("pessoal_gestao")
  const { id } = await params
  const sp = await searchParams
  const p = await periodoEmendas(id)
  if (!p) notFound()
  const [sugestoes, { linhas, grupos }, c, abonosCostume] = await Promise.all([
    sugestoesDoPeriodo(p),
    compensacaoDoPeriodo(p),
    cadastroFeriados(),
    abonosSugeridos(p),
  ])
  const linear = p.modo === "linear"
  const ROTULO_FERIADOS = { nacional: "nacionais", estadual: "estaduais", municipal: "municipais" } as const
  const feriadosTxt = p.feriados.length ? p.feriados.map((x) => ROTULO_FERIADOS[x]).join(", ") : "nenhum feriado"
  const nomeSede = new Map(c.sedes.map((s) => [s.id, s.nome]))
  const sedesDe = (ids: string[]) => ids.map((s) => nomeSede.get(s) ?? "?").join(", ")
  const base = `/painel/pessoal/ponto/emendas/${id}`

  const emendas = p.dias.filter((d) => d.tipo === "emenda")
  const abonos = p.dias.filter((d) => d.tipo === "abono")
  const ativos = linhas.filter((l) => l.ativo)
  const comMinutos = ativos.filter((l) => l.minutosPorDia > 0)
  const maior = Math.max(0, ...ativos.map((l) => l.minutosPorDia))
  const semJornada = ativos.filter((l) => l.jornadaPadrao).length

  return (
    <>
      <RotuloTrilha valores={{ emendas: "Emendas de feriado", [id]: p.nome }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto/emendas">
            <ArrowLeft />
            Emendas de feriado
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{p.nome}</h1>
            <p className="text-muted-foreground mt-1 text-sm">
              {dataBR(p.inicio)} a {dataBR(p.fim)} · {linear ? "linear por carga horária" : "por funcionário"} · feriados {feriadosTxt} · férias:{" "}
              {p.diasFerias} dias corridos
              {p.observacao && <span className="block">{p.observacao}</span>}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <Button variant="outline" asChild>
              <Link href={`${base}?editar=1`} scroll={false}>
                <Pencil />
                Editar período
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`${base}?dia=abono`} scroll={false}>
                <Gift />
                Lançar abono
              </Link>
            </Button>
            <Button asChild>
              <Link href={`${base}?dia=emenda`} scroll={false}>
                <CalendarPlus />
                Lançar emenda
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {sp.salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Período salvo.</AlertDescription>
        </Alert>
      )}
      {semJornada > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {semJornada} funcionário(s) sem jornada vinculada: a conta usa segunda a sexta, 8 h por dia. Vincule a jornada em Atribuições e SST →
            Jornadas para o cálculo sair exato.
          </AlertDescription>
        </Alert>
      )}

      {sp.editar === "1" && (
        <FormularioDaPagina titulo="Editar período" fecharHref={base}>
          <div className="grid gap-4">
            <PeriodoForm periodo={p} />
            <div className="border-t pt-3">
              <ExcluirPeriodo id={p.id} dias={p.dias.length} />
            </div>
          </div>
        </FormularioDaPagina>
      )}
      {(sp.dia === "emenda" || sp.dia === "abono") && (
        <FormularioDaPagina
          titulo={sp.dia === "abono" ? "Lançar abono" : "Lançar emenda"}
          descricao={
            sp.dia === "abono"
              ? "Abono: dia que a entidade concede sem ser feriado (véspera de Natal, de Ano-Novo…) e sem compensação. Não vira falta no ponto e pode criar emenda nos dias vizinhos."
              : "Emenda: folga que os funcionários compensam em minutos a mais por dia."
          }
          fecharHref={base}
        >
          <DiaForm
            key={sp.dia}
            emendaId={p.id}
            inicio={p.inicio}
            fim={p.fim}
            tipo={sp.dia === "abono" ? "abono" : "emenda"}
            sedes={c.sedes.map((s) => ({ id: s.id, nome: s.nome }))}
          />
        </FormularioDaPagina>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador rotulo="Emendas" valor={String(emendas.length)} nota={abonos.length ? `+ ${abonos.length} abono(s) concedido(s)` : "dias de folga a compensar"} />
        <TileIndicador
          rotulo="A compensar"
          valor={grupos[0]?.minutosEmendas ? rotuloMinutos(grupos[0].minutosEmendas) : "—"}
          nota={grupos[0] ? `jornada mais comum: ${grupos[0].carga}` : "sem funcionários no período"}
        />
        <TileIndicador rotulo="Maior compensação" valor={maior ? `+${maior} min/dia` : "—"} nota={`${comMinutos.length} de ${ativos.length} funcionário(s) ativo(s) compensam`} />
        <TileIndicador rotulo="Sugestões" valor={String(sugestoes.length)} nota="pontes de um dia ainda não lançadas" />
      </section>

      {abonosCostume.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Abonos de costume</CardTitle>
            <CardDescription>
              Dias que muitas entidades liberam sem serem feriado. Marque os que a entidade concede: viram abono (folga sem compensação),
              não viram falta no ponto e podem criar emenda nos dias vizinhos. Outro dia: <strong>Lançar abono</strong>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdotarSugestoes
              emendaId={p.id}
              tipo="abono"
              marcadas={false}
              sugestoes={abonosCostume.map((a) => ({ ...a, sedeIds: [], sedes: "", rotulo: rotuloDia(a.data) }))}
            />
          </CardContent>
        </Card>
      )}

      {sugestoes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sugestões de emenda</CardTitle>
            <CardDescription>
              Dias úteis entre um feriado (ou abono) e o fim de semana, pelos feriados {feriadosTxt} (os estaduais e municipais vêm do{" "}
              <Link href="/painel/pessoal/ponto/feriados" className="text-primary hover:underline">
                cadastro de Feriados
              </Link>
              ). Desmarque o que a entidade não vai liberar.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <AdotarSugestoes
              emendaId={p.id}
              sugestoes={sugestoes.map((s) => ({ ...s, rotulo: rotuloDia(s.data), sedes: sedesDe(s.sedeIds) }))}
            />
          </CardContent>
        </Card>
      )}

      {p.dias.length === 0 ? (
        <SemRegistros>Nenhuma emenda ou abono lançado neste período.</SemRegistros>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Emendas e abonos</CardTitle>
            <CardDescription>No ponto, a emenda entra como &quot;Compensado&quot; e o abono como &quot;Abono&quot;: nenhum dos dois vira falta.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Dia</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Sedes</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {p.dias.map((d) => (
                    <TableRow key={d.id}>
                      <TableCell className="font-medium whitespace-nowrap tabular-nums">{rotuloDia(d.data)}</TableCell>
                      <TableCell>{d.tipo === "emenda" ? <Badge variant="info">Emenda</Badge> : <Badge variant="outline">Abono</Badge>}</TableCell>
                      <TableCell className="text-sm">{d.motivo ?? "—"}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{d.sedeIds.length ? sedesDe(d.sedeIds) : "todas"}</TableCell>
                      <TableCell>
                        <RemoverDia id={d.id} emendaId={p.id} rotulo={rotuloDia(d.data)} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {linear && grupos.length > 0 && emendas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Compensação por carga horária</CardTitle>
            <CardDescription>
              Uma conta para cada jornada, no período inteiro, com os feriados {feriadosTxt} e {p.diasFerias} dias corridos de férias: todos
              da mesma carga compensam os mesmos minutos. Dias úteis líquidos = dias de trabalho − feriados − abonos − emendas − férias;
              minutos por dia = horas das emendas ÷ dias úteis líquidos, para cima.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Carga horária</TableHead>
                    <TableHead className="text-right">Funcionários</TableHead>
                    <TableHead className="text-right">Dias de trabalho</TableHead>
                    <TableHead className="text-right">Feriados</TableHead>
                    <TableHead className="text-right">Emendas</TableHead>
                    <TableHead className="text-right">Férias</TableHead>
                    <TableHead className="text-right">Dias úteis líquidos</TableHead>
                    <TableHead className="text-right">A compensar</TableHead>
                    <TableHead className="text-right">Por dia</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {grupos.map((g) => (
                    <TableRow key={g.carga}>
                      <TableCell className="font-medium">{g.carga}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.pessoas}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.diasDeTrabalho}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.feriados + g.abonos}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.emendas}</TableCell>
                      <TableCell className="text-right tabular-nums" title={`${g.feriasCorridos} dias corridos`}>
                        {g.feriasUteis}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{g.diasUteisLiquidos}</TableCell>
                      <TableCell className="text-right tabular-nums">{g.minutosEmendas ? rotuloMinutos(g.minutosEmendas) : "—"}</TableCell>
                      <TableCell className="text-right text-base font-semibold tabular-nums">{g.minutosPorDia ? `+${g.minutosPorDia} min` : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-muted-foreground mt-2 text-xs">Feriados inclui os abonos concedidos. Férias em dias úteis (passe o mouse para ver os corridos).</p>
          </CardContent>
        </Card>
      )}

      {linear && linhas.length > 0 && emendas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Funcionários</CardTitle>
            <CardDescription>A carga horária de cada um e quanto compensa por dia.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Funcionário</TableHead>
                    <TableHead>Carga horária</TableHead>
                    <TableHead className="hidden md:table-cell">Jornada</TableHead>
                    <TableHead className="text-right">Por dia</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.funcionarioId} className={l.ativo ? "" : "text-muted-foreground"}>
                      <TableCell className="font-medium">
                        {l.nome}
                        <span className="text-muted-foreground block text-xs font-normal">
                          {[l.departamento, !l.ativo && "desligado"].filter(Boolean).join(" · ")}
                        </span>
                      </TableCell>
                      <TableCell className="text-sm">{l.carga}</TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        {l.jornadaNome ?? <span className="text-warning-fg">padrão (seg–sex, 8 h)</span>}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{l.minutosPorDia ? `+${l.minutosPorDia} min` : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}

      {!linear && linhas.length > 0 && emendas.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Compensação por funcionário</CardTitle>
            <CardDescription>
              Dias úteis líquidos = dias de trabalho da jornada no período (dentro do vínculo) − feriados − abonos − emendas − férias. Minutos por
              dia = horas das emendas ÷ dias úteis líquidos, arredondado para cima. Até 10 min por dia ficam na tolerância do ponto e não aparecem
              como hora extra.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Funcionário</TableHead>
                    <TableHead className="hidden md:table-cell">Jornada</TableHead>
                    <TableHead className="text-right">Dias de trabalho</TableHead>
                    <TableHead className="text-right">Feriados</TableHead>
                    <TableHead className="text-right">Emendas</TableHead>
                    <TableHead className="text-right">Férias</TableHead>
                    <TableHead className="text-right">Dias úteis líquidos</TableHead>
                    <TableHead className="text-right">A compensar</TableHead>
                    <TableHead className="text-right">Por dia</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.funcionarioId} className={l.ativo ? "" : "text-muted-foreground"}>
                      <TableCell className="font-medium">
                        {l.nome}
                        <span className="text-muted-foreground block text-xs font-normal">
                          {[l.departamento, l.sede, !l.ativo && "desligado", l.de && l.de !== p.inicio && `desde ${dataBR(l.de)}`, l.ate && l.ate !== p.fim && `até ${dataBR(l.ate)}`]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-sm md:table-cell">
                        {l.jornadaNome ?? <span className="text-warning-fg">padrão (seg–sex, 8 h)</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{l.diasDeTrabalho}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.feriados + l.abonos}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.emendas}</TableCell>
                      <TableCell className="text-right tabular-nums" title={`${l.feriasCorridos} dias corridos`}>
                        {l.feriasUteis}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{l.diasUteisLiquidos}</TableCell>
                      <TableCell className="text-right tabular-nums">{l.minutosEmendas ? rotuloMinutos(l.minutosEmendas) : "—"}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{l.minutosPorDia ? `+${l.minutosPorDia} min` : "—"}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <p className="text-muted-foreground mt-2 text-xs">
              Feriados inclui os abonos concedidos. Férias em dias úteis: os dias corridos proporcionais ao vínculo no período, convertidos pela
              proporção de dias úteis da pessoa (passe o mouse para ver os corridos).
            </p>
          </CardContent>
        </Card>
      )}
    </>
  )
}
