import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { valor } from "@/lib/congressos/config"
import { conferirMesa, ROTULO_FORMA_MESA } from "@/lib/congressos/poderes"
import { normalizarGenero } from "@/lib/congressos/regras"
import { listarPrograma, obterCongresso } from "@/lib/db/congressos"
import { cargosConfigurados, listarMesas } from "@/lib/db/congressos-poderes"
import { formatarDataHora } from "@/lib/formato"

import { AcoesMesa, DecidirMesa, NovaMesa, NovoMembro, RemoverMembro, SubstituirMembro } from "../../poderes-componentes"

export const metadata: Metadata = { title: "Mesa diretora — Confluir" }

const REGRA: Record<string, string> = {
  indicada: "indicada (instala sem votação)",
  referendada: "indicada e referendada pela plenária",
  eleita: "eleita pela plenária",
}

/** Mesa diretora do congresso (ou de cada sessão): composição, decisão da plenária e substituições. */
export default async function MesaDiretoraPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const [mesas, programa] = await Promise.all([listarMesas(c), listarPrograma(c.id)])
  const cargos = cargosConfigurados(c)
  const regra = valor<string>(c.config, "plenaria.mesa") ?? "referendada"
  const porSessao = valor(c.config, "plenaria.mesa_por_sessao") === true
  const base = `/painel/representacao/congressos/${id}`
  const ordem = (m: (typeof mesas)[number]) => (m.situacao === "rejeitada" ? 2 : m.sessaoId ? 1 : 0)
  const lista = [...mesas].sort((a, b) => ordem(a) - ordem(b))
  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, mesa: "Mesa diretora" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mesa diretora</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Pela configuração, a mesa é {REGRA[regra] ?? regra}
            {porSessao ? " e pode mudar a cada sessão" : ", uma só para o congresso"}. Funções: {cargos.join(", ") || "livres"}. A mesa em vigor aparece no telão e no
            relatório final.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/plenaria`}>Mesa da plenária</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/telao`} target="_blank">
              Telão
            </Link>
          </Button>
        </div>
      </div>

      {/* Mesa única: com uma composição em vigor (proposta ou instalada), troca-se gente por substituição, não por outra mesa. */}
      {(porSessao || !lista.some((m) => m.situacao !== "rejeitada")) && (
        <NovaMesa congressoId={id} sessoes={porSessao ? programa.sessoes.map((s) => ({ id: s.id, titulo: s.titulo })) : null} />
      )}

      {!lista.length && <p className="text-muted-foreground text-sm">Nenhuma composição ainda.</p>}
      {lista.map((m) => {
        const ativos = m.membros.filter((x) => !x.saiuEm)
        const avisos = m.situacao === "rejeitada" ? [] : conferirMesa(m.membros, cargos)
        const mulheres = ativos.filter((x) => normalizarGenero(x.genero) === "feminino").length
        const homens = ativos.filter((x) => normalizarGenero(x.genero) === "masculino").length
        return (
          <Card key={m.id} className={m.situacao === "rejeitada" ? "opacity-70" : undefined}>
            <CardHeader>
              <CardTitle className="flex flex-wrap items-center gap-2">
                {m.sessao ? `Mesa · ${m.sessao}` : "Mesa do congresso"}
                <Badge variant={m.situacao === "instalada" ? "success" : m.situacao === "rejeitada" ? "destructive" : "secondary"}>
                  {m.situacao === "instalada" ? "Instalada" : m.situacao === "rejeitada" ? "Rejeitada" : "Proposta"}
                </Badge>
                {m.situacao !== "proposta" && <Badge variant="outline">{ROTULO_FORMA_MESA[m.forma]}</Badge>}
              </CardTitle>
              <CardDescription>
                {m.indicadaPor ? `Indicada por ${m.indicadaPor}. ` : ""}
                {m.decididaEm ? `Decidida em ${formatarDataHora(m.decididaEm)}` : ""}
                {m.favor !== null ? ` · ${m.favor} a favor, ${m.contra ?? 0} contra, ${m.abstencoes ?? 0} abstenção(ões)` : ""}
                {m.obs ? ` · ${m.obs}` : ""}
                {ativos.length ? ` · ${mulheres} mulher(es) e ${homens} homem(ns)` : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3">
              <ul className="grid gap-1">
                {m.membros.map((x) => (
                  <li key={x.id} className={`flex flex-wrap items-center gap-2 text-sm ${x.saiuEm ? "text-muted-foreground line-through" : ""}`}>
                    <span className="w-32 shrink-0 font-medium">{x.cargo}</span>
                    <span className="flex-1">
                      {x.nome}
                      {!x.participanteId && <span className="text-muted-foreground"> · convidado</span>}
                      {x.substituiuId && <span className="text-muted-foreground no-underline"> · entrou em {formatarDataHora(x.entrouEm)}</span>}
                    </span>
                    {x.saiuEm && (
                      <span className="text-xs no-underline">
                        saiu em {formatarDataHora(x.saiuEm)}
                        {x.saidaMotivo ? `: ${x.saidaMotivo}` : ""}
                      </span>
                    )}
                    {m.situacao === "proposta" && <RemoverMembro congressoId={id} membroId={x.id} nome={x.nome} />}
                    {m.situacao === "instalada" && !x.saiuEm && <SubstituirMembro congressoId={id} membroId={x.id} nome={x.nome} />}
                  </li>
                ))}
              </ul>
              {avisos.length > 0 && (
                <ul className="list-disc pl-5 text-sm text-amber-700 dark:text-amber-400">
                  {avisos.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              )}
              {m.situacao === "proposta" && (
                <>
                  <NovoMembro congressoId={id} mesaId={m.id} cargos={cargos} />
                  {m.membros.length > 0 && <DecidirMesa congressoId={id} mesaId={m.id} regra={regra} />}
                </>
              )}
              {m.situacao !== "rejeitada" && <AcoesMesa congressoId={id} mesaId={m.id} instalada={m.situacao === "instalada"} />}
            </CardContent>
          </Card>
        )
      })}
    </>
  )
}
