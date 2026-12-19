import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { apagadaEm, DIAS_GUARDA_VERIFICACAO, listarVerificacoes } from "@/lib/db/filiacao-verificacao-lista"
import { formatarData, formatarDataHora } from "@/lib/formato"

import { EnviarLista } from "./enviar-lista"
import { SituacaoVerificacao } from "./situacao-verificacao"

export const metadata: Metadata = { title: "Verificar filiação por lista — Confluir" }
// A leitura pela IA de uma lista grande passa de um minuto.
export const maxDuration = 300

export default async function VerificarListaPage() {
  await requirePermissao("filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])
  const verificacoes = await listarVerificacoes()

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Verificar filiação por lista</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
          Envie uma lista de pessoas — presença numa assembleia, relação de uma empresa, inscritos num evento — em
          planilha, CSV, PDF, foto ou Word. A IA lê o arquivo e o sistema procura cada pessoa nos cadastros pelo CPF,
          pela matrícula, pelo nome com a data de nascimento ou, como provável, só pelo nome. O resultado diz, linha a
          linha, quem é filiado, quem tem cadastro em outra situação e quem não foi encontrado. Nada muda nos
          cadastros; o arquivo é apagado assim que a leitura termina, e o resultado, depois de {DIAS_GUARDA_VERIFICACAO} dias.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Nova verificação</CardTitle>
        </CardHeader>
        <CardContent>
          <EnviarLista />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Verificações feitas</CardTitle>
          <CardDescription>
            As 30 mais recentes. Cada resultado é apagado sozinho {DIAS_GUARDA_VERIFICACAO} dias depois do envio (ou antes, por quem
            apagar).
          </CardDescription>
        </CardHeader>
        <CardContent>
          {verificacoes.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma lista verificada ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Arquivo</TableHead>
                    <TableHead>Enviada</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Apagada em</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {verificacoes.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="max-w-80 truncate font-medium">
                        <Link href={`/painel/filiados/verificar-lista/${v.id}`} className="underline-offset-4 hover:underline">
                          {v.arquivoNome}
                        </Link>
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatarDataHora(v.criadoEm)}
                        {v.criadoPorNome ? ` · ${v.criadoPorNome}` : ""}
                      </TableCell>
                      <TableCell>
                        <SituacaoVerificacao situacao={v.situacao} />
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">{formatarData(apagadaEm(v.criadoEm))}</TableCell>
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
