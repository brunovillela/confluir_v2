import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Settings } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { requirePermissao } from "@/lib/auth"
import { faixasHoraExtra } from "@/lib/db/ponto-config"
import { previaRecalculoRemessa } from "@/lib/db/ponto-recalculo-remessa"
import { hhmm } from "@/lib/horas"

import { AplicarRecalculoForm } from "./forms"

export const metadata: Metadata = { title: "Recalcular pelas marcações — Confluir" }
// Apura um registro por vez (jornada, ausências e remessas seguintes de cada um).
export const maxDuration = 300

/**
 * Recalcular a remessa inteira pelas marcações (01/12/2026): prévia de todos
 * os registros pelas regras atuais, lado a lado com as horas gravadas; grava
 * só os marcados.
 */
export default async function RecalcularRemessaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ aplicados?: string; recalculadas?: string; parada?: string; falhas?: string }>
}) {
  const sessao = await requirePermissao("pessoal_gestao")
  const { id } = await params
  const sp = await searchParams
  const [previa, faixas] = await Promise.all([previaRecalculoRemessa(id, String(sessao.usuario.id)), faixasHoraExtra()])
  if (!previa) notFound()
  const { remessa, linhas } = previa
  const voltar = `/painel/pessoal/ponto/${id}`
  const comNovo = linhas.filter((l) => l.novo)
  const diferentes = comNovo.filter((l) => l.diferente)
  const soma = (f: (l: (typeof linhas)[number]) => number) => comNovo.reduce((s, l) => s + f(l), 0)
  const regra = {
    faixa1: `as horas a menos saem só da faixa de ${faixas["70"]}`,
    faixa1_depois_faixa2: `as horas a menos saem da faixa de ${faixas["70"]} até zerá-la e o resto da de ${faixas["100"]}`,
    faixa2_ate_zerar: `as horas a menos saem da faixa de ${faixas["70"]} até zerá-la, depois da de ${faixas["100"]} até zerá-la, e o resto fica negativo na de ${faixas["70"]}`,
  }[previa.negativas]

  return (
    <>
      <RotuloTrilha valores={{ [id]: remessa.nome }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={voltar}>
            <ArrowLeft />
            {remessa.nome}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Recalcular pelas marcações</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          As horas realizadas que as marcações de cada espelho dão pelas regras atuais ({regra}), ao lado das gravadas hoje — em
          geral as do Secullum. Nada muda até você gravar; o antes e o depois ficam no histórico das horas de cada registro.
          Para refazer vários meses, vá do mais antigo ao mais novo.
        </p>
      </div>

      {sp.aplicados && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            {sp.aplicados} registro(s) recalculado(s).
            {sp.recalculadas !== undefined &&
              (sp.recalculadas ? ` Saldos refeitos em: ${sp.recalculadas.split("|").join(", ")}.` : " Nenhuma remessa seguinte para refazer.")}
            {sp.parada && ` ${sp.parada} está finalizada: ela e as seguintes ficaram como estavam.`}
          </AlertDescription>
        </Alert>
      )}
      {sp.falhas && (
        <Alert variant="warning">
          <AlertDescription>
            Não recalculados:
            <ul className="mt-1 list-disc pl-5">
              {sp.falhas.split("|").map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}
      {remessa.finalizada && (
        <Alert variant="warning">
          <AlertDescription>A remessa está finalizada: dá para conferir a prévia, mas não para gravar. Reabra-a para recalcular.</AlertDescription>
        </Alert>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador
          rotulo="Com marcações"
          valor={`${comNovo.length} de ${linhas.length}`}
          nota={linhas.length - comNovo.length ? `${linhas.length - comNovo.length} sem como recalcular` : "todos"}
        />
        <TileIndicador rotulo="Mudam" valor={String(diferentes.length)} nota="marcados para gravar" />
        <TileIndicador
          rotulo={`Realizadas ${faixas["70"]}`}
          valor={hhmm(soma((l) => l.novo!.r1))}
          nota={`hoje ${hhmm(soma((l) => l.atual.r1))}`}
        />
        <TileIndicador
          rotulo={`Realizadas ${faixas["100"]}`}
          valor={hhmm(soma((l) => l.novo!.r2))}
          nota={`hoje ${hhmm(soma((l) => l.atual.r2))}`}
        />
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Prévia por funcionário</h2>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/painel/pessoal/ponto?regras=1">
            <Settings />
            Regras
          </Link>
        </Button>
      </div>
      {linhas.length === 0 ? (
        <p className="text-muted-foreground text-sm">Esta remessa não tem registros.</p>
      ) : (
        <AplicarRecalculoForm remessaId={id} linhas={linhas} faixas={faixas} bloqueada={remessa.finalizada} />
      )}
    </>
  )
}
