import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink } from "lucide-react"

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
import { CartaoEditavel } from "@/components/cartao-editavel"
import { requirePermissao } from "@/lib/auth"
import { obterInstancia } from "@/lib/db/diretoria"
import { formatarData } from "@/lib/formato"

import { InstanciaForm } from "../../diretoria-extra-forms"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Instância — Confluir" }

export default async function InstanciaPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await requirePermissao("diretoria_mandatos", ["configuracoes"])
  const { id } = await params

  const instancia = await obterInstancia(id)
  if (!instancia) notFound()

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/institucional/diretoria/instancias">
            <ArrowLeft />
            Instâncias
          </Link>
        </Button>
      </div>

      <h1 className="text-2xl font-semibold tracking-tight">
        {instancia.nome ?? "(sem nome)"}
      </h1>

      {/* Dados da instância: info + lápis */}
      <CartaoEditavel
        titulo="Dados da instância"
        resumo={
          <dl className="grid gap-2 text-sm">
            <div>
              <dt className="text-muted-foreground text-xs">Nome</dt>
              <dd>{instancia.nome ?? "—"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground text-xs">Descrição</dt>
              <dd className="whitespace-pre-wrap">{instancia.descricao ?? "—"}</dd>
            </div>
          </dl>
        }
      >
        <InstanciaForm
          edicao
          dados={{
            id: instancia.id,
            nome: instancia.nome,
            descricao: instancia.descricao,
          }}
        />
      </CartaoEditavel>

      {/* Assentos */}
      <div>
        <h2 className="text-lg font-semibold">Diretores vinculados</h2>
        <p className="text-muted-foreground mt-0.5 mb-3 text-xs">
          Quem representa o sindicato nesta instância, em todos os mandatos. O vínculo é lançado
          e removido dentro do mandato.
        </p>

        <div className="grid gap-4">
          <Card>
            <CardContent>
              {instancia.assentos.length === 0 ? (
                <EstadoVazio>
                  Nenhum diretor vinculado. Vincule dentro do mandato.
                </EstadoVazio>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Diretor</TableHead>
                      <TableHead>Mandato da diretoria</TableHead>
                      <TableHead>Cargo</TableHead>
                      <TableHead>Período</TableHead>
                      <TableHead>Documento</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {instancia.assentos.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell className="font-medium">
                          {a.integranteNome ?? "—"}
                        </TableCell>
                        <TableCell className="text-sm">
                          {a.mandatoId ? (
                            <Link
                              href={`/painel/institucional/diretoria/${a.mandatoId}`}
                              className="text-primary hover:underline"
                            >
                              {a.mandatoNome ?? "Mandato"}
                            </Link>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell className="text-sm">{a.cargo ?? "—"}</TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {a.mandatoInicio ? formatarData(a.mandatoInicio) : "?"}
                          {" – "}
                          {a.mandatoFim ? formatarData(a.mandatoFim) : "?"}
                        </TableCell>
                        <TableCell>
                          {a.documentoUrl ? (
                            <a
                              href={a.documentoUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
                            >
                              <ExternalLink className="size-3.5" />
                              abrir
                            </a>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  )
}
