import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Download, Filter, TrendingUp } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { rotuloMes } from "@/components/graficos/base"
import { AvisoSemHomologacao, ResumoPolitico } from "@/components/juridico/resumo-politico"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { painelPolitico } from "@/lib/db/juridico-painel"
import { formatarMoeda } from "@/lib/formato"
import { lerPeriodo, type Alerta } from "@/lib/juridico-painel"
import { podeAcessar } from "@/lib/permissoes"

export const metadata: Metadata = { title: "Painel político — Confluir" }

const BASE = "/painel/juridico/politico"
const decimal = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 })

export default async function PainelPoliticoPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sessao = await requirePermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const p = await searchParams
  const hoje = hojeSP()
  const periodo = lerPeriodo(p, hoje)
  const fontes = (await listarFontesPagadoras()).map((f) => ({ id: f.id, nome: f.nome_fantasia ?? f.nome_razao ?? "Sem nome" }))
  const empregador = fontes.find((f) => f.id === p.empregador) ?? null
  const { painel, alertas, nomes, ultima } = await painelPolitico(periodo, empregador?.id ?? null)
  const veEmpregador = podeAcessar(sessao.permissoes, "empregadores")

  const url = (q: Record<string, string>) => `${BASE}?${new URLSearchParams(q)}`
  const filtros = { de: periodo.de, ate: periodo.ate, ...(empregador ? { empregador: empregador.id } : {}) }

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/juridico">
            <ArrowLeft />
            Jurídico
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CabecalhoPagina titulo="Painel político">
            {empregador ? `${empregador.nome}: ` : ""}
            {rotuloMes(`${periodo.de}-01`)} a {rotuloMes(`${periodo.ate}-01`)}
          </CabecalhoPagina>
          <Button variant="outline" asChild>
            <Link href={`${BASE}/exportar?${new URLSearchParams(filtros)}`} prefetch={false}>
              <Download />
              Exportar CSV
            </Link>
          </Button>
        </div>
      </div>

      <form className="flex flex-wrap items-end gap-3" action={BASE}>
        <div className="grid gap-1.5">
          <Label htmlFor="de">De</Label>
          <Input id="de" name="de" type="month" defaultValue={periodo.de} max={hoje.slice(0, 7)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ate">Até</Label>
          <Input id="ate" name="ate" type="month" defaultValue={periodo.ate} max={hoje.slice(0, 7)} />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor="empregador">Empregador</Label>
          <SelectNativo id="empregador" name="empregador" defaultValue={empregador?.id ?? ""} className="max-w-64">
            <option value="">Todos</option>
            {fontes.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <Button type="submit" variant="outline">
          <Filter />
          Filtrar
        </Button>
      </form>

      <AvisoSemHomologacao ultima={ultima} href={(p) => url({ ...filtros, ...p })} />

      {alertas.length > 0 && <Aumentos alertas={alertas} nomes={nomes} link={(id) => url({ ...filtros, empregador: id })} />}

      <ResumoPolitico painel={painel} linkEncaminhamentos />

      {!empregador && painel.porEmpregador.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Por empregador</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Empregador</TableHead>
                    <TableHead className="text-right">Rescisões</TableHead>
                    <TableHead className="text-right">Sem justa causa</TableHead>
                    <TableHead className="text-right">Irregularidades</TableHead>
                    <TableHead className="text-right">Faltou pagar</TableHead>
                    <TableHead className="text-right">Saídas de filiados</TableHead>
                    <TableHead className="text-right">Encaminhamentos</TableHead>
                    <TableHead className="text-right">Processos</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {painel.porEmpregador.map(({ empregadorId, resumo: r }) => (
                    <TableRow key={empregadorId ?? "sem"}>
                      <TableCell>
                        {empregadorId ? (
                          <>
                            <Link href={url({ ...filtros, empregador: empregadorId })} className="font-medium hover:underline">
                              {nomes.get(empregadorId) ?? "Sem nome"}
                            </Link>
                            {veEmpregador && (
                              <Link
                                href={`/painel/representacao/empregadores/${empregadorId}?aba=juridico`}
                                className="text-muted-foreground block text-xs underline"
                              >
                                página do empregador
                              </Link>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">Não informado</span>
                        )}
                      </TableCell>
                      <Numero v={r.rescisoes} />
                      <Numero v={r.semJustaCausa} />
                      <Numero v={r.irregularidades} />
                      <TableCell className="text-right tabular-nums">{r.faltouPagar ? formatarMoeda(r.faltouPagar) : "—"}</TableCell>
                      <Numero v={r.saidas} />
                      <Numero v={r.encaminhamentos} />
                      <Numero v={r.processos} />
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      )}
    </>
  )
}

function Numero({ v }: { v: number }) {
  return <TableCell className="text-right tabular-nums">{v ? v.toLocaleString("pt-BR") : "—"}</TableCell>
}

function Aumentos({ alertas, nomes, link }: { alertas: Alerta[]; nomes: Map<string, string>; link: (id: string) => string }) {
  const { de, ate } = alertas[0]
  return (
    <Alert variant="warning">
      <TrendingUp />
      <AlertDescription>
        <p className="font-medium">
          Aumento de rescisões entre {rotuloMes(`${de}-01`)} e {rotuloMes(`${ate}-01`)}
        </p>
        <ul className="mt-1 grid gap-0.5">
          {alertas.map((a) => (
            <li key={a.empregadorId}>
              <Link href={link(a.empregadorId)} className="underline">
                {nomes.get(a.empregadorId) ?? "Sem nome"}
              </Link>
              : {a.recentes} em três meses.{" "}
              {a.media > 0 ? `Nos 12 meses anteriores, a média foi de ${decimal(a.media)} a cada três meses.` : "Nenhuma nos 12 meses anteriores."}
            </li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  )
}
