import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { descreverParidade, minimoPorGenero, ROTULO_OBJETO } from "@/lib/congressos/eleicoes"
import { obterCongresso } from "@/lib/db/congressos"
import { dadosDaEleicaoB } from "@/lib/db/congressos-eleicoes"
import { formatarData, formatarDataHora } from "@/lib/formato"

import {
  AcoesCandidatura,
  AcoesUrna,
  ApurarEleicao,
  ApurarUrna,
  ExcluirEleicao,
  FormEleicao,
  InscreverCandidatura,
  NovaUrna,
  NovoFiscal,
  RemoverFiscal,
} from "../../../eleicoes-componentes"

export const metadata: Metadata = { title: "Eleição — Confluir" }

const SITUACAO: Record<string, string> = { inscrita: "Inscrita", homologada: "Homologada", impugnada: "Impugnada", retirada: "Retirada" }
const URNA: Record<string, string> = { preparada: "Preparada", aberta: "Aberta", encerrada: "Encerrada", apurada: "Apurada" }

/** Uma eleição: regras, candidaturas, fiscais, urnas, apuração e eleitos. */
export default async function EleicaoBPage({ params }: { params: Promise<{ id: string; eleicaoId: string }> }) {
  await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const { id, eleicaoId } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const d = await dadosDaEleicaoB(c, eleicaoId)
  if (!d) notFound()
  const e = d.eleicao
  const base = `/painel/representacao/congressos/${id}`
  const individual = e.candidatura === "individual"
  const concorrem = d.candidaturas.filter((ch) => ch.situacao === "inscrita" || ch.situacao === "homologada")
  const rotulo = (ch: { numero: number; nome: string }) => (individual ? `${ch.numero} · ${ch.nome}` : `Chapa ${ch.numero} · ${ch.nome}`)
  const porUrna = e.formaVoto === "urna"
  const eleitos = d.candidaturas.flatMap((ch) => ch.membros.filter((m) => m.eleito).map((m) => ({ ...m, chapa: ch })))
  const titulares = eleitos.filter((m) => m.condicao === "titular")
  const generoConta = (g: string) => titulares.filter((m) => (m.genero ?? "").toLowerCase().startsWith(g)).length
  const validos = [...d.parcial.values()].reduce((s, v) => s + v, 0)
  const nomeSeg = new Map(d.segmentos.map((s) => [s.id, s.nome]))
  const podeAclamar = !d.apurada && e.candidatura === "chapa" && e.chapaUnica === "aclamacao" && concorrem.length === 1

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, eleicoes: "Eleições", [eleicaoId]: e.nome }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
            {e.nome} <Badge variant="secondary">{ROTULO_OBJETO[e.objeto]}</Badge>
            {e.aclamadaEm ? <Badge variant="success">Aclamada</Badge> : d.apurada ? <Badge variant="success">Apurada</Badge> : null}
          </h1>
          <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
            {e.porSegmento
              ? `Por segmento, entre pares: ${Object.entries(e.vagasSegmento)
                  .map(([u, v]) => `${nomeSeg.get(u) ?? "segmento"} ${v}`)
                  .join(", ")}`
              : `${e.vagas} vaga(s)`}
            {e.suplentes ? ` · ${e.suplentes} suplente(s)${e.porSegmento ? " por segmento" : ""}` : ""} ·{" "}
            {individual ? "candidaturas individuais, os mais votados" : e.apuracao === "proporcional" ? `proporcional${e.barreira ? `, barreira de ${e.barreira}%` : ""}` : "a chapa mais votada leva todas"}
            {e.paridade ? ` · ${descreverParidade(e, (u) => nomeSeg.get(u) ?? "segmento")}` : ""} · {porUrna ? "voto secreto em urna" : "crachá"}
            {e.inscricaoInicio || e.inscricaoFim
              ? ` · inscrição ${e.inscricaoInicio ? `de ${formatarDataHora(e.inscricaoInicio)} ` : ""}${e.inscricaoFim ? `até ${formatarDataHora(e.inscricaoFim)}` : ""}`
              : ""}
            {e.posse === "data" && e.posseEm ? ` · posse em ${formatarData(e.posseEm)}` : " · posse imediata"}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`${base}/eleicoes`}>Eleições</Link>
        </Button>
      </div>

      {!d.apurada && (
        <details className="rounded-lg border p-3">
          <summary className="cursor-pointer text-sm font-medium">Regras da eleição</summary>
          <div className="mt-3 grid gap-3">
            <FormEleicao congressoId={id} id={e.id} inicial={e} segmentos={d.segmentos} />
            <ExcluirEleicao congressoId={id} id={e.id} />
          </div>
        </details>
      )}

      {/* Candidaturas */}
      <section className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{individual ? "Candidaturas" : "Chapas"}</h2>
          {!d.apurada &&
            (d.janela.aberta ? (
              <InscreverCandidatura
                congressoId={id}
                eleicaoId={e.id}
                individual={individual}
                candidatos={d.candidatos.filter((x) => !e.porSegmento || (x.unidadeId && e.vagasSegmento[x.unidadeId]))}
                vagas={e.vagas}
                suplentes={e.suplentes}
                paridade={e.paridade}
              />
            ) : (
              <span className="text-muted-foreground text-sm">{d.janela.motivo}</span>
            ))}
        </div>
        {d.candidaturas.length === 0 && <p className="text-muted-foreground text-sm">Nenhuma candidatura inscrita.</p>}
        {individual ? (
          d.candidaturas.length > 0 && (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12">Nº</TableHead>
                    <TableHead>Candidatura</TableHead>
                    {e.porSegmento && <TableHead>Segmento</TableHead>}
                    <TableHead>Situação</TableHead>
                    <TableHead className="text-right">Votos</TableHead>
                    {!d.apurada && <TableHead />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {d.candidaturas.map((ch) => {
                    const m = ch.membros[0]
                    return (
                      <TableRow key={ch.id}>
                        <TableCell className="tabular-nums">{ch.numero}</TableCell>
                        <TableCell>
                          <span className={m?.eleito ? "font-medium" : ""}>{ch.nome}</span>
                          {m?.eleito && <span className="text-emerald-700 dark:text-emerald-400"> · eleito(a){m.condicao === "suplente" ? " suplente" : ""}</span>}
                          {ch.motivo && <div className="text-muted-foreground text-xs">{ch.motivo}</div>}
                        </TableCell>
                        {e.porSegmento && <TableCell>{m?.base ?? "—"}</TableCell>}
                        <TableCell>
                          <Badge variant={ch.situacao === "impugnada" || ch.situacao === "retirada" ? "destructive" : "secondary"}>{SITUACAO[ch.situacao]}</Badge>
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{ch.votos ?? d.parcial.get(ch.id) ?? "—"}</TableCell>
                        {!d.apurada && (
                          <TableCell>
                            <AcoesCandidatura congressoId={id} eleicaoId={e.id} chapaId={ch.id} situacao={ch.situacao} />
                          </TableCell>
                        )}
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )
        ) : (
          <div className="grid gap-3">
            {d.candidaturas.map((ch) => (
              <Card key={ch.id}>
                <CardHeader>
                  <CardTitle className="flex flex-wrap items-center gap-2">
                    {rotulo(ch)}
                    <Badge variant={ch.situacao === "impugnada" || ch.situacao === "retirada" ? "destructive" : "secondary"}>{SITUACAO[ch.situacao]}</Badge>
                    {(ch.votos ?? d.parcial.get(ch.id)) !== undefined && (ch.votos ?? d.parcial.get(ch.id)) !== null && (
                      <Badge variant="outline">{ch.votos ?? d.parcial.get(ch.id)} voto(s)</Badge>
                    )}
                    {ch.vagasTitulares !== null && <Badge variant={ch.vagasTitulares ? "success" : "outline"}>{ch.vagasTitulares} vaga(s)</Badge>}
                    {d.apurada && ch.vagasTitulares === 0 && e.barreira > 0 && <span className="text-muted-foreground text-xs">abaixo da barreira ou sem quociente</span>}
                  </CardTitle>
                  <CardDescription>
                    Inscrita em {formatarDataHora(ch.inscritaEm)}
                    {ch.inscritaPor ? ` por ${ch.inscritaPor}` : ""}
                    {ch.motivo ? ` · ${ch.motivo}` : ""}
                  </CardDescription>
                </CardHeader>
                <CardContent className="grid gap-3">
                  <ol className="grid gap-0.5 text-sm sm:grid-cols-2">
                    {ch.membros.map((m) => (
                      <li key={m.id} className={m.eleito ? "font-medium" : ""}>
                        {m.condicao === "suplente" ? "Suplente " : ""}
                        {m.ordem}. {m.nome}
                        {m.cargo && <span className="text-muted-foreground"> · {m.cargo}</span>}
                        {m.base && <span className="text-muted-foreground"> · {m.base}</span>}
                        {m.eleito && <span className="text-emerald-700 dark:text-emerald-400"> · eleito(a)</span>}
                      </li>
                    ))}
                  </ol>
                  {d.fiscais.some((f) => f.chapaId === ch.id) && (
                    <div className="text-sm">
                      <span className="text-muted-foreground">Fiscais: </span>
                      {d.fiscais
                        .filter((f) => f.chapaId === ch.id)
                        .map((f) => (
                          <span key={f.id} className="mr-2 inline-flex items-center">
                            {f.nome}
                            {f.urnaId ? ` (${d.urnas.find((u) => u.id === f.urnaId)?.nome ?? "urna"})` : ""}
                            {!d.apurada && <RemoverFiscal congressoId={id} eleicaoId={e.id} id={f.id} nome={f.nome} />}
                          </span>
                        ))}
                    </div>
                  )}
                  {!d.apurada && <AcoesCandidatura congressoId={id} eleicaoId={e.id} chapaId={ch.id} situacao={ch.situacao} />}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Fiscais (chapas) */}
      {!individual && concorrem.length > 0 && !d.apurada && (
        <Card>
          <CardHeader>
            <CardTitle>Fiscais</CardTitle>
            <CardDescription>Cada chapa indica quem fiscaliza a eleição toda ou uma urna. O que o fiscal apontar vai nas ocorrências da apuração da urna; a foto do boletim, assinada pela mesa e pelos fiscais, se anexa em Folhas em papel.</CardDescription>
          </CardHeader>
          <CardContent>
            <NovoFiscal
              congressoId={id}
              eleicaoId={e.id}
              chapas={concorrem.map((ch) => ({ id: ch.id, rotulo: rotulo(ch) }))}
              urnas={d.urnas.map((u) => ({ id: u.id, nome: u.nome }))}
              candidatos={d.candidatos.map((x) => ({ id: x.id, nome: x.nome }))}
            />
          </CardContent>
        </Card>
      )}

      {/* Urnas */}
      {porUrna && (
        <Card>
          <CardHeader>
            <CardTitle>Urnas</CardTitle>
            <CardDescription>
              {d.votantes} de {d.aptos} aptos já votaram. O mesário registra cada votante na mesa da urna (uma vez por eleição, em qualquer urna) e entrega a cédula; na
              apuração, as cédulas são conferidas com os votantes.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {d.urnas.map((u) => (
              <div key={u.id} className="grid gap-2 rounded-lg border p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{u.nome}</span>
                  <Badge variant={u.situacao === "aberta" ? "success" : u.situacao === "apurada" ? "secondary" : "outline"}>{URNA[u.situacao]}</Badge>
                  {u.segmento && <Badge variant="outline">{u.segmento}</Badge>}
                  <span className="text-muted-foreground text-xs">
                    {[u.local, u.coordenadorNome ? `coord. ${u.coordenadorNome}` : null, `${u.votantes} votante(s)`].filter(Boolean).join(" · ")}
                  </span>
                  <span className="flex-1" />
                  {(u.situacao === "aberta" || u.situacao === "preparada") && (
                    <Button asChild size="sm" variant="outline">
                      <Link href={`${base}/eleicoes/${e.id}/urna/${u.id}`}>Mesa da urna</Link>
                    </Button>
                  )}
                </div>
                {!d.apurada && <AcoesUrna congressoId={id} eleicaoId={e.id} urnaId={u.id} situacao={u.situacao} votantes={u.votantes} />}
                {u.situacao === "encerrada" && !d.apurada && concorrem.length > 0 && (
                  <ApurarUrna congressoId={id} eleicaoId={e.id} urnaId={u.id} candidaturas={concorrem.map((ch) => ({ id: ch.id, rotulo: rotulo(ch) }))} votantes={u.votantes} />
                )}
                {u.situacao === "apurada" && (
                  <div className="grid gap-1 text-sm">
                    <div className="text-muted-foreground">
                      {u.cedulas} cédula(s) ·{" "}
                      {concorrem
                        .map((ch) => `${individual ? ch.numero : `chapa ${ch.numero}`}: ${u.votos[ch.id] ?? 0}`)
                        .concat([`brancos ${u.brancos ?? 0}`, `nulos ${u.nulos ?? 0}`])
                        .join(" · ")}
                    </div>
                    {u.problemas.map((p) => (
                      <div key={p} className="text-amber-700 dark:text-amber-400">
                        {p}
                      </div>
                    ))}
                    {u.ocorrencias && <div className="whitespace-pre-wrap">Ocorrências: {u.ocorrencias}</div>}
                  </div>
                )}
              </div>
            ))}
            {!d.apurada && <NovaUrna congressoId={id} eleicaoId={e.id} segmentos={e.porSegmento ? d.segmentos.filter((s) => e.vagasSegmento[s.id]) : null} proximo={d.urnas.length + 1} />}
          </CardContent>
        </Card>
      )}

      {/* Apuração */}
      {concorrem.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Apuração</CardTitle>
            <CardDescription>
              {d.apurada
                ? e.aclamadaEm
                  ? `Chapa aclamada em ${formatarDataHora(e.aclamadaEm)}${e.aclamacaoObs ? ` · ${e.aclamacaoObs}` : ""}.`
                  : `Apurada em ${formatarDataHora(e.apuradaEm!)}${e.brancos !== null ? ` · ${e.brancos} branco(s) e ${e.nulos ?? 0} nulo(s)` : ""}.`
                : porUrna
                  ? `Soma das urnas apuradas: ${validos} voto(s) nas candidaturas. Apure depois de todas as urnas.`
                  : "Lance a contagem do crachá erguido."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ApurarEleicao congressoId={id} eleicaoId={e.id} porUrna={porUrna} candidaturas={concorrem.map((ch) => ({ id: ch.id, rotulo: rotulo(ch) }))} apurada={d.apurada} podeAclamar={podeAclamar} />
          </CardContent>
        </Card>
      )}

      {/* Eleitos */}
      {eleitos.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Composição eleita · {titulares.length} titular(es)</CardTitle>
            <CardDescription>
              {generoConta("f")} mulher(es) e {generoConta("m")} homem(ns) entre os titulares
              {e.paridade ? (e.porSegmento ? ` · paridade de ${e.paridade}% aplicada dentro de cada segmento` : ` · mínimo exigido: ${minimoPorGenero(titulares.length, e.paridade)} de cada`) : ""}
              {e.posse === "data" && e.posseEm ? ` · posse em ${formatarData(e.posseEm)}` : " · posse imediata"}.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="grid gap-0.5 text-sm sm:grid-cols-2">
              {eleitos
                .sort((a, b) => (a.condicao === b.condicao ? 0 : a.condicao === "titular" ? -1 : 1))
                .map((m) => (
                  <li key={m.id}>
                    {m.nome}{" "}
                    <span className="text-muted-foreground">
                      · {m.condicao === "titular" ? "titular" : "suplente"}
                      {m.cargo ? ` · ${m.cargo}` : ""}
                      {!individual ? ` · chapa ${m.chapa.numero}` : ""}
                      {m.base ? ` · ${m.base}` : ""}
                    </span>
                  </li>
                ))}
            </ol>
          </CardContent>
        </Card>
      )}
    </>
  )
}
