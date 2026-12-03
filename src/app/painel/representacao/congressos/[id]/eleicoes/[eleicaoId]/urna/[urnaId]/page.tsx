import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDaEleicaoB, ultimosVotantes } from "@/lib/db/congressos-eleicoes"

import { AcoesUrna, MesaDaUrna } from "../../../../../eleicoes-componentes"

export const metadata: Metadata = { title: "Mesa da urna — Confluir" }

/** Mesa da urna: o mesário confere quem pode votar, registra o voto e entrega a cédula. */
export default async function MesaDaUrnaPage({ params }: { params: Promise<{ id: string; eleicaoId: string; urnaId: string }> }) {
  await requirePermissao("congressos_credenciamento", ["congressos_relatoria", "congressos_gestao"])
  const { id, eleicaoId, urnaId } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const d = await dadosDaEleicaoB(c, eleicaoId)
  const urna = d?.urnas.find((u) => u.id === urnaId)
  if (!d || !urna) notFound()
  const ultimos = await ultimosVotantes(c, eleicaoId, urnaId)
  const base = `/painel/representacao/congressos/${id}`
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, eleicoes: "Eleições", [eleicaoId]: d.eleicao.nome, urna: "Urna", [urnaId]: urna.nome }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {urna.nome} <Badge variant={urna.situacao === "aberta" ? "success" : "outline"}>{urna.situacao === "aberta" ? "Aberta" : urna.situacao === "preparada" ? "Preparada" : "Encerrada"}</Badge>
            {urna.segmento && <Badge variant="outline">{urna.segmento}</Badge>}
          </h1>
          <p className="text-muted-foreground mt-1 text-xs">
            {d.eleicao.nome} · {urna.votantes} votante(s) nesta urna · {d.votantes} de {d.aptos} aptos em toda a eleição
            {urna.coordenadorNome ? ` · coord. ${urna.coordenadorNome}` : ""}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`${base}/eleicoes/${eleicaoId}`}>Eleição</Link>
        </Button>
      </div>
      {urna.situacao !== "apurada" && <AcoesUrna congressoId={id} eleicaoId={eleicaoId} urnaId={urnaId} situacao={urna.situacao} votantes={urna.votantes} />}
      <MesaDaUrna congressoId={id} eleicaoId={eleicaoId} urnaId={urnaId} aberta={urna.situacao === "aberta"} ultimos={ultimos} />
    </>
  )
}
