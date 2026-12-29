import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, RotateCw } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { TrilhaPropria } from "@/components/layout/trilha-rotulos"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { obterTermo } from "@/lib/db/documentos-guarda"
import { mesesEmTexto } from "@/lib/documentos-guarda"
import { formatarData, formatarDataHora } from "@/lib/formato"

import { apagarDeNovoAction } from "../../actions"

export const metadata: Metadata = { title: "Termo de descarte — Confluir" }

const BASE = "/painel/ferramentas/documentos"

export default async function TermoPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("ferramentas_documentos_gestao")
  const termo = await obterTermo((await params).id)
  if (!termo) notFound()
  const faltam = termo.itens.filter((i) => !i.apagadoEm).length
  return (
    <>
      <TrilhaPropria
        degraus={[
          { titulo: "Ferramentas", href: "/painel/ferramentas" },
          { titulo: "Documentos", href: BASE },
          { titulo: "Guarda e descarte", href: `${BASE}/guarda` },
          { titulo: `Termo ${termo.numero}`, href: `${BASE}/guarda/termos/${termo.id}` },
        ]}
      />
      <div>
        <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
          <Link href={`${BASE}/guarda`}>
            <ArrowLeft />
            Guarda e descarte
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Termo de descarte {termo.numero}</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Autorizado{termo.por && ` por ${termo.por}`} em {formatarDataHora(termo.em)}
        </p>
      </div>
      {faltam > 0 && (
        <Alert variant="warning">
          <AlertDescription className="grid justify-items-start gap-2">
            <p>
              {faltam === 1 ? "1 arquivo ainda não foi apagado, mas já não abre" : `${faltam} arquivos ainda não foram apagados, mas já não abrem`}. O sistema tenta de novo
              todo dia.
            </p>
            <AcaoDocumento acao={apagarDeNovoAction} campos={{ termo_id: termo.id }} rotulo="Tentar agora" icone={<RotateCw />} />
          </AlertDescription>
        </Alert>
      )}
      <Card>
        <CardContent className="grid gap-4">
          <p className="text-sm">
            <span className="font-medium">Motivo:</span> {termo.motivo}
          </p>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Documento</TableHead>
                <TableHead>Fora de uso desde</TableHead>
                <TableHead>Prazo de guarda</TableHead>
                <TableHead>Venceu em</TableHead>
                <TableHead>Arquivo apagado em</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {termo.itens.map((i) => (
                <TableRow key={i.id}>
                  <TableCell className="max-w-96 whitespace-normal">
                    <Link href={`${BASE}/${i.documentoId}`} className="text-primary font-medium hover:underline">
                      {i.titulo}
                    </Link>
                    {i.versao && <p className="text-muted-foreground text-xs">{i.versao}</p>}
                  </TableCell>
                  <TableCell>{formatarData(i.fimEm)}</TableCell>
                  <TableCell className="whitespace-normal">
                    {mesesEmTexto(i.prazoMeses)}
                    <span className="text-muted-foreground block text-xs">{i.categorias}</span>
                  </TableCell>
                  <TableCell>{formatarData(i.venceuEm)}</TableCell>
                  <TableCell>{i.apagadoEm ? formatarDataHora(i.apagadoEm) : "Falta apagar"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
