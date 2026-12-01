import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ArrowRight, Plus } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { FormularioDaPagina } from "@/components/pessoal/formulario-da-pagina"
import { SemRegistros } from "@/components/pessoal/sem-registros"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { listarPeriodosEmendas } from "@/lib/db/ponto-emendas"

import { PeriodoForm } from "./forms"

export const metadata: Metadata = { title: "Emendas de feriado — Confluir" }

const dataBR = (d: string) => d.split("-").reverse().join("/")

/**
 * EMENDAS DE FERIADO (01/12/2026): os períodos de compensação (em geral o
 * ano). Cada um tem as emendas (folgas compensadas), os abonos concedidos e a
 * conta dos minutos a mais por dia de cada funcionário.
 */
export default async function EmendasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requirePermissao("pessoal_gestao")
  const sp = await searchParams
  const { disponivel, periodos } = await listarPeriodosEmendas()
  const hoje = hojeSP()
  // O próximo ano, se ainda não há período para ele.
  const anoSeguinte = String(Number(hoje.slice(0, 4)) + 1)
  const temSeguinte = periodos.some((p) => p.inicio.startsWith(anoSeguinte))
  const sugestao = temSeguinte
    ? { nome: `Emendas de ${hoje.slice(0, 4)}`, inicio: `${hoje.slice(0, 4)}-01-01`, fim: `${hoje.slice(0, 4)}-12-31` }
    : { nome: `Emendas de ${anoSeguinte}`, inicio: `${anoSeguinte}-01-01`, fim: `${anoSeguinte}-12-31` }

  return (
    <>
      <RotuloTrilha valores={{ emendas: "Emendas de feriado" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/ponto">
            <ArrowLeft />
            Controle de ponto
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Emendas de feriado</h1>
            <p className="text-muted-foreground mt-1 max-w-3xl text-sm">
              O dia útil entre um feriado (ou abono) e o fim de semana vira folga, e cada funcionário compensa as horas dele em alguns minutos a
              mais por dia ao longo do período. O cálculo desconta as férias, as próprias emendas e os dias não úteis. No ponto, o dia de
              emenda entra como &quot;Compensado&quot; e não vira falta.
            </p>
          </div>
          {disponivel && sp.novo !== "1" && (
            <Button asChild>
              <Link href="/painel/pessoal/ponto/emendas?novo=1" scroll={false}>
                <Plus />
                Novo período
              </Link>
            </Button>
          )}
        </div>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>As emendas ainda não estão ligadas nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {sp.excluido === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Período excluído.</AlertDescription>
        </Alert>
      )}

      {disponivel && sp.novo === "1" && (
        <FormularioDaPagina titulo="Novo período de emendas" fecharHref="/painel/pessoal/ponto/emendas">
          <PeriodoForm sugestao={sugestao} />
        </FormularioDaPagina>
      )}

      {disponivel && periodos.length === 0 && sp.novo !== "1" && <SemRegistros>Nenhum período de emendas cadastrado.</SemRegistros>}

      <div className="grid gap-3">
        {periodos.map((p) => {
          const emendas = p.dias.filter((d) => d.tipo === "emenda").length
          const abonos = p.dias.length - emendas
          const vigente = p.inicio <= hoje && p.fim >= hoje
          return (
            <Link key={p.id} href={`/painel/pessoal/ponto/emendas/${p.id}`} className="group block">
              <Card className="group-hover:border-primary transition-colors">
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div>
                    <p className="flex items-center gap-2 font-medium">
                      {p.nome}
                      {vigente && <Badge variant="success">vigente</Badge>}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {dataBR(p.inicio)} a {dataBR(p.fim)} · {emendas} emenda(s){abonos ? ` · ${abonos} abono(s)` : ""} · férias: {p.diasFerias} dias
                    </p>
                  </div>
                  <span className="text-primary inline-flex items-center gap-1 text-sm">
                    Abrir <ArrowRight className="size-4" />
                  </span>
                </CardContent>
              </Card>
            </Link>
          )
        })}
      </div>
    </>
  )
}
