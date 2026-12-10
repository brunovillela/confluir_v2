import Link from "next/link"
import { CalendarClock, Plus } from "lucide-react"

import { FormularioDaPagina, urlSem } from "@/components/pessoal/formulario-da-pagina"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { hojeSP } from "@/lib/db/comum"
import { competenciasComAcerto, configAcerto, type listarAcertos } from "@/lib/db/ponto-acertos"
import type { FaixasHE } from "@/lib/faixas-he"
import { hhmm } from "@/lib/horas"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { acertosRecorrentesPendentes, motivoAcerto, ROTULO_ALCANCE, ROTULO_FAIXAS_ACERTO, rotuloMesAcerto } from "@/lib/ponto-acertos"

import { ConfigAcertoForm } from "./forms"

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]

/**
 * Aba "Acertos do banco" do Controle de ponto (27/11/2026): os marcos de
 * acerto lançados, o lembrete do acerto recorrente e a configuração dele.
 */
export async function AbaAcertos({
  sp,
  lista,
  faixas,
}: {
  sp: Record<string, string | undefined>
  lista: Awaited<ReturnType<typeof listarAcertos>>
  faixas: FaixasHE
}) {
  const [config, lancados] = await Promise.all([configAcerto(), competenciasComAcerto()])
  const pendentes = acertosRecorrentesPendentes(config.meses, lancados, hojeSP())
  const rotulos = { f1: faixas["70"], f2: faixas["100"] }

  if (!lista.disponivel) {
    return (
      <Alert>
        <AlertDescription>Os acertos do banco de horas ainda não estão ligados nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="grid gap-4">
      {sp.desfeito === "1" && (
        <Alert variant={sp.avisos ? "warning" : "success"}>
          <AlertDescription>{sp.avisos ? `Acerto desfeito. ${sp.avisos}` : "Acerto desfeito. As remessas seguintes foram recalculadas."}</AlertDescription>
        </Alert>
      )}
      {pendentes.map((c) => (
        <Alert key={c} variant="warning">
          <AlertDescription>
            Acerto recorrente de {rotuloMesAcerto(c)} ainda não lançado.{" "}
            <Link href={`/painel/pessoal/ponto/acertos/novo?competencia=${c}`} className="underline">
              Lançar agora
            </Link>
          </AlertDescription>
        </Alert>
      ))}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground text-sm">
          Meses em que o banco de horas foi zerado, de uma pessoa, de algumas ou de todas. A remessa seguinte começa do zero.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/painel/pessoal/ponto?aba=acertos&recorrente=1" scroll={false}>
              <CalendarClock />
              Acerto recorrente
              <span className="text-muted-foreground text-xs font-normal">
                {config.meses.length ? config.meses.map((m) => MESES[m - 1]).join(", ") : "nenhum"}
              </span>
            </Link>
          </Button>
          <Button asChild>
            <Link href="/painel/pessoal/ponto/acertos/novo">
              <Plus />
              Novo acerto
            </Link>
          </Button>
        </div>
      </div>

      {sp.recorrente === "1" && (
        <FormularioDaPagina
          titulo="Acerto recorrente"
          descricao="Se o acordo coletivo fixa meses de zeramento do banco, marque-os: a caixa de entrada lembra de lançar."
          fecharHref={urlSem("/painel/pessoal/ponto", sp, "recorrente")}
        >
          <ConfigAcertoForm meses={config.meses} faixas={config.faixas} motivo={config.motivo} rotulos={rotulos} />
        </FormularioDaPagina>
      )}

      {lista.acertos.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhum acerto lançado.</p>
      ) : (
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mês</TableHead>
                  <TableHead>Alcance</TableHead>
                  <TableHead>Motivo</TableHead>
                  <TableHead>Zera</TableHead>
                  <TableHead className="text-right">A favor</TableHead>
                  <TableHead className="text-right">A descontar</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {lista.acertos.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell>
                      <Link href={`/painel/pessoal/ponto/acertos/${a.id}`} className="font-medium hover:underline">
                        {MESES[Number(a.competencia.slice(5, 7)) - 1]}/{a.competencia.slice(0, 4)}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {ROTULO_ALCANCE[a.alcance]} · {a.pessoas} pessoa(s)
                    </TableCell>
                    <TableCell className="whitespace-normal">{motivoAcerto(a.motivo)?.rotulo}</TableCell>
                    <TableCell className="whitespace-normal">{ROTULO_FAIXAS_ACERTO[a.faixas]}</TableCell>
                    <TableCell className="text-right tabular-nums">{hhmm(a.positivo)}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.negativo < 0 ? hhmm(-a.negativo) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

    </div>
  )
}
