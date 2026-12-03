import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { listarCriancas, regrasDaCreche } from "@/lib/db/congressos-entidades"
import { formatarData } from "@/lib/formato"

import { SituacaoCrianca } from "../../entidades-componentes"

export const metadata: Metadata = { title: "Creche — Confluir" }

/** Creche: as crianças inscritas pelos responsáveis, com cuidados e quem pode buscar. Dado de saúde: só a gestão vê. */
export default async function CrechePage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const [criancas, r] = [await listarCriancas(c), regrasDaCreche(c)]
  const base = `/painel/representacao/congressos/${id}`
  const ocupadas = criancas.filter((x) => x.situacao !== "lista_espera").length
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, creche: "Creche" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Creche</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            {ocupadas} criança(s){r.vagas ? ` de ${r.vagas} vaga(s)` : ""} · de {r.minima} a {r.maxima} anos · a inscrição é feita pelo link pessoal do responsável.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`${base}?aba=participantes`}>Participantes</Link>
        </Button>
      </div>
      {!r.ha && (
        <Alert>
          <AlertDescription>A creche está desligada na configuração (Programa e grupos).</AlertDescription>
        </Alert>
      )}
      {criancas.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhuma criança inscrita.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Criança</TableHead>
                <TableHead>Responsável</TableHead>
                <TableHead>Cuidados</TableHead>
                <TableHead>Também busca</TableHead>
                <TableHead>Situação</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {criancas.map((x) => (
                <TableRow key={x.id}>
                  <TableCell>
                    <div className="font-medium">{x.nome}</div>
                    <div className="text-muted-foreground text-xs">
                      {x.idade} ano(s) · nasc. {formatarData(x.nascimento)}
                    </div>
                  </TableCell>
                  <TableCell>{x.responsavel}</TableCell>
                  <TableCell className="max-w-64 text-sm whitespace-pre-wrap">{x.cuidados ?? "—"}</TableCell>
                  <TableCell className="text-sm">{x.autorizados ?? "—"}</TableCell>
                  <TableCell>
                    <SituacaoCrianca congressoId={id} id={x.id} situacao={x.situacao} />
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
