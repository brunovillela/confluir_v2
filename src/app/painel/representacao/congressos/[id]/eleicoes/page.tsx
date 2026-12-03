import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { ROTULO_OBJETO } from "@/lib/congressos/eleicoes"
import { listarUnidades, obterCongresso } from "@/lib/db/congressos"
import { listarEleicoes } from "@/lib/db/congressos-eleicoes"
import { dadosDaEleicao } from "@/lib/db/congressos-encerramento"
import { formatarDataHora } from "@/lib/formato"

import { NovaEleicao } from "../../eleicoes-componentes"

export const metadata: Metadata = { title: "Eleições — Confluir" }

/** Eleições do congresso: a delegação (Fase 6) e as demais — direção, conselho fiscal, por segmento. */
export default async function EleicoesPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const [eleicoes, delegacao, unidades] = await Promise.all([listarEleicoes(c), dadosDaEleicao(c), listarUnidades(c.id)])
  const base = `/painel/representacao/congressos/${id}`
  const segmentos = unidades.filter((u) => u.tipo === "segmento").map((u) => ({ id: u.id, nome: u.nome }))
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, eleicoes: "Eleições" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Eleições</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Direção, conselho fiscal, delegação por segmento e outras: chapas ou candidaturas individuais, urnas com coordenador e fiscais, apuração proporcional com cláusula de
            barreira e paridade de gênero, ou aclamação da chapa única.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`${base}?aba=encerramento`}>Encerramento</Link>
        </Button>
      </div>

      <NovaEleicao congressoId={id} segmentos={segmentos} />

      <div className="grid gap-3 md:grid-cols-2">
        {delegacao.regras.ha && (
          <Card>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                Delegação para a etapa seguinte <Badge variant="outline">Configuração</Badge>
              </CardTitle>
              <CardDescription>
                {delegacao.regras.vagas} vaga(s) · {delegacao.chapas.length} chapa(s){delegacao.apurada ? " · apurada" : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="outline">
                <Link href={`${base}/eleicao`}>Chapas e votos</Link>
              </Button>
            </CardContent>
          </Card>
        )}
        {eleicoes.map((e) => (
          <Card key={e.id}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {e.nome}
                <Badge variant="secondary">{ROTULO_OBJETO[e.objeto]}</Badge>
                {e.aclamadaEm ? <Badge variant="success">Aclamada</Badge> : e.apuradaEm ? <Badge variant="success">Apurada</Badge> : null}
              </CardTitle>
              <CardDescription>
                {e.porSegmento ? "Por segmento, entre pares" : e.candidatura === "chapa" ? "Por chapa" : "Individual"} · {e.vagas} vaga(s)
                {e.suplentes ? ` e ${e.suplentes} suplente(s)${e.porSegmento ? " por segmento" : ""}` : ""} · {e.candidaturas} candidatura(s)
                {e.paridade ? ` · paridade ${e.paridade}%` : ""} · {e.formaVoto === "urna" ? "urna" : "crachá"}
                {e.inscricaoFim ? ` · inscrição até ${formatarDataHora(e.inscricaoFim)}` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm">
                <Link href={`${base}/eleicoes/${e.id}`}>Abrir</Link>
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>
      {!eleicoes.length && !delegacao.regras.ha && <p className="text-muted-foreground text-sm">Nenhuma eleição cadastrada.</p>}
    </>
  )
}
