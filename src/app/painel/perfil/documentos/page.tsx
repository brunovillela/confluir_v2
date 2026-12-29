import type { Metadata } from "next"
import Link from "next/link"
import { FileText } from "lucide-react"

import { EstadoVazio } from "@/components/estado-vazio"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { VoltarPerfil } from "@/components/voltar-perfil"
import { requireSessaoPainel } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { documentosParaMeuPerfil } from "@/lib/db/documentos"
import { leiturasPendentes } from "@/lib/db/documentos-ciencia"
import { prazosDaPessoa } from "@/lib/db/documentos-leitura-avisos"
import { MAXIMO_DO_LOTE, revisoesParaAprovar } from "@/lib/db/documentos-controlados"
import { numeroRevisao, rotuloTipo } from "@/lib/documentos-constantes"
import { leituraAtrasada } from "@/lib/documentos-leitura"
import { formatarData } from "@/lib/formato"
import { casaBusca } from "@/lib/texto"

import { podePerguntar } from "@/lib/db/documentos-perguntas"

import { LoteForm } from "./lote-form"
import { PerguntaForm } from "./pergunta-form"

export const metadata: Metadata = { title: "Documentos — Confluir" }

const BASE = "/painel/perfil/documentos"
const AVISO: Record<string, string> = {
  aprovada: "Documento aprovado e em vigor.",
  assinar: "Documento aprovado. Ele entra em vigor depois da assinatura.",
  assinada: "Documento assinado e em vigor.",
  devolvida: "Documento devolvido para ajuste.",
  lida: "Leitura confirmada.",
  lote: "Documentos aprovados.",
  obsoleto: "Documento tornado obsoleto.",
}

/**
 * Consulta de todos que usam o painel: o vigente que a gestão liberou, e o que
 * espera a decisão da pessoa. Não depende da permissão da área Documentos.
 */
export default async function MeusDocumentosPage({ searchParams }: { searchParams: Promise<{ busca?: string; decisao?: string }> }) {
  const sessao = await requireSessaoPainel()
  const usuarioId = String(sessao.usuario.id)
  const brutos = await searchParams
  const busca = (brutos.busca ?? "").trim()
  const [todos, paraDecidir, ler, pergunta] = await Promise.all([
    documentosParaMeuPerfil(usuarioId),
    revisoesParaAprovar(usuarioId),
    leiturasPendentes(usuarioId),
    podePerguntar(sessao),
  ])
  const [prazos, hoje] = [await prazosDaPessoa(usuarioId, ler), hojeSP()]
  // O que só troca o código pode ir em lote; com um só, a decisão comum basta.
  const mecanicas = paraDecidir.flatMap(({ mecanica, ...r }) => (mecanica && r.hash ? [{ ...r, ...mecanica }] : []))
  const lote = mecanicas.length > 1 ? mecanicas : []
  const aprovar = paraDecidir.filter((r) => !lote.some((l) => l.versaoId === r.versaoId))
  const documentos = busca ? todos.filter((d) => casaBusca([d.codigo, d.documento].filter(Boolean).join(" "), busca)) : todos

  return (
    <>
      <div>
        <VoltarPerfil />
        <h1 className="text-2xl font-semibold tracking-tight">Documentos</h1>
        <p className="text-muted-foreground mt-1 text-xs">Documentos da entidade liberados para consulta, sempre na versão vigente</p>
      </div>

      {brutos.decisao && AVISO[brutos.decisao] && (
        <Alert variant="success">
          <AlertDescription>{AVISO[brutos.decisao]}</AlertDescription>
        </Alert>
      )}

      {aprovar.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Esperam a sua decisão</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {aprovar.map((r) => (
                <li key={r.versaoId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium">{r.titulo}</p>
                    <p className="text-muted-foreground text-xs">
                      {[
                        rotuloTipo(r.tipo),
                        r.codigo,
                        `Revisão ${numeroRevisao(r.numero)}`,
                        r.enviadoEm && `enviada ${r.enviadoPor ? `por ${r.enviadoPor} ` : ""}em ${formatarData(r.enviadoEm)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <Button size="sm" asChild>
                    <Link href={`${BASE}/${r.versaoId}`}>{r.assinar ? "Ler e assinar" : "Ler e decidir"}</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {lote.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Aprovar em lote</CardTitle>
            <CardDescription>
              Revisões da mudança das regras em que o texto não mudou, só o código ou partes que as regras retiraram. Cada uma já foi verificada.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <LoteForm
              maximo={MAXIMO_DO_LOTE}
              itens={lote.map((r) => ({
                versaoId: r.versaoId,
                hash: r.hash,
                titulo: r.titulo,
                codigo: r.codigo,
                codigoAntes: r.codigoAntes,
                retiradas: r.retiradas,
              }))}
            />
          </CardContent>
        </Card>
      )}

      {ler.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Para você ler</CardTitle>
            <CardDescription>Leia e confirme a leitura no fim da página do documento</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {ler.map((d) => (
                <li key={d.versaoId} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium">{d.titulo}</p>
                    <p className="text-muted-foreground text-xs">
                      {[rotuloTipo(d.tipo), d.codigo, `Revisão ${numeroRevisao(d.revisao)}`].filter(Boolean).join(" · ")}
                    </p>
                    {prazos.has(d.versaoId) && (
                      <p className={leituraAtrasada(prazos.get(d.versaoId)!, hoje) ? "text-destructive text-xs font-medium" : "text-muted-foreground text-xs"}>
                        {leituraAtrasada(prazos.get(d.versaoId)!, hoje) ? "O prazo era" : "Leia até"} {formatarData(prazos.get(d.versaoId)!)}
                      </p>
                    )}
                  </div>
                  <Button size="sm" asChild>
                    <Link href={`${BASE}/${d.versaoId}`}>Ler e confirmar</Link>
                  </Button>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {pergunta && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pergunte aos documentos</CardTitle>
            <CardDescription>A resposta sai só dos documentos em vigor que você pode abrir</CardDescription>
          </CardHeader>
          <CardContent>
            <PerguntaForm />
          </CardContent>
        </Card>
      )}

      {todos.length > 0 && (
        <form action={BASE} className="flex flex-wrap items-center gap-2">
          <Input type="search" name="busca" aria-label="Buscar documento" defaultValue={busca} placeholder="Título ou código" className="w-64 max-w-full" />
          <Button type="submit" variant="outline" size="sm">
            Buscar
          </Button>
        </form>
      )}

      <Card>
        <CardContent>
          {documentos.length === 0 ? (
            <EstadoVazio icone={FileText} descricao={busca ? undefined : "Quando a entidade liberar um documento para todos, ele aparece aqui."}>
              {busca ? "Nenhum documento encontrado com esta busca." : "Nenhum documento liberado para consulta."}
            </EstadoVazio>
          ) : (
            <ul className="divide-y">
              {documentos.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                  <div className="min-w-0">
                    <p className="font-medium">{d.documento}</p>
                    <p className="text-muted-foreground text-xs">
                      {[
                        d.controlado && rotuloTipo(d.tipo),
                        d.codigo,
                        d.controlado && `Revisão ${numeroRevisao(d.revisao)}`,
                        d.vigenteDesde && `Desde ${formatarData(d.vigenteDesde)}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {d.controlado && (
                      <Button size="sm" variant="outline" asChild>
                        <Link href={`${BASE}/${d.versaoId}`}>Ler</Link>
                      </Button>
                    )}
                    <Button size="sm" variant="outline" asChild>
                      <a href={`${BASE}/arquivo/${d.versaoId}`} target="_blank" rel="noopener noreferrer">
                        <FileText />
                        Abrir PDF
                      </a>
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  )
}
