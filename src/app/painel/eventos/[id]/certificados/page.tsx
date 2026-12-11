import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, FileText } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { obterEvento } from "@/lib/db/eventos"
import { eventoTerminou, participantesComCertificado } from "@/lib/db/eventos-certificados"
import { formatarData } from "@/lib/formato"

import { EmitirCertificados, RevogarCertificado } from "./formularios"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Certificados — Confluir" }

export default async function CertificadosDoEventoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("eventos_gestao")
  const { id } = await params
  const evento = await obterEvento(id)
  if (!evento) notFound()

  const { linhas, totalDias } = await participantesComCertificado(id)
  const emitidos = linhas.filter((l) => l.certificado).length
  const faltam = linhas.filter((l) => !l.certificado && l.diasPresente > 0).length
  const terminou = eventoTerminou(evento)

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href={`/painel/eventos/${id}`}>
            <ArrowLeft />
            {evento.titulo ?? "Evento"}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Certificados de participação</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Para quem teve presença registrada. Cada certificado tem um código que qualquer pessoa
          confere em /verificar, e a própria pessoa também baixa o seu na página da inscrição.
        </p>
      </div>

      {!evento.certificado && (
        <Alert variant="warning">
          <AlertDescription>
            Este evento não emite certificado. Para emitir, marque{" "}
            <strong>Emitir certificado de participação</strong> em{" "}
            <Link className="underline" href={`/painel/eventos/${id}/editar`}>
              Editar
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}
      {evento.certificado && !terminou && (
        <Alert variant="info">
          <AlertDescription>
            O certificado sai depois que o evento termina
            {evento.termino ? ` (${formatarData(evento.termino)})` : ""}. Até lá, a lista abaixo mostra
            quem já tem presença registrada.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>
            {linhas.length} com presença · {emitidos} certificado(s) emitido(s)
          </CardTitle>
          <CardDescription>
            {totalDias > 1
              ? `O evento tem ${totalDias} dias; o certificado diz em quantos a pessoa esteve.`
              : "O certificado leva o nome como está na inscrição — corrija antes de emitir."}
          </CardDescription>
          <CardAction className="flex flex-wrap gap-2">
            {emitidos > 0 && (
              <Button asChild variant="outline">
                <a href={`/painel/eventos/${id}/certificados/pdf`} target="_blank" rel="noopener noreferrer">
                  <FileText />
                  Baixar todos (PDF)
                </a>
              </Button>
            )}
            {evento.certificado && terminou && <EmitirCertificados eventoId={id} faltam={faltam} />}
          </CardAction>
        </CardHeader>
        <CardContent>
          {linhas.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Ninguém tem presença registrada ainda. A presença entra pela recepção, na porta, ou por{" "}
              <Link className="underline" href={`/painel/eventos/${id}/presencas`}>
                Lançar presenças
              </Link>
              .
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    {totalDias > 1 && <TableHead className="text-right">Dias</TableHead>}
                    <TableHead>Certificado</TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Ações</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {linhas.map((l) => (
                    <TableRow key={l.inscricaoId}>
                      <TableCell>
                        <NomeFiliado id={l.filiacaoId} nome={l.nome} className="font-medium" abre={podeAbrirCadastro(sessao.permissoes)} />
                        {l.filiado && <Badge variant="secondary" className="ml-2">filiado</Badge>}
                        {l.convidado && <Badge variant="outline" className="ml-2">convidado</Badge>}
                      </TableCell>
                      {totalDias > 1 && (
                        <TableCell className="text-right tabular-nums">
                          {l.diasPresente} de {totalDias}
                        </TableCell>
                      )}
                      <TableCell>
                        {l.certificado ? (
                          <span className="text-sm">
                            <span className="font-mono">{l.certificado.codigo}</span>
                            <span className="text-muted-foreground">
                              {" "}
                              · {formatarData(l.certificado.emitidoEm)}
                              {l.certificado.emitidoPor ? ` · ${l.certificado.emitidoPor}` : ""}
                            </span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground text-sm">não emitido</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {l.certificado && (
                          <>
                            <Button asChild variant="ghost" size="sm">
                              <a
                                href={`/painel/eventos/${id}/certificados/pdf?certificado=${l.certificado.id}`}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                PDF
                              </a>
                            </Button>
                            <RevogarCertificado
                              eventoId={id}
                              certificadoId={l.certificado.id}
                              nome={l.nome}
                              codigo={l.certificado.codigo}
                            />
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
