import type { Metadata } from "next"
import Link from "next/link"
import { TileIndicador } from "@/components/graficos/tile"
import { hojeSP } from "@/lib/db/comum"
import { hhmm } from "@/lib/horas"
import { ChevronLeft, ChevronRight, Clock4 } from "lucide-react"

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { TabelaDocumentosPessoal } from "@/components/tabela-documentos-pessoal"
import {
  LegendaLinhaDoDia,
  LinhaDoDia,
  dataBr,
  deslocarMes,
  mesAtualSP,
  rotuloMes,
  textoOndeCaiu,
} from "@/components/pessoal/uso-linha-do-dia"
import { Button } from "@/components/ui/button"
import { VoltarPerfil } from "@/components/voltar-perfil"
import { requireSessaoPainel } from "@/lib/auth"
import { exigirFuncionario } from "@/lib/db/perfil"
import { meusDocumentosPessoal } from "@/lib/db/pessoal"
import { faixasHoraExtra } from "@/lib/db/ponto-config"
import { meusAjustesDePonto } from "@/lib/db/ponto-marcacoes"
import { formatarDataHora } from "@/lib/formato"
import { descreverAjuste } from "@/lib/ponto-marcacoes-ajuste"
import { lerPaginacao } from "@/lib/paginacao"
import { competenciaValida, hojeEmSaoPaulo, usoForaDoFuncionario } from "@/lib/db/uso-fora-expediente"
import { acertosDoFuncionario } from "@/lib/db/ponto-acertos"
import { AcertosBancoCard } from "@/components/pessoal/acertos-banco-card"
import { limitesJornada, listarAutorizacoes } from "@/lib/db/ponto-autorizacoes"
import { diasParaJustificar, motivosJustificativa } from "@/lib/db/ponto-justificativas"
import { ROTULO_SITUACAO_JUSTIFICATIVA, rotuloDia } from "@/lib/ponto-ocorrencias"
import { Badge } from "@/components/ui/badge"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { JustificarDiaForm, JustificarVariosDiasForm } from "./justificativas"
import { CienciaEspelhoForm } from "./ciencia"
import { cienciasDoFuncionario } from "@/lib/db/ponto-ciencia"
import { ROTULO_CIENCIA, cienciaAFazer } from "@/lib/ponto-ciencia"
import { periodoAutorizacao, situacaoAutorizacao, textoMinutosHE } from "@/lib/ponto-autorizacoes"
import { JANELA_MOTIVO_DIAS, TOLERANCIA_DIARIA_MIN, podeInformarMotivo, textoMinutos } from "@/lib/uso-fora-expediente"

import { MotivoUsoDoDia } from "./motivo-uso"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { minhasCompensacoes } from "@/lib/db/ponto-compensacoes"
import { avisoSaldoCompensacao, ROTULO_SITUACAO_COMPENSACAO, textoPeriodoCompensacao } from "@/lib/ponto-compensacao"
import { CancelarCompensacaoBotao, PedirCompensacaoForm } from "./compensacao"

export const metadata: Metadata = { title: "Meu controle de ponto — Confluir" }

/** Autosserviço: espelhos de ponto liberados para o próprio funcionário. */
export default async function MeuPontoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sessao = await requireSessaoPainel()
  // Área de funcionário: diretor e demais usuários sem vínculo com o sindicato voltam ao perfil.
  await exigirFuncionario(sessao.usuario.id as string)
  const [{ pontos }, faixas, ajustes, acertos, minhasHE, limitesHE, meusDias, motivos, minhaCiencia, minhasComp] = await Promise.all([
    meusDocumentosPessoal(sessao.usuario.id),
    faixasHoraExtra(),
    meusAjustesDePonto(String(sessao.usuario.id)),
    acertosDoFuncionario(String(sessao.usuario.id)).catch(() => []),
    listarAutorizacoes({ funcionarioIds: [String(sessao.usuario.id)], desde: hojeSP() }).catch(() => ({ disponivel: false, autorizacoes: [] })),
    limitesJornada(),
    diasParaJustificar([String(sessao.usuario.id)]).catch(() => ({ disponivel: false, dias: [], semJornada: [] })),
    motivosJustificativa().catch(() => []),
    cienciasDoFuncionario(String(sessao.usuario.id)).catch(() => ({ disponivel: false, espelhos: [] })),
    minhasCompensacoes(String(sessao.usuario.id)).catch(() => ({ disponivel: false, compensacoes: [] })),
  ])
  // Compensação do banco de horas (19/12/2026): o saldo é o do espelho liberado mais recente — só referência.
  const avisoSaldo = avisoSaldoCompensacao(
    pontos[0]?.horas ? { remessa: pontos[0].remessaNome, saldo70: pontos[0].horas.saldo70, saldo100: pontos[0].horas.saldo100 } : null
  )
  // Ciência do espelho (Onda 4, 29/11/2026): os que pedem resposta primeiro; os já respondidos, os 6 mais recentes.
  const cienciaPendente = minhaCiencia.espelhos.filter((e) => cienciaAFazer(e.situacao))
  const cienciaFeita = minhaCiencia.espelhos.filter((e) => !cienciaAFazer(e.situacao)).slice(0, 6)
  // Dias do ponto para justificar (Onda B, 29/11/2026): pendentes e recusados primeiro.
  const ordem = { recusada: 0, pendente: 1, enviada: 2, aprovada: 3 } as const
  const diasJust = [...meusDias.dias].sort((a, b) => ordem[a.situacao] - ordem[b.situacao] || a.data.localeCompare(b.data))
  const aJustificar = diasJust.filter((d) => d.situacao === "pendente" || d.situacao === "recusada")
  const rotuloMotivo = (c: string) => motivos.find((m) => m.chave === c)?.rotulo ?? c
  // Horas extras autorizadas para a pessoa (Onda A do ponto, 29/11/2026): vigentes e próximas.
  const heAutorizadas = minhasHE.autorizacoes.filter((a) => !a.canceladaEm)
  const params = await searchParams
  const paginacao = lerPaginacao(params, 10)
  // Uso do sistema fora do horário (só de quem tem jornada vinculada).
  const mesAtual = mesAtualSP()
  const mesUso = competenciaValida(params.uso) ?? mesAtual
  const uso = await usoForaDoFuncionario(String(sessao.usuario.id), mesUso).catch(() => null)
  const hoje = hojeEmSaoPaulo()

  // Indicadores (padrão de 3 níveis): horas extras e banco, só dos espelhos liberados.
  const anoAtual = hojeSP().slice(0, 4)
  const anoDe = (nome: string | null, criado: string | null) => /(20\d{2})/.exec(nome ?? "")?.[1] ?? (criado ?? "").slice(0, 4)
  const doAno = pontos.filter((p) => anoDe(p.remessaNome, p.created_at) === anoAtual)
  const heAno = doAno.reduce((s, p) => s + (p.horas?.he70 ?? 0) + (p.horas?.he100 ?? 0), 0)
  const he100Ano = doAno.reduce((s, p) => s + (p.horas?.he100 ?? 0), 0)
  const h = (v: number) => hhmm(v)
  return (
    <>
      <VoltarPerfil />
      <CabecalhoPagina titulo="Meu controle de ponto">
        Espelhos de ponto liberados pelo departamento de pessoal.
      </CabecalhoPagina>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <TileIndicador rotulo={`Horas extras em ${anoAtual}`} valor={h(heAno)} nota={`${h(he100Ano)} a ${faixas["100"]}`} />
        <TileIndicador
          rotulo="Meses com horas extras"
          valor={`${doAno.filter((p) => (p.horas?.he70 ?? 0) + (p.horas?.he100 ?? 0) > 0).length} de ${doAno.length}`}
        />
        <TileIndicador
          rotulo="Saldo de horas extras"
          valor={h(pontos[0]?.horas?.saldo ?? 0)}
          nota={
            pontos[0]?.horas
              ? `${h(pontos[0].horas.saldo70)} a ${faixas["70"]} · ${h(pontos[0].horas.saldo100)} a ${faixas["100"]} · ${pontos[0].remessaNome ?? ""}`
              : undefined
          }
        />
      </section>

      {aJustificar.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {aJustificar.length} dia(s) do seu ponto pedem justificativa
            {aJustificar.some((d) => d.vencida) ? " — há prazo vencido" : `, até ${aJustificar[0].prazo.split("-").reverse().join("/")}`}.{" "}
            <a href="#justificativas" className="underline underline-offset-4">
              Justificar
            </a>
          </AlertDescription>
        </Alert>
      )}

      {cienciaPendente.length > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {cienciaPendente.length === 1 ? `O espelho de ${cienciaPendente[0].remessaNome} espera` : `${cienciaPendente.length} espelhos esperam`} a sua ciência.{" "}
            <a href="#ciencia" className="underline underline-offset-4">
              Conferir e responder
            </a>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Espelhos de ponto</CardTitle>
            <Clock4 className="text-muted-foreground size-4" />
          </div>
          <CardDescription>
            {pontos.length} liberado{pontos.length === 1 ? "" : "s"}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <TabelaDocumentosPessoal
            documentos={pontos}
            vazio="Nenhum espelho de ponto liberado para você ainda."
            paginacao={paginacao}
            prefixo=""
            faixas={faixas}
            pdfGerado="/painel/perfil/ponto/espelho"
          />
        </CardContent>
      </Card>

      {(cienciaPendente.length > 0 || cienciaFeita.length > 0) && (
        <Card id="ciencia" className={`scroll-mt-20 ${cienciaPendente.length ? "border-warning/50" : ""}`}>
          <CardHeader>
            <CardTitle className="text-base">Ciência do espelho{cienciaPendente.length ? ` · ${cienciaPendente.length} a responder` : ""}</CardTitle>
            <CardDescription>
              Confira o espelho do mês (na lista acima) e responda: de acordo, ou contestar com o motivo — a contestação vai ao Pessoal, e a
              resposta chega aqui e no sino. Se o espelho for corrigido depois, a ciência é pedida de novo.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3">
            {cienciaPendente.map((e) => (
              <div key={e.registroId} className="grid gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-medium">{e.remessaNome}</span>
                  {e.situacao === "espelho_mudou" && <Badge variant="outline">o espelho mudou desde a sua resposta</Badge>}
                </div>
                {e.ultima?.respostaGestao && <p className="text-muted-foreground text-xs">Resposta do Pessoal à sua contestação: {e.ultima.respostaGestao}</p>}
                <details className="text-sm" open={cienciaPendente.length === 1}>
                  <summary className="cursor-pointer">
                    Ver o espelho: {e.dias.length} dia(s) · horas extras {h(e.horasRealizadas.he70)} a {faixas["70"]} e {h(e.horasRealizadas.he100)} a {faixas["100"]}
                  </summary>
                  {e.dias.length === 0 ? (
                    <p className="text-muted-foreground mt-2 text-xs">Sem as marcações dia a dia: confira pelo arquivo do espelho na lista acima.</p>
                  ) : (
                    <ul className="mt-2 grid gap-0.5 font-mono text-xs sm:grid-cols-2">
                      {e.dias.map((d) => (
                        <li key={d.data}>
                          {rotuloDia(d.data)} — {d.marcacoes.length ? d.marcacoes.join(" ") : "sem marcação"}
                          {d.ocorrencia && <span className="text-muted-foreground"> ({d.ocorrencia})</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                </details>
                <CienciaEspelhoForm registroId={e.registroId} remessaNome={e.remessaNome} hash={e.hashAtual} />
              </div>
            ))}
            {cienciaFeita.length > 0 && (
              <ul className="grid gap-2 text-sm">
                {cienciaFeita.map((e) => (
                  <li key={e.registroId} className="border-b pb-2 last:border-0">
                    <span className="font-medium">{e.remessaNome}</span> — {ROTULO_CIENCIA[e.situacao]}
                    {e.ultima && (
                      <span className="text-muted-foreground text-xs"> · {formatarDataHora(e.ultima.respondidoEm)}</span>
                    )}
                    {e.ultima?.motivo && <div className="text-muted-foreground text-xs whitespace-pre-wrap">Sua contestação: {e.ultima.motivo}</div>}
                    {e.ultima?.respostaGestao && <div className="text-xs">Resposta do Pessoal: {e.ultima.respostaGestao}</div>}
                    {e.situacao === "mantida" && (
                      <div className="mt-1">
                        <CienciaEspelhoForm registroId={e.registroId} remessaNome={e.remessaNome} hash={e.hashAtual} />
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {diasJust.length > 0 && (
        <Card id="justificativas" className={aJustificar.length ? "border-warning/50" : ""}>
          <CardHeader>
            <CardTitle className="text-base">
              Justificativas do ponto{aJustificar.length ? ` · ${aJustificar.length} a justificar` : ""}
            </CardTitle>
            <CardDescription>
              Dias do seu espelho com hora extra sem autorização prévia, marcação faltando, intervalo ou descanso abaixo do mínimo, jornada a
              menos ou ausência. Diga o que aconteceu até o prazo; o coordenador do seu departamento ou o Pessoal decide.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {aJustificar.length > 1 && (
              <details open={aJustificar.length >= 4}>
                <summary className="cursor-pointer text-sm font-medium">Justificar vários dias de uma vez ({aJustificar.length} a justificar)</summary>
                <div className="mt-2">
                  <JustificarVariosDiasForm
                    motivos={motivos}
                    dias={aJustificar.map((d) => ({
                      data: d.data,
                      rotulo: rotuloDia(d.data),
                      itens: d.itens.map((i) => i.texto),
                      recusada: d.situacao === "recusada",
                      prazo: d.prazo,
                      vencida: d.vencida,
                    }))}
                  />
                </div>
              </details>
            )}
            <ul className="grid gap-3">
              {diasJust.map((d) => (
                <li key={`${d.registroId}-${d.data}`} className="grid gap-2 border-b pb-3 last:border-0 last:pb-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{rotuloDia(d.data)}</span>
                    <Badge variant={d.situacao === "aprovada" ? "outline" : d.situacao === "enviada" ? "secondary" : "warning"}>
                      {ROTULO_SITUACAO_JUSTIFICATIVA[d.situacao]}
                    </Badge>
                    {(d.situacao === "pendente" || d.situacao === "recusada") && (
                      <span className={`text-xs ${d.vencida ? "text-destructive" : "text-muted-foreground"}`}>
                        {d.vencida ? "prazo vencido em" : "até"} {d.prazo.split("-").reverse().join("/")}
                      </span>
                    )}
                  </div>
                  <ul className="text-muted-foreground list-disc pl-5 text-sm">
                    {d.itens.map((i) => (
                      <li key={i.chave}>{i.texto}</li>
                    ))}
                  </ul>
                  {d.justificativa && (
                    <div className="text-sm">
                      {d.reaberta && (
                        <div className="text-warning-fg text-xs">
                          Esta justificativa foi aprovada, mas o dia ganhou uma ocorrência nova: justifique de novo.
                        </div>
                      )}
                      <span className="font-medium">Você justificou:</span> {rotuloMotivo(d.justificativa.motivo)}
                      {d.justificativa.texto ? ` — ${d.justificativa.texto}` : ""}
                      {d.justificativa.marcacoesPropostas?.length ? (
                        <div className="text-muted-foreground text-xs">Horários que você propôs: {d.justificativa.marcacoesPropostas.join(" ")}</div>
                      ) : null}
                      {d.justificativa.tratamento && (
                        <div className="text-success-fg text-xs">
                          {d.justificativa.tratamento.tipo === "abono"
                            ? "Dia abonado na aprovação."
                            : `Marcações corrigidas na aprovação para ${d.justificativa.tratamento.marcacoes.join(" ")}.`}{" "}
                          A original continua no histórico de ajustes, abaixo.
                        </div>
                      )}
                      {d.justificativa.decisaoObs && (
                        <div className={d.situacao === "recusada" ? "text-destructive" : "text-muted-foreground"}>
                          {d.situacao === "recusada" ? "Recusada" : "Observação"}
                          {d.justificativa.decididaPorNome ? ` por ${d.justificativa.decididaPorNome}` : ""}: {d.justificativa.decisaoObs}
                        </div>
                      )}
                    </div>
                  )}
                  {d.situacao !== "aprovada" &&
                    (d.situacao === "enviada" ? (
                      <details>
                        <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">Alterar a justificativa</summary>
                        <div className="mt-2">
                          <JustificarDiaForm
                            data={d.data}
                            motivos={motivos}
                            marcacoesAtuais={d.marcacoes}
                            inicial={
                              d.justificativa
                                ? { motivo: d.justificativa.motivo, texto: d.justificativa.texto, temAnexo: Boolean(d.justificativa.anexo), propostas: d.justificativa.marcacoesPropostas }
                                : undefined
                            }
                          />
                        </div>
                      </details>
                    ) : (
                      <JustificarDiaForm data={d.data} motivos={motivos} marcacoesAtuais={d.marcacoes} />
                    ))}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {minhasComp.disponivel && (
        <Card id="compensacao" className="scroll-mt-20">
          <CardHeader>
            <CardTitle className="text-base">Compensação do banco de horas</CardTitle>
            <CardDescription>
              Avise que vai deixar de vir (o dia inteiro ou parte dele) para abater o saldo positivo do banco de horas. Quem autoriza é o
              coordenador do seu departamento ou o departamento de pessoal. Peça antes do dia; pedido feito depois vai com o aviso de que
              foi informado depois.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {avisoSaldo && (
              <Alert variant="warning">
                <AlertDescription>{avisoSaldo}</AlertDescription>
              </Alert>
            )}
            <PedirCompensacaoForm hoje={hojeSP()} />
            {minhasComp.compensacoes.length > 0 && (
              <ul className="grid gap-2 border-t pt-3 text-sm">
                {minhasComp.compensacoes.map((c) => (
                  <li key={c.id} className="grid gap-1 border-b pb-2 last:border-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{rotuloDia(c.data)}</span>
                      <span className="text-muted-foreground">{textoPeriodoCompensacao(c)}</span>
                      <Badge variant={c.situacao === "autorizada" ? "outline" : c.situacao === "recusada" ? "warning" : "secondary"} className="whitespace-normal">
                        {ROTULO_SITUACAO_COMPENSACAO[c.situacao]}
                      </Badge>
                      {c.informadaDepois && <span className="text-warning-fg text-xs">informado depois</span>}
                      {(c.situacao === "aguardando" || (c.situacao === "autorizada" && c.data > hojeSP())) && <CancelarCompensacaoBotao id={c.id} />}
                    </div>
                    {c.observacao && <div className="text-muted-foreground text-xs">{c.observacao}</div>}
                    {c.decididoEm && (
                      <div className="text-muted-foreground text-xs">
                        {c.situacao === "autorizada" ? "Autorizada" : "Recusada"} por {c.decididoPorNome ?? "—"}
                        {c.decisaoObs ? `: ${c.decisaoObs}` : ""}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {heAutorizadas.length > 0 && (
        <Card id="horas-extras-autorizadas">
          <CardHeader>
            <CardTitle className="text-base">Horas extras autorizadas</CardTitle>
            <CardDescription>
              Nestes dias, a hora extra até o limite já está autorizada e não pede justificativa. Continuam pedindo: intervalo abaixo de{" "}
              {textoMinutosHE(limitesHE.intervaloMin)}, descanso entre jornadas abaixo de {textoMinutosHE(limitesHE.interjornadaMin)} e
              horas além das autorizadas.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2 text-sm">
              {heAutorizadas.map((a) => (
                <li key={a.id} className="border-b pb-2 last:border-0 last:pb-0">
                  <span className="font-medium">{periodoAutorizacao(a)}</span>
                  <span className="text-muted-foreground">
                    {" "}
                    · até {textoMinutosHE(a.limiteDiarioMin ?? limitesHE.heDiarioMin)} por dia
                    {a.dsrFeriado ? " · vale em domingo, folga e feriado" : ""}
                    {situacaoAutorizacao(a, hojeSP()) === "futura" ? " · próxima" : ""}
                  </span>
                  <div>{a.motivo}</div>
                  {a.autorizadoPorNome && <div className="text-muted-foreground text-xs">Autorizada por {a.autorizadoPorNome}</div>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <AcertosBancoCard acertos={acertos} faixas={faixas} />

      {uso?.disponivel && uso.jornada && (
        <Card id="uso-fora" className="scroll-mt-20">
          <CardHeader>
            <CardTitle className="text-base">Uso do sistema fora do expediente</CardTitle>
            <CardDescription>
              O tempo em que você usou o Confluir fora da sua jornada ({uso.jornada.nome}), com a aba aberta e em uso. O
              departamento de pessoal vê o mesmo. Se usou por um motivo (urgência, algo combinado com a chefia, plantão,
              compensação), informe: vale para hoje e para os últimos {JANELA_MOTIVO_DIAS} dias.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            <nav className="flex flex-wrap items-center gap-2 text-sm" aria-label="Mês do uso">
              <Button variant="outline" size="sm" asChild>
                <Link href={`/painel/perfil/ponto?uso=${deslocarMes(mesUso, -1)}#uso-fora`} aria-label="Mês anterior">
                  <ChevronLeft />
                </Link>
              </Button>
              <span className="min-w-36 text-center font-medium">{rotuloMes(mesUso).replace(/^./, (c) => c.toUpperCase())}</span>
              {mesUso < mesAtual ? (
                <Button variant="outline" size="sm" asChild>
                  <Link href={`/painel/perfil/ponto?uso=${deslocarMes(mesUso, 1)}#uso-fora`} aria-label="Mês seguinte">
                    <ChevronRight />
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" size="sm" disabled aria-label="Mês seguinte">
                  <ChevronRight />
                </Button>
              )}
            </nav>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              <span>
                Uso no mês: <strong>{textoMinutos(uso.resumo.total)}</strong>
              </span>
              <span>
                Fora do expediente: <strong>{textoMinutos(uso.resumo.foraTotal)}</strong> em {uso.resumo.diasComFora} dia(s)
              </span>
            </div>
            {uso.dias.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhum uso do sistema registrado neste mês.</p>
            ) : (
              <ul className="divide-y rounded-md border text-sm">
                {uso.dias.map((dia) => (
                  <li key={dia.data} className={`grid gap-1.5 px-3 py-2 ${dia.foraTotal === 0 ? "text-muted-foreground" : ""}`}>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="w-24 shrink-0 tabular-nums">
                        {dataBr(dia.data)} <span className="text-xs">{dia.nomeDia.slice(0, 3).toLowerCase()}</span>
                      </span>
                      <span className="min-w-40 flex-1">
                        <LinhaDoDia dia={dia} />
                      </span>
                      <span className="w-28 text-right text-xs tabular-nums">
                        {dia.foraTotal > 0 ? `${textoMinutos(dia.foraTotal)} fora` : "dentro da jornada"}
                      </span>
                    </div>
                    {dia.foraTotal > 0 && (
                      <div className="grid gap-1 pl-0 text-xs sm:pl-[6.75rem]">
                        <span>
                          {/* Férias, atestado…: o rótulo da ausência diz mais que "Férias ou afastamento". */}
                          {dia.situacao && dia.fora.afastado > 0 ? `${dia.situacao} · ` : ""}
                          {textoOndeCaiu(dia)}
                          {dia.considerado === 0 && " · na tolerância de " + TOLERANCIA_DIARIA_MIN + " min"}
                        </span>
                        {podeInformarMotivo(dia.data, hoje) ? (
                          <MotivoUsoDoDia
                            data={dia.data}
                            rotulo={uso.motivos.get(dia.data) ?? null}
                            atual={uso.justificativas.get(dia.data) ?? null}
                          />
                        ) : (
                          <span className="text-muted-foreground">
                            {uso.motivos.get(dia.data) ? `Motivo: ${uso.motivos.get(dia.data)}` : "Sem motivo informado"}
                          </span>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <LegendaLinhaDoDia />
          </CardContent>
        </Card>
      )}

      {ajustes.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Ajustes nas suas marcações</CardTitle>
            <CardDescription>
              O departamento de pessoal corrigiu estas marcações lidas do seu espelho de ponto. Cada linha mostra como
              estava e como ficou; a marcação original continua guardada. Se discordar de algum ajuste, fale com o
              departamento de pessoal.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {ajustes.map((m) => (
              <section key={m.registroId} className="grid gap-2">
                <h3 className="text-sm font-semibold">{m.remessa}</h3>
                <ul className="grid gap-2 text-sm">
                  {m.ajustes.map((a, i) => (
                    <li key={i} className="rounded-lg border px-3 py-2">
                      <span className="font-medium tabular-nums">{a.data.split("-").reverse().slice(0, 2).join("/")}</span>
                      {" · "}
                      {descreverAjuste(a)}
                      {a.motivo && <span className="block text-xs">Motivo: {a.motivo}</span>}
                      <span className="text-muted-foreground block text-xs">
                        {formatarDataHora(a.em)}
                        {a.porNome ? ` · ${a.porNome}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </CardContent>
        </Card>
      )}
    </>
  )
}
