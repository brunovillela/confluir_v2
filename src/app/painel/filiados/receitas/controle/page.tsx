import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight, Contact, Send, Settings2, UserMinus, UserPlus } from "lucide-react"

import { FalhaDeLeitura } from "@/components/falha-de-leitura"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { contagemPendenciasDesconto, exclusoesNaoCumpridas } from "@/lib/db/desconto-comunicacoes"
import { cobrancasAutomaticasParadas } from "@/lib/db/repasse-automatico"
import { depositosNoExtrato, sugestoesParaTela } from "@/lib/db/repasse-extrato"
import { competenciaCorrente, garantirRemessas, quadroRepasse, regrasRepasse, tiposControlados, AVISO_SQL_REPASSE } from "@/lib/db/repasse"
import { leiturasDaPagina } from "@/lib/falhas-de-leitura"
import { formatarData, formatarMoeda } from "@/lib/formato"
import {
  competenciaValida,
  ehTipoContribuicao,
  MAX_COBRANCAS_AUTOMATICAS,
  ROTULO_SITUACAO,
  rotuloCompetencia,
  rotuloCurto,
  rotuloMeses,
  SITUACOES_COBRAR,
  SITUACOES_CONFERIR,
  somarMeses,
  type SituacaoEnvio,
  type TipoContribuicao,
} from "@/lib/repasse"
import { cn } from "@/lib/utils"

import { DepositosExtrato } from "./depositos-extrato"
import { CelulaSituacao, CLASSE_TOM } from "./situacao"

export const metadata: Metadata = { title: "Controle de envio — Confluir" }

type Busca = { tipo?: string; ate?: string; ver?: string }

export default async function ControleEnvioPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await requirePermissao("filiacao_receitas", ["filiacao_gestao"])
  const p = await searchParams
  const leituras = leiturasDaPagina("controle de envio")
  await leituras.ler("a criação automática da remessa do mês", garantirRemessas(), 0)
  const regras = await regrasRepasse()
  const tipos = regras.disponivel ? tiposControlados(regras) : []
  const tipo: TipoContribuicao = ehTipoContribuicao(p.tipo) && tipos.includes(p.tipo) ? p.tipo : (tipos[0] ?? "Associativa")
  const corrente = competenciaCorrente()
  const ateLido = Number(p.ate)
  const ate = competenciaValida(ateLido) && ateLido <= somarMeses(corrente, 1) ? ateLido : corrente
  const ver = p.ver === "todas" ? "todas" : "pendentes"

  const [quadro, pendencias, extrato, naoCumpridas, paradas] = await Promise.all([
    quadroRepasse({ tipo, ate, meses: 12 }),
    leituras.ler("as inclusões e exclusões a comunicar", contagemPendenciasDesconto(), new Map<string, { inclusoes: number; exclusoes: number }>()),
    leituras.ler("os depósitos achados no extrato", depositosNoExtrato(), null),
    leituras.ler("as exclusões não cumpridas", exclusoesNaoCumpridas(), []),
    leituras.ler("as cobranças automáticas paradas", cobrancasAutomaticasParadas(), []),
  ])
  const esgotadas = paradas.filter((x) => x.motivo === "esgotada")
  const semContato = paradas.filter((x) => x.motivo === "sem_contato")

  const link = (mudar: Partial<Busca>) => {
    const q = new URLSearchParams()
    const v = { tipo, ate: String(ate), ver, ...mudar }
    if (v.tipo && v.tipo !== tipos[0]) q.set("tipo", v.tipo)
    if (v.ate && Number(v.ate) !== corrente) q.set("ate", v.ate)
    if (v.ver === "todas") q.set("ver", "todas")
    const s = q.toString()
    return `/painel/filiados/receitas/controle${s ? `?${s}` : ""}`
  }

  // Resumo: em cada empresa, a pior situação entre as competências da janela.
  const pede = (s: SituacaoEnvio) => SITUACOES_COBRAR.includes(s) || SITUACOES_CONFERIR.includes(s)
  const contagem = new Map<SituacaoEnvio, number>()
  for (const l of quadro.linhas) for (const c of l.celulas) contagem.set(c.situacao, (contagem.get(c.situacao) ?? 0) + 1)
  const ultima = quadro.competencias.at(-1)!
  const ultimaPorSituacao = new Map<SituacaoEnvio, number>()
  for (const l of quadro.linhas) {
    const c = l.celulas.at(-1)!
    ultimaPorSituacao.set(c.situacao, (ultimaPorSituacao.get(c.situacao) ?? 0) + 1)
  }
  const comAlerta = quadro.linhas.reduce((s, l) => s + l.celulas.filter((c) => c.alerta).length, 0)
  const linhas =
    ver === "todas"
      ? quadro.linhas
      : quadro.linhas.filter((l) => l.celulas.some((c) => pede(c.situacao) || c.alerta) || pendencias.has(l.id))
  const totalInc = [...pendencias.values()].reduce((s, c) => s + c.inclusoes, 0)
  const totalExc = [...pendencias.values()].reduce((s, c) => s + c.exclusoes, 0)

  const tiles: { rotulo: string; valor: number; tom: keyof typeof CLASSE_TOM; detalhe: string }[] = [
    {
      rotulo: "Relações atrasadas",
      valor: contagem.get("atrasada") ?? 0,
      tom: "perigo",
      detalhe: `${ultimaPorSituacao.get("atrasada") ?? 0} em ${rotuloCompetencia(ultima)}`,
    },
    {
      rotulo: "Falta o depósito",
      valor: (contagem.get("falta_deposito") ?? 0) + (contagem.get("deposito_menor") ?? 0),
      tom: "perigo",
      detalhe: contagem.get("deposito_menor")
        ? `sem comprovante ou a menor (${contagem.get("deposito_menor")} a menor)`
        : "relação lançada, sem comprovante",
    },
    {
      rotulo: "Para conferir",
      valor: SITUACOES_CONFERIR.reduce((s, x) => s + (contagem.get(x) ?? 0), 0) + comAlerta,
      tom: "alerta",
      detalhe: comAlerta
        ? `valor diferente, falta lançar ou relação menor (${comAlerta} com !)`
        : "valor diferente, sem relação ou falta lançar",
    },
    {
      rotulo: `Em dia em ${rotuloCompetencia(ultima)}`,
      valor: (ultimaPorSituacao.get("paga") ?? 0) + (ultimaPorSituacao.get("sem_desconto") ?? 0),
      tom: "sucesso",
      detalhe: `de ${quadro.linhas.length} empresa(s)`,
    },
  ]

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/filiados/receitas">
            <ArrowLeft />
            Receitas
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Controle de envio</h1>
            <p className="text-muted-foreground mt-1 max-w-2xl text-sm">
              Quais fontes pagadoras já mandaram a relação de descontos e depositaram, mês a mês, e o que falta comunicar a
              elas sobre quem entrou e quem saiu.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {quadro.desde !== null && SITUACOES_COBRAR.reduce((s, x) => s + (contagem.get(x) ?? 0), 0) > 0 && (
              <Button asChild>
                <Link href="/painel/filiados/receitas/controle/cobrar">
                  <Send />
                  Cobrar atrasadas
                </Link>
              </Button>
            )}
            <Button variant="outline" asChild>
              <Link href="/painel/filiados/receitas/controle/contatos">
                <Contact />
                Contatos da folha
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/painel/filiados/receitas/controle/prazos">
                <Settings2 />
                Prazos e tipos
              </Link>
            </Button>
          </div>
        </div>
      </div>

      {!quadro.disponivel ? (
        <Alert>
          <AlertDescription>{AVISO_SQL_REPASSE}</AlertDescription>
        </Alert>
      ) : (
        <>
          {quadro.desde === null && (
            <Alert className="border-warning/50">
              <AlertDescription>
                O controle ainda não foi ativado: nada aparece como atrasado e as inclusões e exclusões não são listadas.
                Defina o mês de início em{" "}
                <Link href="/painel/filiados/receitas/controle/prazos" className="font-medium underline">
                  Prazos e tipos
                </Link>
                .
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {tiles.map((t) => (
              <Card key={t.rotulo}>
                <CardContent className="py-4">
                  <p className="text-muted-foreground text-xs">{t.rotulo}</p>
                  <p className={cn("mt-1 text-2xl font-semibold tabular-nums", t.valor > 0 && t.tom === "perigo" && "text-destructive", t.valor > 0 && t.tom === "alerta" && "text-warning-fg", t.tom === "sucesso" && "text-success-fg")}>
                    {t.valor.toLocaleString("pt-BR")}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-xs">{t.detalhe}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <FalhaDeLeitura falhas={leituras.falhas} />
          {paradas.length > 0 && (
            <Alert className="border-warning/50">
              <AlertDescription className="grid gap-2">
                {esgotadas.length > 0 && (
                  <div className="grid gap-0.5">
                    <span className="font-medium">
                      A cobrança automática se esgotou em {esgotadas.length} empresa(s): as {MAX_COBRANCAS_AUTOMATICAS} cobranças
                      saíram e nada chegou. Ligue, cobre à mão ou mande um ofício.
                    </span>
                    <ul className="grid gap-0.5 pl-4 text-sm">
                      {esgotadas.map((x) => (
                        <li key={x.empresaId}>
                          <Link
                            href={`/painel/filiados/receitas/controle/${x.empresaId}?${new URLSearchParams({ tipo: x.competencias[0].tipo, c: String(x.competencias[0].competencia) })}`}
                            className="font-medium underline"
                          >
                            {x.nome}
                          </Link>{" "}
                          <span className="text-muted-foreground">
                            ({x.competencias
                              .map((c) => `${rotuloCompetencia(c.competencia)}${c.tipo === "Associativa" ? "" : ` ${c.tipo.toLowerCase()}`}`)
                              .join(", ")})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {semContato.length > 0 && (
                  <div className="grid gap-0.5">
                    <span className="font-medium">
                      {semContato.length} empresa(s) em atraso não recebem a cobrança automática por não terem contato da folha com
                      e-mail:
                    </span>
                    <span className="text-sm">
                      {semContato.map((x, i) => (
                        <span key={x.empresaId}>
                          {i > 0 && ", "}
                          <Link href={`/painel/filiados/receitas/controle/${x.empresaId}`} className="underline">
                            {x.nome}
                          </Link>
                        </span>
                      ))}
                      . Cadastre em{" "}
                      <Link href="/painel/filiados/receitas/controle/contatos" className="font-medium underline">
                        Contatos da folha
                      </Link>
                      .
                    </span>
                  </div>
                )}
              </AlertDescription>
            </Alert>
          )}

          {naoCumpridas.length > 0 && (
            <Alert className="border-warning/50">
              <AlertDescription className="grid gap-1">
                <span className="font-medium">
                  {naoCumpridas.length} pessoa(s) comunicadas como &quot;excluir o desconto&quot; continuam sendo descontadas:
                </span>
                {[...new Map(naoCumpridas.map((n) => [n.empresaId, n.empresa])).entries()].map(([id, nome]) => {
                  const daEmpresa = naoCumpridas.filter((n) => n.empresaId === id)
                  return (
                    <div key={id} className="grid gap-0.5 text-sm">
                      <span>
                        <Link href={`/painel/filiados/receitas/controle/${id}#inclusoes`} className="font-medium underline">
                          {nome}
                        </Link>{" "}
                        (na relação de {rotuloCompetencia(daEmpresa[0].ultima)}):
                      </span>
                      <ul className="grid gap-0.5 pl-4">
                        {daEmpresa.map((n) => (
                          <li key={`${n.filiadoId}-${n.desde}`} className="flex flex-wrap items-baseline gap-x-2">
                            <span>{n.nome}</span>
                            {n.valorIndevido > 0 && (
                              <>
                                <span className="text-muted-foreground tabular-nums">
                                  {formatarMoeda(n.valorIndevido)} descontado(s) depois da exclusão (
                                  {n.indevidos.map((x) => rotuloCompetencia(x.competencia)).join(", ")})
                                </span>
                                <Link
                                  href={`/painel/filiados/reembolsos/novo?${new URLSearchParams({
                                    filiado: n.filiadoId,
                                    tipo: "cobranca_indevida",
                                    valor: n.valorIndevido.toFixed(2),
                                    justificativa: `Devolução da contribuição associativa descontada por ${nome} depois da exclusão comunicada em ${rotuloCompetencia(n.desde)}: ${n.indevidos.map((x) => `${rotuloCompetencia(x.competencia)} (${formatarMoeda(x.valor)})`).join(", ")}.`,
                                  })}`}
                                  className="font-medium underline"
                                >
                                  Gerar reembolso
                                </Link>
                              </>
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )
                })}
                <span className="text-muted-foreground text-xs">
                  O que foi descontado depois da exclusão é de quem saiu: cobre a empresa para parar o desconto e devolva o valor
                  pelo reembolso (tipo Cobrança indevida), já preenchido pelo link.
                </span>
              </AlertDescription>
            </Alert>
          )}
          {extrato && extrato.sugestoes.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Depósitos achados no extrato</CardTitle>
                <CardDescription>
                  Créditos do extrato bancário que parecem ser o depósito de uma relação lançada sem comprovante. Os
                  marcados são os muito prováveis, sem disputa com outra relação. Confira e confirme.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <DepositosExtrato sugestoes={sugestoesParaTela(extrato.sugestoes)} />
              </CardContent>
            </Card>
          )}
          {extrato?.disponivel && (contagem.get("falta_deposito") ?? 0) > 0 && extrato.sugestoes.length === 0 && (
            <p className="text-muted-foreground text-xs">
              {extrato.ultimoExtrato
                ? `Nenhum crédito do extrato bancário casou com as relações sem depósito. Último extrato importado até ${formatarData(extrato.ultimoExtrato)}.`
                : "Nenhum extrato bancário importado. Com o extrato da conta que recebe as contribuições em Financeiro → Conciliação, o Confluir sugere aqui os depósitos de cada empresa."}
            </p>
          )}
          {quadro.desde !== null && (totalInc > 0 || totalExc > 0) && (
            <Alert>
              <AlertDescription className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-medium">A comunicar às empresas:</span>
                <span className="inline-flex items-center gap-1">
                  <UserPlus className="size-4" /> {totalInc} inclusão(ões)
                </span>
                <span className="inline-flex items-center gap-1">
                  <UserMinus className="size-4" /> {totalExc} exclusão(ões)
                </span>
                <span className="text-muted-foreground">em {pendencias.size} empresa(s), marcadas no quadro abaixo.</span>
              </AlertDescription>
            </Alert>
          )}

          <Card>
            <CardHeader className="gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base">Contribuição {tipo.toLowerCase()}</CardTitle>
                  <CardDescription>
                    {rotuloCompetencia(quadro.competencias[0])} a {rotuloCompetencia(ultima)} ·{" "}
                    {ver === "todas" ? `${quadro.linhas.length} empresa(s)` : `${linhas.length} de ${quadro.linhas.length} empresa(s) com algo a fazer`}
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {tipos.length > 1 && (
                    <div className="bg-muted flex rounded-md p-0.5">
                      {tipos.map((t) => (
                        <Link
                          key={t}
                          href={link({ tipo: t })}
                          className={cn("rounded px-2.5 py-1 text-xs font-medium", t === tipo ? "bg-background shadow-sm" : "text-muted-foreground")}
                        >
                          {t}
                        </Link>
                      ))}
                    </div>
                  )}
                  <div className="bg-muted flex rounded-md p-0.5">
                    {(["pendentes", "todas"] as const).map((v) => (
                      <Link
                        key={v}
                        href={link({ ver: v })}
                        className={cn("rounded px-2.5 py-1 text-xs font-medium", v === ver ? "bg-background shadow-sm" : "text-muted-foreground")}
                      >
                        {v === "pendentes" ? "Com algo a fazer" : "Todas"}
                      </Link>
                    ))}
                  </div>
                  <div className="flex">
                    <Button variant="outline" size="icon" className="size-8" asChild>
                      <Link href={link({ ate: String(somarMeses(ate, -12)) })} aria-label="12 meses antes">
                        <ChevronLeft />
                      </Link>
                    </Button>
                    {ate < corrente && (
                      <Button variant="outline" size="icon" className="ml-1 size-8" asChild>
                        <Link href={link({ ate: String(Math.min(somarMeses(ate, 12), corrente)) })} aria-label="12 meses depois">
                          <ChevronRight />
                        </Link>
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {linhas.length === 0 ? (
                <p className="text-muted-foreground py-6 text-center text-sm">
                  {quadro.linhas.length === 0
                    ? "Nenhuma fonte pagadora com filiados ativos para este tipo."
                    : "Nada a fazer: todas as empresas estão em dia nesta janela."}
                </p>
              ) : (
                <div className="-mx-6 overflow-x-auto px-6">
                  <table className="w-full border-separate border-spacing-1 text-sm">
                    <thead>
                      <tr>
                        <th className="bg-card sticky left-0 z-10 min-w-56 text-left text-xs font-medium">Empresa</th>
                        {quadro.competencias.map((c) => (
                          <th key={c} className="text-muted-foreground text-center text-xs font-normal">
                            {rotuloCurto(c)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {linhas.map((l) => {
                        const pend = pendencias.get(l.id)
                        return (
                          <tr key={l.id}>
                            <td className="bg-card sticky left-0 z-10 pr-2 align-middle">
                              <Link href={`/painel/filiados/receitas/controle/${l.id}?tipo=${tipo}`} className="font-medium hover:underline">
                                {l.nome}
                              </Link>
                              <p className="text-muted-foreground text-xs">
                                {l.filiadosAtivos} ativo(s)
                                {l.grupo && ` · grupo ${l.grupo.nome}`}
                                {l.regra.controla && ` · relação até dia ${l.regra.diaEnvio}`}
                                {l.regra.excecao && " · regra própria"}
                                {l.semValores && ` · sem valores desde ${rotuloCompetencia(l.semValores.desde)}`}
                                {tipo !== "Associativa" && l.regra.controla && ` · ${rotuloMeses(l.regra.meses)}`}
                              </p>
                              {pend && (
                                <p className="text-primary text-xs font-medium">
                                  {pend.inclusoes > 0 && `${pend.inclusoes} a incluir`}
                                  {pend.inclusoes > 0 && pend.exclusoes > 0 && " · "}
                                  {pend.exclusoes > 0 && `${pend.exclusoes} a excluir`}
                                </p>
                              )}
                            </td>
                            {l.celulas.map((c) => (
                              <td key={c.competencia}>
                                <CelulaSituacao celula={c} href={`/painel/filiados/receitas/controle/${l.id}?tipo=${tipo}&c=${c.competencia}`} />
                              </td>
                            ))}
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
              <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                {(["atrasada", "falta_deposito", "deposito_menor", "divergente", "recebida_fora", "aguardando", "recebida", "paga", "sem_desconto", "sem_repasse"] as const).map((s) => (
                  <span key={s} className="text-muted-foreground inline-flex items-center gap-1.5 text-xs" title={ROTULO_SITUACAO[s].explicacao}>
                    <span className={cn("size-3 rounded-sm border", CLASSE_TOM[ROTULO_SITUACAO[s].tom])} />
                    {ROTULO_SITUACAO[s].rotulo}
                  </span>
                ))}
              </div>
              {quadro.desde !== null && (
                <p className="text-muted-foreground mt-3 text-xs">
                  Controle desde {rotuloCompetencia(quadro.desde)}: competências anteriores não contam como atraso. Hoje é{" "}
                  {formatarData(quadro.hoje)}.
                </p>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
