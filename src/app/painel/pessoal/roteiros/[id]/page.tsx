import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, Check, CircleDashed, CircleSlash, ExternalLink, Minus } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { roteiroCompleto } from "@/lib/db/pessoal-roteiro"
import { prazosExperiencia, ROTULO_TIPO, rotuloAviso, rotuloMotivo, type ItemComMarca } from "@/lib/pessoal-roteiro"

import { AcoesItem, ConcluirForm, MotivoForm } from "../forms"

export const metadata: Metadata = { title: "Roteiro — Confluir" }

const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "—")
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })

function Icone({ estado }: { estado: ItemComMarca["estado"] }) {
  if (estado === "ok" || estado === "feito") return <Check className="text-success-fg size-4 shrink-0" />
  if (estado === "dispensado") return <CircleSlash className="text-muted-foreground size-4 shrink-0" />
  if (estado === "na") return <Minus className="text-muted-foreground size-4 shrink-0" />
  return <CircleDashed className="text-warning-fg size-4 shrink-0" />
}

/** Um roteiro de admissão ou desligamento (30/11/2026). */
export default async function RoteiroPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ novo?: string }> }) {
  await requirePermissao("pessoal_gestao")
  const { id } = await params
  const sp = await searchParams
  const c = await roteiroCompleto(id)
  if (!c) notFound()
  const { roteiro: r, vinculo: v } = c
  const concluido = Boolean(r.concluidoEm)
  const grupos = [...new Set(c.itens.map((i) => i.grupo))]
  const exp = r.tipo === "admissao" ? prazosExperiencia(v.admissao, v.dias1, v.dias2) : null
  const decisoes = Object.entries(r.marcas).filter(([k]) => k.startsWith("experiencia:"))

  return (
    <>
      <RotuloTrilha valores={{ roteiros: "Admissões e desligamentos", [id]: c.nome }} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/roteiros">
            <ArrowLeft />
            Admissões e desligamentos
          </Link>
        </Button>
        <h1 className="flex flex-wrap items-center gap-2 text-2xl font-semibold tracking-tight">
          {ROTULO_TIPO[r.tipo]}: {c.nome}
          {concluido ? (
            <Badge variant="outline" className="border-success/40 text-success-fg">
              Concluído
            </Badge>
          ) : (
            <Badge variant="outline">
              {c.resumo.resolvidos} de {c.resumo.total}
            </Badge>
          )}
        </h1>
        <p className="text-muted-foreground mt-1 text-sm">
          {[v.cargo, v.lotacao, v.matricula && `matrícula ${v.matricula}`, `admissão ${br(v.admissao)}`, v.demissao && `desligamento ${br(v.demissao)}`]
            .filter(Boolean)
            .join(" · ")}{" "}
          ·{" "}
          <Link href={`/painel/pessoal/${r.funcionarioId}`} className="text-primary hover:underline">
            ficha do funcionário
          </Link>
        </p>
      </div>

      {sp.novo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            {r.tipo === "admissao" ? "Admissão gravada." : "Desligamento gravado."} Os itens abaixo se marcam sozinhos à medida que forem feitos no
            sistema; os outros, marque aqui.
          </AlertDescription>
        </Alert>
      )}
      {concluido && (
        <Alert>
          <AlertDescription>
            Concluído em {quando(r.concluidoEm!)}
            {r.concluidoPor ? ` por ${c.nomes.get(r.concluidoPor) ?? "—"}` : ""}.
          </AlertDescription>
        </Alert>
      )}

      {r.tipo === "desligamento" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Motivo do desligamento</CardTitle>
            {v.motivo && (
              <CardDescription>
                {rotuloMotivo(v.motivo)}
                {v.aviso ? ` · aviso prévio ${rotuloAviso(v.aviso)?.toLowerCase()}` : ""}
              </CardDescription>
            )}
          </CardHeader>
          {!concluido && (
            <CardContent>
              <MotivoForm id={r.id} motivo={v.motivo} aviso={v.aviso} />
            </CardContent>
          )}
        </Card>
      )}

      {exp && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Contrato de experiência</CardTitle>
            <CardDescription>
              Primeiro período até {br(exp.fim1)}
              {exp.fim2 ? `; com a prorrogação, até ${br(exp.fim2)}` : " (sem prorrogação)"}. O aviso para decidir chega 10 dias antes, em Admissões e
              desligamentos e na caixa de entrada.
            </CardDescription>
          </CardHeader>
          {decisoes.length > 0 && (
            <CardContent className="text-sm">
              {decisoes.map(([k, m]) => (
                <p key={k}>
                  {k.endsWith("primeiro") ? "Fim do primeiro período" : "Fim da prorrogação"}: {m.obs} ({quando(m.em)}
                  {m.por ? `, ${c.nomes.get(m.por) ?? "—"}` : ""})
                </p>
              ))}
            </CardContent>
          )}
        </Card>
      )}

      {grupos.map((g) => (
        <Card key={g}>
          <CardHeader>
            <CardTitle className="text-base">{g}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-0">
            {c.itens
              .filter((i) => i.grupo === g)
              .map((i) => (
                <div key={i.chave} className="grid gap-2 border-b py-3 first:pt-0 last:border-0 last:pb-0 sm:grid-cols-[1fr_auto] sm:items-start">
                  <div className="flex gap-2">
                    <Icone estado={i.estado} />
                    <div className="min-w-0 text-sm">
                      <p className={`font-medium ${i.estado === "na" ? "text-muted-foreground" : ""}`}>
                        {i.titulo}
                        {i.modo === "auto" && i.estado !== "na" && <span className="text-muted-foreground ml-2 text-xs font-normal">conferido pelo sistema</span>}
                      </p>
                      {i.detalhe && <p className="text-muted-foreground text-xs">{i.detalhe}</p>}
                      {i.marca && (
                        <p className="text-xs">
                          {i.marca.situacao === "feito" ? "Feito" : "Dispensado"} em {quando(i.marca.em)}
                          {i.marca.por ? ` por ${c.nomes.get(i.marca.por) ?? "—"}` : ""}
                          {i.marca.obs ? ` — ${i.marca.obs}` : ""}
                        </p>
                      )}
                      {i.href && !concluido && i.estado === "falta" && (
                        <Link href={i.href} className="text-primary mt-1 inline-flex items-center gap-1 text-xs hover:underline">
                          Abrir onde se resolve <ExternalLink className="size-3" />
                        </Link>
                      )}
                    </div>
                  </div>
                  <AcoesItem id={r.id} chave={i.chave} marca={i.marca} concluido={concluido} falta={i.estado === "falta"} acao={i.acao} />
                </div>
              ))}
          </CardContent>
        </Card>
      ))}

      <ConcluirForm id={r.id} concluido={concluido} faltam={c.resumo.faltam} />
    </>
  )
}
