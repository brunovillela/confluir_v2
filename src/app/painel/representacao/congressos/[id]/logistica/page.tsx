import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { FileText } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import {
  ROTULO_BASE_RATEIO,
  ROTULO_CATEGORIA,
  ROTULO_MODAL_LOGISTICA,
  ROTULO_PAGAMENTO_RATEIO,
  ROTULO_QUARTO_LOGISTICA,
  podeAlterar,
  podeEncaminhar,
  resumoDoOrcamento,
  situacaoPagamentoRateio,
  totalARatear,
  type EntradaLogistica,
} from "@/lib/congressos/logistica"
import { listarDepartamentos } from "@/lib/db/compras"
import { obterCongresso } from "@/lib/db/congressos"
import {
  basesDasEntidades,
  listarOrcamento,
  logisticaDoCongresso,
  periodoEmDatas,
  projetoDoCongresso,
  rateiosDoCongresso,
  realizadoDoCongresso,
  regrasDaLogistica,
} from "@/lib/db/congressos-logistica"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table"

import { FecharRateio, ListaLogistica, Orcamento, PagamentoRateio, ReabrirRateio, type LinhaTela } from "../../logistica-componentes"

export const metadata: Metadata = { title: "Logística e custos — Confluir" }

const dm = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : "?")

function resumo(l: EntradaLogistica | null): string {
  if (!l) return ""
  if (l.naoPrecisa) return "Não precisa de hospedagem nem de transporte."
  const partes: string[] = []
  if (l.hospedagem)
    partes.push(`Hospedagem ${dm(l.chegada)} a ${dm(l.saida)} · quarto ${ROTULO_QUARTO_LOGISTICA[l.quarto ?? "tanto_faz"].toLowerCase()}${l.dividirCom ? ` (dividir com ${l.dividirCom})` : ""}`)
  if (l.transporte) partes.push(`Passagem de ${l.cidadeOrigem ?? "?"} · ${ROTULO_MODAL_LOGISTICA[l.modal ?? "tanto_faz"].toLowerCase()}`)
  if (l.observacoes) partes.push(l.observacoes)
  return partes.join(" · ")
}

/**
 * Logística e custos (Fase 13): quem precisa de hospedagem e de passagem, o
 * encaminhamento à equipe de Viagens, o orçamento × o que já custou e o
 * rateio das despesas entre as entidades.
 */
export default async function LogisticaPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("congressos_gestao", ["viagens_gestao"])
  const gestor = podeAcessar(sessao.permissoes, "congressos_gestao")
  const viagens = podeAcessar(sessao.permissoes, "viagens_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const r = regrasDaLogistica(c)
  const periodo = periodoEmDatas(c)
  const [linhas, departamentos, orcamento, realizado, rateios, bases, projeto] = await Promise.all([
    logisticaDoCongresso(c),
    viagens ? listarDepartamentos() : Promise.resolve([]),
    gestor ? listarOrcamento(c) : Promise.resolve([]),
    gestor ? realizadoDoCongresso(c) : Promise.resolve(null),
    gestor && r.despesas === "rateio" ? rateiosDoCongresso(c) : Promise.resolve([]),
    gestor && r.despesas === "rateio" ? basesDasEntidades(c) : Promise.resolve([]),
    projetoDoCongresso(c),
  ])
  const base = `/painel/representacao/congressos/${id}`
  const tela: LinhaTela[] = linhas.map((l) => ({
    participanteId: l.participanteId,
    nome: l.nome,
    base: l.base,
    papel: l.papel,
    situacao: l.situacao,
    resumo: resumo(l.logistica),
    alimentacao: gestor ? (l.logistica?.alimentacao ?? null) : null,
    viagemId: viagens ? (l.logistica?.viagemId ?? null) : null,
    // Alimentação (saúde) só vai ao navegador de quem é da gestão do congresso.
    inicial: l.logistica ? { ...l.logistica, alimentacao: gestor ? l.logistica.alimentacao : null } : null,
    podeEncaminhar: podeEncaminhar(l.situacao),
    podeAlterar: podeAlterar(l.situacao),
  }))
  const resumoOrc = resumoDoOrcamento(orcamento, realizado)
  const totalPrevisto = orcamento.reduce((a, l) => a + l.previsto, 0)
  const aRatear = totalARatear(orcamento)
  const realizadoTotal = realizado ? Math.round((realizado.hospedagem + realizado.transporte + realizado.outros) * 100) / 100 : null
  const vigente = rateios.find((x) => !x.reabertoEm) ?? null
  const historico = rateios.filter((x) => x.reabertoEm)
  const aEncaminhar = linhas.filter((l) => podeEncaminhar(l.situacao)).length

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, logistica: "Logística e custos" }} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Logística e custos</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
          Quem precisa de hospedagem e de passagem (informado na inscrição, pelo link pessoal ou aqui), o pedido à equipe de Viagens sem redigitar, o
          orçamento comparado ao que o projeto já gastou e, quando as entidades dividem as despesas, quanto cada uma deve.
        </p>
      </div>

      {r.despesas === "cada_entidade" && (
        <Alert>
          <AlertDescription>
            Pela configuração, cada entidade paga a sua delegação: as necessidades de cada pessoa aparecem no link da entidade, que cuida delas. Encaminhe à
            Viagens só quem a entidade promotora vai bancar.
          </AlertDescription>
        </Alert>
      )}
      {!r.cidade && (
        <Alert>
          <AlertDescription>
            Falta a <Link href={`${base}?aba=configuracao`} className="underline underline-offset-2">cidade do congresso</Link> (Configuração → Programa e grupos): é o destino
            das passagens e a cidade da hospedagem nos pedidos de viagem.
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Hospedagem e transporte</CardTitle>
          <CardDescription>
            {aEncaminhar > 0 ? `${aEncaminhar} pessoa(s) com pedido a encaminhar. ` : ""}A situação de quem já foi encaminhado vem da própria Viagens (em
            atendimento, atendido, cancelado). Os quartos coletivos são montados lá.
            {!viagens && " Quem encaminha é a equipe de Viagens."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ListaLogistica
            congressoId={id}
            linhas={tela}
            perguntas={{ hospedagem: r.pedeHospedagem, transporte: r.pedeTransporte, alimentacao: r.pedeAlimentacao }}
            periodo={periodo}
            departamentos={departamentos}
            podeEncaminharViagens={viagens}
            podeEditar={gestor}
            verAlimentacao={gestor}
          />
        </CardContent>
      </Card>

      {gestor && (
        <Card>
          <CardHeader>
            <CardTitle>Orçamento</CardTitle>
            <CardDescription>
              O previsto por categoria e o que já custou. O realizado traz as passagens e hospedagens das viagens do congresso e, em &quot;Outros&quot;, o resto do
              gasto do {projeto ? <Link href={`/painel/ferramentas/projetos/${projeto.id}`} className="underline underline-offset-2">projeto {projeto.titulo}</Link> : "projeto (o congresso ainda não tem projeto: ligue um ao evento ou ao cronograma)"}.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {resumoOrc.length > 0 && (
              <Table className="max-w-xl">
                <TableHeader>
                  <TableRow>
                    <TableHead>Categoria</TableHead>
                    <TableHead className="text-right">Previsto</TableHead>
                    <TableHead className="text-right">Realizado</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {resumoOrc.map((x) => (
                    <TableRow key={x.categoria}>
                      <TableCell>{ROTULO_CATEGORIA[x.categoria]}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatarMoeda(x.previsto)}</TableCell>
                      <TableCell className="text-right tabular-nums">{x.realizado == null ? "—" : formatarMoeda(x.realizado)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell>Total</TableCell>
                    <TableCell className="text-right tabular-nums">{formatarMoeda(totalPrevisto)}</TableCell>
                    <TableCell className="text-right tabular-nums">{realizadoTotal == null ? "—" : formatarMoeda(realizadoTotal)}</TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
            )}
            {realizado?.projeto?.orcamento != null && Math.abs(realizado.projeto.orcamento - totalPrevisto) >= 0.01 && totalPrevisto > 0 && (
              <p className="text-muted-foreground text-xs">
                O orçamento do projeto é {formatarMoeda(realizado.projeto.orcamento)} — diferente do previsto aqui ({formatarMoeda(totalPrevisto)}). O aviso de
                estouro do projeto usa o valor do projeto.
              </p>
            )}
            <Orcamento
              congressoId={id}
              linhas={orcamento.map((l) => ({ id: l.id, categoria: l.categoria, descricao: l.descricao, previsto: l.previsto, ratear: l.ratear }))}
              mostrarRatear={r.despesas === "rateio"}
            />
          </CardContent>
        </Card>
      )}

      {gestor && r.despesas === "rateio" && (
        <Card>
          <CardHeader>
            <CardTitle>Rateio das despesas entre as entidades</CardTitle>
            <CardDescription>
              Base: {ROTULO_BASE_RATEIO[r.baseRateio]} (Configuração → Quem pode participar). A divisão é em centavos e a soma bate com o total. É separado da taxa de
              inscrição e não bloqueia o credenciamento. Cada entidade vê a sua parte no link dela.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {vigente ? (
              <>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="success">Fechado</Badge>
                  <span>
                    {formatarMoeda(vigente.total)} ({vigente.origem === "previsto" ? "previsto" : "valor informado"}) por{" "}
                    {ROTULO_BASE_RATEIO[vigente.base]} · {formatarDataHora(vigente.createdAt)}
                    {vigente.fechadoPor ? ` · ${vigente.fechadoPor}` : ""}
                  </span>
                  <Button asChild size="sm" variant="outline" className="ml-auto">
                    <a href={`${base}/logistica/rateio`} target="_blank" rel="noopener noreferrer">
                      <FileText />
                      Demonstrativo em PDF
                    </a>
                  </Button>
                </div>
                <ul className="grid gap-1 text-sm">
                  {vigente.entidades.map((e) => {
                    const sit = situacaoPagamentoRateio(e)
                    return (
                      <li key={e.id} className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
                        <span className="font-medium">{e.entidade}</span>
                        <span className="text-muted-foreground text-xs">{r.baseRateio === "partes_iguais" ? "parte igual" : `${e.quantidade} na base`}</span>
                        <span className="ml-auto font-medium tabular-nums">{formatarMoeda(e.valor)}</span>
                        <Badge variant={sit === "pendente" ? "secondary" : sit === "pago_parte" ? "warning" : "success"}>
                          {e.pagoEm ? `${ROTULO_PAGAMENTO_RATEIO[sit]} ${formatarData(e.pagoEm)}${e.pagoValor != null ? ` · ${formatarMoeda(e.pagoValor)}` : ""}` : ROTULO_PAGAMENTO_RATEIO.pendente}
                        </Badge>
                        <PagamentoRateio congressoId={id} id={e.id} valor={e.valor} pagoEm={e.pagoEm} pagoValor={e.pagoValor} pagoObs={e.pagoObs} />
                      </li>
                    )
                  })}
                </ul>
                <ReabrirRateio congressoId={id} />
              </>
            ) : (
              <>
                {bases.length > 0 && (
                  <p className="text-muted-foreground text-xs">
                    Na base agora:{" "}
                    {bases.map((b) => `${b.nome} ${r.baseRateio === "credenciados" ? b.credenciados : r.baseRateio === "inscritos" ? b.inscritos : b.inscritos > 0 || b.credenciados > 0 ? 1 : 0}`).join(" · ")}
                  </p>
                )}
                <FecharRateio congressoId={id} previsto={aRatear} />
              </>
            )}
            {historico.length > 0 && (
              <details className="text-sm">
                <summary className="text-muted-foreground cursor-pointer text-xs">Fechamentos anteriores ({historico.length})</summary>
                <ul className="mt-2 grid gap-1">
                  {historico.map((h) => (
                    <li key={h.id} className="text-muted-foreground text-xs">
                      {formatarDataHora(h.createdAt)} · {formatarMoeda(h.total)} por {ROTULO_BASE_RATEIO[h.base]} — reaberto em {formatarDataHora(h.reabertoEm)}
                      {h.reabertoPor ? ` por ${h.reabertoPor}` : ""}: {h.motivoReabertura}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
