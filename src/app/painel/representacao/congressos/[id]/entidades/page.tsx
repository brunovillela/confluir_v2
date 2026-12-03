import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileDown } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { ROTULO_TAXA } from "@/lib/congressos/entidades"
import { obterCongresso } from "@/lib/db/congressos"
import { regrasDasEntidades, resumoDasEntidades } from "@/lib/db/congressos-entidades"
import { formatarData, formatarDataHora } from "@/lib/formato"

import { LinkDaEntidade, PagamentoTaxa } from "../../entidades-componentes"

export const metadata: Metadata = { title: "Entidades — Confluir" }

const ASSINATURA: Record<string, { texto: string; variante: "success" | "destructive" | "outline" | "secondary" }> = {
  nao_exigida: { texto: "Não exigida", variante: "outline" },
  pendente: { texto: "Falta assinar", variante: "secondary" },
  valida: { texto: "Assinada", variante: "success" },
  desatualizada: { texto: "Lista mudou: assinar de novo", variante: "destructive" },
}
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

/** Entidades: link para indicar a delegação, assinatura do representante legal e taxa ou rateio. */
export default async function EntidadesPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const [lista, regras] = [await resumoDasEntidades(c), regrasDasEntidades(c)]
  const base = `/painel/representacao/congressos/${id}`
  const totalDevido = lista.reduce((s, l) => s + (l.taxa?.devido ?? 0), 0)
  const totalPago = lista.reduce((s, l) => s + (l.taxa?.pagoEm ? (l.taxa.pago ?? l.taxa.devido) : 0), 0)
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, entidades: "Entidades" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Entidades</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Cada entidade recebe um link para indicar a sua delegação dentro das vagas
            {regras.documento === "ficha_assinada" ? ", e o representante legal assina a indicação" : ""}.
            {regras.taxa !== "nenhuma" ? ` Taxa ${regras.taxa === "pessoa" ? "por pessoa" : "em rateio"}: ${brl(totalPago)} pagos de ${brl(totalDevido)}.` : ""}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`${base}?aba=delegacao`}>Delegações</Link>
        </Button>
      </div>
      {lista.length === 0 ? (
        <p className="text-muted-foreground text-sm">Cadastre as bases ou entidades na aba Delegações.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Entidade</TableHead>
                <TableHead className="text-right">Indicados</TableHead>
                <TableHead>Assinatura</TableHead>
                {regras.taxa !== "nenhuma" && <TableHead>Taxa</TableHead>}
                <TableHead>Link</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {lista.map((l) => (
                <TableRow key={l.entidade.id}>
                  <TableCell>
                    <div className="font-medium">{l.entidade.nome}</div>
                    {l.explicacao && <div className="text-muted-foreground text-xs">{l.explicacao}</div>}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {l.delegados}
                    {l.vagas !== null ? ` / ${l.vagas}` : ""}
                    <div className="text-muted-foreground text-xs">delegado(s)</div>
                    {l.indicados > l.delegados ? <div className="text-muted-foreground text-xs">{l.indicados} no total</div> : null}
                    {l.aguardando ? <div className="text-muted-foreground text-xs">{l.aguardando} aguardando</div> : null}
                  </TableCell>
                  <TableCell>
                    <Badge variant={ASSINATURA[l.assinatura].variante}>{ASSINATURA[l.assinatura].texto}</Badge>
                    {l.entidade.assinadaEm && (
                      <div className="text-muted-foreground mt-1 text-xs">
                        {l.entidade.representanteNome} · {formatarDataHora(l.entidade.assinadaEm)}
                        <Link href={`${base}/entidades/${l.entidade.id}/ficha`} target="_blank" className="ml-1 inline-flex items-center gap-0.5 underline underline-offset-2">
                          <FileDown className="size-3" />
                          ficha
                        </Link>
                      </div>
                    )}
                  </TableCell>
                  {regras.taxa !== "nenhuma" && (
                    <TableCell>
                      {l.taxa ? (
                        <div className="grid gap-1">
                          <div className="text-sm">
                            {brl(l.taxa.devido)} ·{" "}
                            <Badge variant={l.taxa.situacao === "paga" ? "success" : l.taxa.situacao === "pendente" ? "secondary" : "outline"}>{ROTULO_TAXA[l.taxa.situacao]}</Badge>
                          </div>
                          {l.taxa.pagoEm && (
                            <div className="text-muted-foreground text-xs">
                              {formatarData(l.taxa.pagoEm)}
                              {l.taxa.pago !== null ? ` · ${brl(l.taxa.pago)}` : ""}
                              {l.entidade.taxaObs ? ` · ${l.entidade.taxaObs}` : ""}
                            </div>
                          )}
                          {l.taxa.situacao !== "isenta" && <PagamentoTaxa congressoId={id} unidadeId={l.entidade.id} devido={l.taxa.devido} pagoEm={l.taxa.pagoEm} pago={l.taxa.pago} />}
                        </div>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  )}
                  <TableCell>
                    <LinkDaEntidade congressoId={id} unidadeId={l.entidade.id} geradoEm={l.entidade.linkGeradoEm} />
                    {l.entidade.linkGeradoEm && <div className="text-muted-foreground mt-1 text-xs">Gerado em {formatarDataHora(l.entidade.linkGeradoEm)}</div>}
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
