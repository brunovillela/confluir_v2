import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"

import { GraficoColunas } from "@/components/graficos/colunas"
import { TileIndicador } from "@/components/graficos/tile"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { hojeSP } from "@/lib/db/comum"
import { obterCampanha } from "@/lib/db/oposicao"
import { avaliacaoDaCampanha } from "@/lib/db/oposicao-acompanhamento"
import { podeNaOposicao, regrasDaCampanha, requireOposicao } from "@/lib/db/oposicao-regras"
import { formatarData, formatarDataHora } from "@/lib/formato"
import { formatarEspera, formatarRitmo, rotuloDia } from "@/lib/oposicao-acompanhamento"

export const metadata: Metadata = { title: "Avaliadores — Oposição — Confluir" }

/**
 * Área dos avaliadores (08/12/2026): a fila da campanha, o ritmo de
 * avaliação e quanto cada pessoa avaliou. Não há fila por pessoa — quem
 * avalia pega da fila comum. A produtividade individual fica com quem
 * configura ou avalia a oposição (não com quem só consulta).
 */
export default async function AvaliadoresOposicaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const sessao = await requireOposicao("consultar", id)
  const { efetivas } = await regrasDaCampanha(id)
  const podeVer =
    podeNaOposicao(sessao.permissoes, "configurar", efetivas.segregacao) ||
    podeNaOposicao(sessao.permissoes, "avaliar", efetivas.segregacao)
  const campanha = await obterCampanha(id)
  if (!campanha) notFound()
  const aqui = `/painel/representacao/oposicao/${id}`

  const voltar = (
    <div>
      <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
        <Link href={aqui}>
          <ArrowLeft />
          Campanha
        </Link>
      </Button>
      <h1 className="text-2xl font-semibold tracking-tight text-balance">Avaliadores</h1>
      <p className="text-muted-foreground mt-1 text-xs">
        {campanha.nome ?? "Campanha"} · prazo {formatarData(campanha.prazo_inicio)} a {formatarData(campanha.prazo_fim)}
      </p>
    </div>
  )
  if (!podeVer) {
    return (
      <>
        {voltar}
        <Card>
          <CardContent className="text-muted-foreground py-8 text-center text-sm">
            O acompanhamento dos avaliadores é de quem configura ou avalia a oposição.
          </CardContent>
        </Card>
      </>
    )
  }

  const hoje = hojeSP()
  const r = await avaliacaoDaCampanha(id, hoje)
  const nome = (uid: string | null) => (uid ? (r.nomes[uid] ?? "Usuário removido") : "Sem avaliador registrado")
  const previsao =
    r.diasParaZerar === null
      ? "—"
      : r.diasParaZerar === 0
        ? "Fila zerada"
        : r.diasParaZerar === 1
          ? "1 dia"
          : `${r.diasParaZerar.toLocaleString("pt-BR")} dias`

  return (
    <>
      {voltar}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <TileIndicador
          rotulo="Por avaliar (fila da campanha)"
          valor={r.fila.toLocaleString("pt-BR")}
          href={`${aqui}?situacao=nao_avaliada`}
          nota={r.maisAntigaDesde ? `mais antiga desde ${formatarData(r.maisAntigaDesde)}` : undefined}
        />
        <TileIndicador
          rotulo="Avaliadas"
          valor={r.avaliadas.toLocaleString("pt-BR")}
          nota={r.aguardandoDocumento ? `${r.aguardandoDocumento.toLocaleString("pt-BR")} aguardam a carta do trabalhador` : undefined}
        />
        <TileIndicador
          rotulo="Ritmo de avaliação"
          valor={`${formatarRitmo(r.ritmo7)}/dia`}
          nota="média dos últimos 7 dias"
        />
        <TileIndicador rotulo="Previsão para zerar a fila" valor={previsao} nota="no ritmo dos últimos 7 dias" />
        <TileIndicador
          rotulo="Espera até a avaliação"
          valor={r.esperaMedianaHoras === null ? "—" : formatarEspera(r.esperaMedianaHoras)}
          nota="mediana, do registro à decisão"
        />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Avaliações por dia</CardTitle>
          <CardDescription>
            Decisões registradas na trilha (horário de Brasília), incluindo as em lote e as reavaliações.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {r.dias.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nenhuma avaliação registrada ainda.</p>
          ) : (
            <GraficoColunas
              titulo="Avaliações por dia"
              categorias={r.dias.map(rotuloDia)}
              series={[{ nome: "Avaliações", valores: r.porDia }]}
            />
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Por avaliador</CardTitle>
          <CardDescription>
            “Avaliadas” é a decisão vigente de cada oposição (bate com os grandes números da campanha). Hoje, 7 dias, em
            lote e dias com avaliação vêm da trilha e contam cada decisão tomada, inclusive reavaliações.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {r.avaliadores.length === 0 ? (
            <p className="text-muted-foreground text-sm">Ninguém avaliou oposições nesta campanha ainda.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Avaliador</TableHead>
                  <TableHead className="text-right">Avaliadas</TableHead>
                  <TableHead className="text-right">Aprovadas</TableHead>
                  <TableHead className="text-right">Reprovadas</TableHead>
                  <TableHead className="text-right">Hoje</TableHead>
                  <TableHead className="text-right">7 dias</TableHead>
                  <TableHead className="text-right">Em lote</TableHead>
                  <TableHead className="text-right">Dias com avaliação</TableHead>
                  <TableHead className="text-right">Média por dia</TableHead>
                  <TableHead>Última avaliação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {r.avaliadores.map((a) => (
                  <TableRow key={a.usuarioId ?? "sem"}>
                    <TableCell className="font-medium">{nome(a.usuarioId)}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.total.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.aprovadas.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.reprovadas.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.hoje.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.ultimos7.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.emLote.toLocaleString("pt-BR")}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.diasAtivos}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.diasAtivos ? formatarRitmo(a.porDiaAtivo) : "—"}</TableCell>
                    <TableCell className="whitespace-nowrap">{a.ultima ? formatarDataHora(a.ultima) : "—"}</TableCell>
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
