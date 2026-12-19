import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Paperclip } from "lucide-react"

import { TileIndicador } from "@/components/graficos/tile"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { requireSessaoPainel } from "@/lib/auth"
import { diasParaJustificar, motivosJustificativa, quemDecideJustificativas, type DiaParaJustificar } from "@/lib/db/ponto-justificativas"
import { formatarData } from "@/lib/formato"
import { justificativaDeSaude, pedeTratamento as pedeTratamentoRegra, ROTULO_SITUACAO_JUSTIFICATIVA, rotuloDia } from "@/lib/ponto-ocorrencias"

import { DecidirEmLoteForm, DecidirJustificativaForm, MotivosForm } from "./forms"
import { previaDoMes } from "@/lib/db/ponto-operacao"
import { textoMinutosHE } from "@/lib/ponto-autorizacoes"

export const metadata: Metadata = { title: "Justificativas do ponto — Confluir" }

const ABAS = [
  { chave: "decidir", rotulo: "A decidir" },
  { chave: "justificar", rotulo: "Sem justificativa" },
  { chave: "decididas", rotulo: "Decididas" },
] as const

/**
 * JUSTIFICATIVAS DO PONTO (ondas da operação do ponto, Onda B — 29/11/2026):
 * o que os funcionários responderam sobre os dias com ocorrência, para o
 * coordenador do departamento (a equipe) ou a gestão do Pessoal (todos)
 * decidir; e quem ainda não justificou, com o prazo.
 */
export default async function JustificativasPontoPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const sessao = await requireSessaoPainel()
  const sp = await searchParams
  const quem = await quemDecideJustificativas(sessao)
  if (!quem) {
    return (
      <>
        <h1 className="text-2xl font-semibold tracking-tight">Justificativas do ponto</h1>
        <Alert>
          <AlertDescription>
            Quem decide as justificativas é o coordenador do departamento ou a gestão do Pessoal. As suas estão em{" "}
            <Link href="/painel/perfil/ponto#justificativas" className="underline underline-offset-4">
              Meu perfil → Ponto
            </Link>
            .
          </AlertDescription>
        </Alert>
      </>
    )
  }
  const ehGestao = quem.papel === "pessoal"
  const [{ disponivel, dias: todosOsDias, semJornada }, motivos, previa] = await Promise.all([
    diasParaJustificar(quem.ids),
    motivosJustificativa(),
    previaDoMes(quem.ids).catch(() => ({ dias: [], registros: 0 })),
  ])
  // Saúde (Onda 3, 04/12/2026): o coordenador vê o motivo, nunca a explicação
  // nem a observação da decisão — tiradas aqui, no servidor, antes de ir à tela.
  const dias = ehGestao
    ? todosOsDias
    : todosOsDias.map((d) =>
        d.justificativa && justificativaDeSaude(d.justificativa.motivo, d.justificativa.historico, motivos)
          ? { ...d, justificativa: { ...d.justificativa, texto: null, decisaoObs: null, historico: [] } }
          : d
      )
  // Prévia do mês aberto (Onda 5, 29/11/2026): só a gestão e o coordenador veem.
  const naPrevia = sp.aba === "previa"
  const aba = ABAS.find((a) => a.chave === sp.aba)?.chave ?? "decidir"
  const grupos: Record<(typeof ABAS)[number]["chave"], DiaParaJustificar[]> = {
    decidir: dias.filter((d) => d.situacao === "enviada"),
    justificar: dias.filter((d) => d.situacao === "pendente" || d.situacao === "recusada").sort((a, b) => Number(b.vencida) - Number(a.vencida)),
    decididas: dias.filter((d) => d.situacao === "aprovada"),
  }
  const vencidas = grupos.justificar.filter((d) => d.vencida).length
  const motivo = (c: string) => motivos.find((m) => m.chave === c)
  // Decisão em lote (30/11/2026): só as que pedem o sim ou o não (sem horários propostos nem abono).
  const decidiveis = grupos.decidir.filter((d) => d.justificativa && d.justificativa.funcionarioId !== String(sessao.usuario.id))
  const pedeTratamento = (d: DiaParaJustificar) =>
    pedeTratamentoRegra({
      marcacoesPropostas: d.justificativa?.marcacoesPropostas ?? null,
      motivoAbona: motivo(d.justificativa?.motivo ?? "")?.abona === true,
      diaSemMarcacoes: d.marcacoes.length === 0,
    })
  const doLote = decidiveis.filter((d) => !pedeTratamento(d))
  const voltar = ehGestao ? { href: "/painel/pessoal/ponto", rotulo: "Controle de ponto" } : { href: "/painel?aba=coordenacao", rotulo: "Coordenação" }

  return (
    <>
      <RotuloTrilha valores={{ justificativas: "Justificativas" }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href={voltar.href}>
            <ArrowLeft />
            {voltar.rotulo}
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Justificativas do ponto</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Dias do espelho liberado com hora extra sem autorização prévia, condição inaceitável (intervalo, descanso, limite do dia),
          marcação faltando, jornada a menos ou ausência. O funcionário justifica no Meu perfil; aqui se decide.
          {!ehGestao && " Você vê a equipe dos departamentos que coordena."}
        </p>
        <p className="text-muted-foreground mt-1 text-xs">
          Pedidos para compensar o banco de horas (não vir o dia ou parte dele) ficam em{" "}
          <Link href="/painel/pessoal/ponto/compensacoes" className="underline underline-offset-4">
            Compensações do banco de horas
          </Link>
          .
        </p>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>A justificativa do ponto ainda não está ligada nesta entidade (falta aplicar a atualização do banco de dados).</AlertDescription>
        </Alert>
      )}
      {vencidas > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            {vencidas} dia(s) passaram do prazo sem justificativa. Veja em{" "}
            <Link href="?aba=justificar" className="underline underline-offset-4">
              Sem justificativa
            </Link>
            .
          </AlertDescription>
        </Alert>
      )}
      {ehGestao && semJornada.length > 0 && (
        <Alert>
          <AlertDescription>
            {semJornada.length} espelho(s) sem o quadro de horário: neles, hora extra e jornada a menos não são apuradas (só marcação
            faltando, intervalo, descanso e ausência).
          </AlertDescription>
        </Alert>
      )}

      <section className="grid gap-3 sm:grid-cols-3">
        <TileIndicador rotulo="A decidir" valor={String(grupos.decidir.length)} nota="justificativas enviadas" />
        <TileIndicador rotulo="Sem justificativa" valor={String(grupos.justificar.length)} nota={vencidas ? `${vencidas} com prazo vencido` : "dentro do prazo"} />
        <TileIndicador rotulo="Aprovadas" valor={String(grupos.decididas.length)} nota="nas remessas abertas" />
      </section>

      <nav className="flex flex-wrap gap-1 border-b text-sm" aria-label="Situação">
        {ABAS.map((a) => (
          <Link
            key={a.chave}
            scroll={false}
            href={`?aba=${a.chave}`}
            className={`-mb-px border-b-2 px-3 py-2 ${a.chave === aba ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground border-transparent"}`}
          >
            {a.rotulo}
            <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">{grupos[a.chave].length}</span>
          </Link>
        ))}
        <Link
          scroll={false}
          href="?aba=previa"
          className={`-mb-px border-b-2 px-3 py-2 ${naPrevia ? "border-primary font-medium" : "text-muted-foreground hover:text-foreground border-transparent"}`}
        >
          Prévia do mês
          <span className="text-muted-foreground ml-1.5 text-xs tabular-nums">{previa.dias.length}</span>
        </Link>
      </nav>

      {naPrevia ? (
        <div className="grid gap-3">
          <p className="text-muted-foreground text-sm">
            Ocorrências dos espelhos ainda não liberados (por exemplo, o AFD importado no meio do mês). O funcionário não vê esta prévia: ele só é
            cobrado quando o espelho é liberado. Dá para agir antes — autorizar a hora extra, conversar, corrigir uma marcação.
          </p>
          {previa.dias.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {previa.registros ? "Nenhuma ocorrência nos espelhos ainda não liberados." : "Nenhum espelho não liberado com marcações nas remessas abertas."}
            </p>
          ) : (
            <ul className="grid gap-2">
              {previa.dias.map((d) => (
                <li key={`${d.registroId}-${d.data}`} className="grid gap-1 rounded-lg border p-3 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span>
                      <Link href={`/painel/pessoal/ponto/funcionario/${d.funcionarioId}/${d.registroId}`} className="font-medium hover:underline">
                        {d.nome}
                      </Link>{" "}
                      <span className="text-muted-foreground">· {rotuloDia(d.data)} · {d.remessa}</span>
                    </span>
                    {d.heMin > 0 && <Badge variant={d.autorizacaoId ? "secondary" : "outline"}>{textoMinutosHE(d.heMin)} de hora extra{d.autorizacaoId ? " (autorizada)" : ""}</Badge>}
                  </div>
                  <ul className="text-muted-foreground list-disc pl-5 text-xs">
                    {d.itens.map((i, k) => (
                      <li key={k}>{i.texto}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : grupos[aba].length === 0 ? (
        <p className="text-muted-foreground text-sm">Nada aqui.</p>
      ) : (
        <>
        {aba === "decidir" && doLote.length > 1 && (
          <DecidirEmLoteForm
            deFora={decidiveis.length - doLote.length}
            itens={doLote.map((d) => ({
              id: d.justificativa!.id,
              nome: d.nome,
              rotulo: rotuloDia(d.data),
              motivo: motivo(d.justificativa!.motivo)?.rotulo ?? d.justificativa!.motivo,
              texto: d.justificativa!.texto,
              itens: d.itens.map((i) => i.texto),
              foraDoPrazo: d.justificativa!.foraDoPrazo,
            }))}
          />
        )}
        <ul className="grid gap-3">
          {grupos[aba].map((d) => {
            const j = d.justificativa
            const m = j ? motivo(j.motivo) : undefined
            return (
              <li key={`${d.registroId}-${d.data}`} className="grid gap-2 rounded-lg border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{d.nome}</span>
                  <span className="text-muted-foreground">· {rotuloDia(d.data)}</span>
                  <Badge variant={d.situacao === "aprovada" ? "outline" : d.situacao === "enviada" ? "secondary" : "warning"}>
                    {ROTULO_SITUACAO_JUSTIFICATIVA[d.situacao]}
                  </Badge>
                  {(d.situacao === "pendente" || d.situacao === "recusada") && (
                    <span className={`text-xs ${d.vencida ? "text-destructive" : "text-muted-foreground"}`}>
                      prazo {d.vencida ? "vencido em" : "até"} {d.prazo.split("-").reverse().join("/")}
                    </span>
                  )}
                  {j?.foraDoPrazo && <Badge variant="outline">enviada fora do prazo</Badge>}
                  {/* Compensação do banco (19/12/2026): sem pedido autorizado antes, foi informada depois. */}
                  {j?.motivo === "compensacao" && !d.compensacao && <Badge variant="warning">Compensação informada depois — sem pedido prévio</Badge>}
                  {d.compensacao && (
                    <Badge variant={d.compensacao.informadaDepois ? "warning" : "outline"}>
                      Compensação autorizada ({d.compensacao.periodo}){d.compensacao.informadaDepois ? " — informada depois" : ""}
                    </Badge>
                  )}
                  <Link href={`/painel/pessoal/ponto/${d.registroId}`} className="text-muted-foreground ml-auto text-xs hover:underline">
                    {d.remessa}
                  </Link>
                </div>
                <ul className="text-muted-foreground list-disc pl-5 text-sm">
                  {d.itens.map((i) => (
                    <li key={i.chave}>{i.texto}</li>
                  ))}
                </ul>
                {d.semOcorrenciaAgora && <p className="text-muted-foreground text-xs">O dia já não tem ocorrência (corrigido ou abonado).</p>}
                {j && (
                  <div className="grid gap-1 text-sm">
                    <div>
                      <span className="font-medium">{m?.rotulo ?? j.motivo}</span>
                      {j.texto ? ` — ${j.texto}` : ""}
                      {!ehGestao && justificativaDeSaude(j.motivo, [], motivos) && (
                        <span className="text-muted-foreground text-xs"> (explicação de saúde: só o Pessoal lê)</span>
                      )}
                    </div>
                    <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                      enviada em {formatarData(j.enviadaEm)}
                      {j.anexo &&
                        (ehGestao || !justificativaDeSaude(j.motivo, j.historico, motivos) ? (
                          <a href={`/painel/pessoal/ponto/justificativas/anexo/${j.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1 underline underline-offset-4">
                            <Paperclip className="size-3" />
                            comprovante
                          </a>
                        ) : (
                          <span>comprovante de saúde (só o Pessoal abre)</span>
                        ))}
                      {j.historico.length > 0 && <span>· {j.historico.length} envio(s) anterior(es)</span>}
                    </div>
                    {j.marcacoesPropostas?.length ? (
                      <div className="text-xs">
                        Horários propostos: <span className="font-mono">{j.marcacoesPropostas.join(" ")}</span>{" "}
                        <span className="text-muted-foreground">(hoje: {d.marcacoes.length ? d.marcacoes.join(" ") : "nenhuma marcação"})</span>
                      </div>
                    ) : null}
                    {j.tratamento && (
                      <div className="text-success-fg text-xs">
                        {j.tratamento.tipo === "abono" ? "Dia abonado" : `Marcações corrigidas para ${j.tratamento.marcacoes.join(" ")}`}
                        {j.tratamento.recalculado ? " · horas do mês recalculadas" : ""}
                        {j.tratamento.aviso ? ` · ${j.tratamento.aviso}` : ""}
                      </div>
                    )}
                    {j.decididaEm && (
                      <div className="text-muted-foreground text-xs">
                        {j.situacao === "aprovada" ? "Aprovada" : "Recusada"} por {j.decididaPorNome ?? "—"} em {formatarData(j.decididaEm)}
                        {j.decisaoObs ? `: ${j.decisaoObs}` : ""}
                        {d.reaberta ? " · o dia ganhou uma ocorrência nova e voltou a pedir justificativa" : ""}
                      </div>
                    )}
                  </div>
                )}
                {d.situacao === "enviada" && j && j.funcionarioId !== String(sessao.usuario.id) && (
                  <DecidirJustificativaForm
                    id={j.id}
                    marcacoesAtuais={d.marcacoes}
                    propostas={j.marcacoesPropostas}
                    podeAbonar={d.marcacoes.length === 0}
                    abonarPadrao={m?.abona === true}
                  />
                )}
              </li>
            )
          })}
        </ul>
        </>
      )}

      {ehGestao && disponivel && (
        <GrupoColapsavel titulo="Motivos da justificativa" descricao="A lista que o funcionário escolhe ao justificar: vale para toda a entidade.">
          <MotivosForm motivos={motivos} />
        </GrupoColapsavel>
      )}
    </>
  )
}
