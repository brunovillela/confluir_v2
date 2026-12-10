import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Users } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { AbrirFormulario } from "@/components/abrir-formulario"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { listarMandatos } from "@/lib/db/diretoria"
import { formatarData } from "@/lib/formato"

import { AbasDiretoria } from "./abas-diretoria"
import { MandatoForm } from "./diretoria-forms"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Diretoria — Confluir" }

export default async function DiretoriaPage() {
  const sessao = await requirePermissao("diretoria_mandatos", ["configuracoes"])
  // A aba de diárias só aparece para quem tem a permissão dela.
  const veDiarias =
    sessao.permissoes["diretoria_diarias"] === true ||
    sessao.permissoes["configuracoes"] === true
  const mandatos = await listarMandatos()

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/institucional">
            <ArrowLeft />
            Institucional
          </Link>
        </Button>
      </div>
      <CabecalhoPagina titulo="Diretoria">
        Mandatos e integrantes — os signatários de ofícios saem do mandato vigente
      </CabecalhoPagina>
      <AbasDiretoria atual="mandatos" comDiarias={veDiarias} />

      <Card>
        <CardContent className="pt-6">
          <AbrirFormulario
            rotulo="Novo mandato"
            icone="novo"
            resumo={<p className="text-muted-foreground text-sm">Cadastre o mandato e depois os integrantes na página dele.</p>}
          >
            <MandatoForm />
          </AbrirFormulario>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {mandatos.length === 0 ? (
            <EstadoVazio>
              <Users className="mx-auto mb-2 size-5" />
              Nenhum mandato cadastrado. Crie o mandato vigente acima.
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Mandato</TableHead>
                  <TableHead>Período</TableHead>
                  <TableHead>Integrantes</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mandatos.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <Link
                        href={`/painel/institucional/diretoria/${m.id}`}
                        className="text-primary font-medium hover:underline"
                      >
                        {m.mandato ?? "(sem nome)"}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {m.dataInicio ? formatarData(m.dataInicio) : "?"}
                      {" – "}
                      {m.dataTermino ? formatarData(m.dataTermino) : "?"}
                    </TableCell>
                    <TableCell className="tabular-nums text-sm">
                      {m.integrantes}
                    </TableCell>
                    <TableCell>
                      {m.vigente ? (
                        <Badge variant="success">
                          Vigente
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground">
                          —
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  )
}
