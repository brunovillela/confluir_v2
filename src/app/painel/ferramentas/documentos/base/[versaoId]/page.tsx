import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, CheckCheck, FileText, ScanText } from "lucide-react"

import { AcaoDocumento } from "@/components/documentos/acao-documento"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { paginasDaFonte, versaoDaFonte } from "@/lib/db/documentos-base"
import { controleAtivo } from "@/lib/db/documentos-controlados"
import { formatarDataHora } from "@/lib/formato"

import { conferirPaginaAction, lerPdfAction } from "../actions"
import { LeituraPorIA, PaginaForm } from "../base-forms"

export const metadata: Metadata = { title: "Texto da fonte — Confluir" }

/** Leitura e conferência do texto de um documento da Base, página a página. */
export default async function TextoDaFontePage({ params }: { params: Promise<{ versaoId: string }> }) {
  await requirePermissao("ferramentas_documentos_gestao")
  const { versaoId } = await params
  if (!(await controleAtivo())) notFound()
  const v = await versaoDaFonte({ versaoId })
  if (!v) notFound()
  const paginas = await paginasDaFonte(v.versaoId)
  const porLer = paginas.filter((p) => p.texto === null).length
  const semConferir = paginas.filter((p) => p.texto !== null && !p.conferidaEm)
  const aConferir = semConferir.length
  const emLote = semConferir.filter((p) => !p.porIA).length

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="mb-3 -ml-2">
            <Link href="/painel/ferramentas/documentos/base">
              <ArrowLeft />
              Base de informações
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">{v.nome}</h1>
          <p className="text-muted-foreground mt-1 max-w-prose text-sm">
            Compare o texto de cada página com o PDF e corrija o que estiver diferente. A IA só usa este documento depois que todas as páginas forem
            conferidas.
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <a href={`/painel/perfil/documentos/arquivo/${v.versaoId}`} target="_blank" rel="noopener noreferrer">
            <FileText />
            Abrir PDF
          </a>
        </Button>
      </div>

      {paginas.length === 0 ? (
        <Card>
          <CardContent className="grid gap-3">
            <p className="text-sm">O texto da versão vigente deste PDF ainda não foi lido.</p>
            <div>
              <AcaoDocumento acao={lerPdfAction} campos={{ versao_id: v.versaoId }} rotulo="Ler o PDF" icone={<ScanText />} variante="default" />
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="grid gap-3">
            {porLer > 0 ? (
              <>
                <p className="text-sm">
                  {porLer === 1 ? "1 página parece digitalizada" : `${porLer} páginas parecem digitalizadas`}, sem texto que o sistema consiga copiar.
                  A IA pode ler, ou você digita o texto na própria página. Página em branco: salve sem texto.
                </p>
                <LeituraPorIA versaoId={v.versaoId} porLer={porLer} />
              </>
            ) : aConferir === 0 ? (
              <Alert variant="success">
                <AlertDescription>
                  Todas as {paginas.length} páginas estão conferidas. Este documento já pode ser consultado pela IA.
                </AlertDescription>
              </Alert>
            ) : null}
            {aConferir > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm">
                  {aConferir === 1 ? "Falta conferir 1 página." : `Falta conferir ${aConferir} páginas.`}
                  {emLote < aConferir && " As lidas por IA são conferidas uma a uma."}
                </p>
                {emLote > 0 && (
                  <AcaoDocumento
                    acao={conferirPaginaAction}
                    campos={{ versao_id: v.versaoId, todas: "1" }}
                    rotulo={emLote < aConferir ? "Marcar as lidas do PDF como conferidas" : "Marcar todas como conferidas"}
                    icone={<CheckCheck />}
                    pergunta={{
                      titulo: "Marcar como conferidas?",
                      descricao:
                        "Você confirma que comparou o texto das páginas com o PDF. Fica registrado o seu nome. O que você corrigiu e não salvou se perde.",
                      confirmar: "Marcar",
                    }}
                  />
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {paginas.map((p) => (
        <PaginaForm
          key={p.pagina}
          versaoId={v.versaoId}
          pagina={p.pagina}
          texto={p.texto}
          porIA={p.porIA}
          conferencia={p.conferidaEm ? `Conferida ${p.conferidaPor ? `por ${p.conferidaPor} ` : ""}em ${formatarDataHora(p.conferidaEm)}` : null}
        />
      ))}
    </>
  )
}
