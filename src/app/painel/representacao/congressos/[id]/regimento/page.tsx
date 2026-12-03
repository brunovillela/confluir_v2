import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"
import { AJUSTE_POR_CHAVE, descreverValor, normalizarConfig, valor } from "@/lib/congressos/config"
import {
  ajustesDiferentes,
  compararTextos,
  estadoDoRegimento,
  maioriaDoRegimento,
  resumoDiff,
  ROTULO_FORMA,
  ROTULO_ORIGEM_VERSAO,
  ROTULO_SITUACAO_DESTAQUE,
  ROTULO_TIPO_VERSAO,
} from "@/lib/congressos/preparacao"
import { ROTULO_MAIORIA } from "@/lib/congressos/relatoria"
import { obterCongresso } from "@/lib/db/congressos"
import { configDaVersao, listarVersoesRegimento, type VersaoRegimento } from "@/lib/db/congressos-preparacao"
import { formatarDataHora } from "@/lib/formato"

import { AprovarRegimento, DesfazerAprovacao, ExcluirProposta, NovaProposta, NovoDestaque, ReabrirDestaque, VotarDestaque } from "../../preparacao-componentes"

export const metadata: Metadata = { title: "Regimento — Confluir" }

/** Forma da votação e o resultado (a explicação já traz o placar; sem ela, o placar cru). */
function Placar({ v }: { v: { forma: string | null; favor: number | null; contra: number | null; abstencoes: number | null; explicacao: string | null } }) {
  if (!v.forma) return v.explicacao ? <span>{v.explicacao}</span> : null
  const forma = ROTULO_FORMA[v.forma as keyof typeof ROTULO_FORMA] ?? v.forma
  const conta = v.favor !== null ? `${v.favor} a favor, ${v.contra ?? 0} contra, ${v.abstencoes ?? 0} abstenção(ões)` : null
  return (
    <span>
      Votação por {forma}: {v.explicacao ?? conta ?? ""}
    </span>
  )
}

/** Comparação entre duas versões do texto: só as linhas que mudaram, com um pouco de contexto. */
function Comparacao({ antes, depois, titulo }: { antes: VersaoRegimento; depois: VersaoRegimento; titulo: string }) {
  const d = compararTextos(antes.texto ?? "", depois.texto ?? "")
  const r = resumoDiff(d)
  const mostrar = new Set<number>()
  d.forEach((x, i) => {
    if (x.tipo !== "igual") for (let k = Math.max(0, i - 1); k <= Math.min(d.length - 1, i + 1); k++) mostrar.add(k)
  })
  return (
    <details className="rounded-md border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        {titulo}: {r.removidas || r.incluidas ? `${r.removidas} linha(s) saíram, ${r.incluidas} entraram` : "texto igual"}
      </summary>
      {(r.removidas > 0 || r.incluidas > 0) && (
        <div className="mt-2 grid gap-0.5 font-mono text-xs">
          {d.map((x, i) =>
            mostrar.has(i) ? (
              <div
                key={i}
                className={
                  x.tipo === "removida"
                    ? "bg-red-50 text-red-800 line-through dark:bg-red-950/40 dark:text-red-300"
                    : x.tipo === "incluida"
                      ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                      : "text-muted-foreground"
                }
              >
                {x.tipo === "removida" ? "− " : x.tipo === "incluida" ? "+ " : "  "}
                {x.texto}
              </div>
            ) : i > 0 && mostrar.has(i - 1) ? (
              <div key={i} className="text-muted-foreground">
                ⋯
              </div>
            ) : null
          )}
        </div>
      )}
    </details>
  )
}

/** Regimento do congresso: proposta, destaques da plenária, versão aprovada e alterações, com o texto de cada uma. */
export default async function RegimentoPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const gestor = podeAcessar(sessao.permissoes, "congressos_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const versoes = await listarVersoesRegimento(c)
  const e = estadoDoRegimento(versoes)
  const base = `/painel/representacao/congressos/${id}`
  const porOrgao = !e.vigente && valor<string>(c.config, "regimento.aprovacao") === "orgao_externo"
  const maioria = ROTULO_MAIORIA[maioriaDoRegimento(c.config, !!e.vigente)]
  const ultima = versoes[versoes.length - 1]

  // O que a configuração mudou desde que a versão em vigor foi aprovada.
  let mudancasDesde: string[] = []
  if (e.vigente?.configVersao && e.vigente.configVersao !== c.configVersao) {
    const antes = await configDaVersao(c, e.vigente.configVersao)
    if (antes) mudancasDesde = ajustesDiferentes(normalizarConfig(antes), c.config)
  }

  const situacao =
    e.fase === "sem_texto"
      ? "Sem texto registrado"
      : e.fase === "proposta"
        ? "Proposta em apreciação"
        : e.fase === "alteracao_proposta"
          ? "Aprovado, com alteração em apreciação"
          : "Aprovado"

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, regimento: "Regimento" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Regimento</h1>
          <p className="text-muted-foreground mt-1 flex max-w-2xl flex-wrap items-center gap-2 text-xs">
            <Badge variant={e.vigente ? "success" : "secondary"}>{situacao}</Badge>
            Aprovação: {porOrgao ? "por outro órgão, antes do evento" : "pela plenária"}; maioria exigida agora: {maioria}. A configuração do congresso é a parte que o sistema
            aplica; aqui fica o texto, com cada versão.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}?aba=configuracao`}>Configuração</Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/plenaria`}>Mesa da plenária</Link>
          </Button>
        </div>
      </div>

      {mudancasDesde.length > 0 && (
        <Card className="border-amber-300 dark:border-amber-800">
          <CardHeader>
            <CardTitle className="text-base">A configuração mudou desde a aprovação</CardTitle>
            <CardDescription>
              A versão {e.vigente!.numero} foi aprovada com a configuração na versão {e.vigente!.configVersao}; agora ela está na {c.configVersao}. Confira se o texto do regimento acompanha:
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="list-disc pl-5 text-sm">
              {mudancasDesde.slice(0, 12).map((k) => {
                const a = AJUSTE_POR_CHAVE.get(k)
                return (
                  <li key={k}>
                    {a?.rotulo ?? k}: {a ? descreverValor(a, c.config.valores[k] ?? null) : ""}
                  </li>
                )
              })}
              {mudancasDesde.length > 12 && <li>e mais {mudancasDesde.length - 12}.</li>}
            </ul>
          </CardContent>
        </Card>
      )}

      {/* Proposta em apreciação: destaques e aprovação */}
      {e.emApreciacao ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex flex-wrap items-center gap-2">
              Versão {e.emApreciacao.numero} · {e.vigente ? "proposta de alteração" : "proposta"}
              <Badge variant="secondary">Em apreciação</Badge>
            </CardTitle>
            <CardDescription>
              {ROTULO_ORIGEM_VERSAO[e.emApreciacao.origem]}
              {e.emApreciacao.arquivoNome ? ` · lida de ${e.emApreciacao.arquivoNome}` : ""} · registrada em {formatarDataHora(e.emApreciacao.createdAt)}
              {e.emApreciacao.registradoPor ? ` por ${e.emApreciacao.registradoPor}` : ""}
              {e.emApreciacao.obs ? ` · ${e.emApreciacao.obs}` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {e.vigente && <Comparacao antes={e.vigente} depois={e.emApreciacao} titulo={`Diferença para a versão ${e.vigente.numero}, em vigor`} />}
            <details className="rounded-md border p-3 text-sm">
              <summary className="cursor-pointer font-medium">Texto da proposta</summary>
              <div className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap">{e.emApreciacao.texto}</div>
            </details>

            <div className="grid gap-2">
              <h2 className="text-sm font-semibold">Destaques</h2>
              {!e.emApreciacao.destaques.length && <p className="text-muted-foreground text-sm">Nenhum destaque registrado.</p>}
              {e.emApreciacao.destaques.map((d) => (
                <div key={d.id} className="grid gap-2 rounded-md border p-3">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium">Destaque {d.numero}</span>
                    {d.artigo && <span>· {d.artigo}</span>}
                    {d.autor && <span className="text-muted-foreground">· {d.autor}</span>}
                    <Badge variant={d.situacao === "aprovado" ? "success" : d.situacao === "rejeitado" ? "destructive" : "secondary"}>{ROTULO_SITUACAO_DESTAQUE[d.situacao]}</Badge>
                  </div>
                  <p className="text-sm whitespace-pre-wrap">{d.texto}</p>
                  {d.situacao === "pendente" ? (
                    <VotarDestaque congressoId={id} destaqueId={d.id} numero={d.numero} />
                  ) : (
                    <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                      <Placar v={d} />
                      <ReabrirDestaque congressoId={id} destaqueId={d.id} />
                    </div>
                  )}
                </div>
              ))}
              <div>
                <NovoDestaque congressoId={id} />
              </div>
            </div>

            <div className="flex flex-wrap items-start gap-2 border-t pt-3">
              <AprovarRegimento
                congressoId={id}
                textoInicial={e.emApreciacao.texto ?? ""}
                alteracao={!!e.vigente}
                porOrgao={porOrgao}
                maioria={maioria}
                destaquesAprovados={e.emApreciacao.destaques.filter((d) => d.situacao === "aprovado").length}
              />
              {gestor && <ExcluirProposta congressoId={id} versaoId={e.emApreciacao.id} />}
            </div>
          </CardContent>
        </Card>
      ) : (
        gestor && (
          <Card>
            <CardHeader>
              <CardTitle>{e.vigente ? "Alterar o regimento" : "Proposta de regimento"}</CardTitle>
              <CardDescription>
                {e.vigente
                  ? "Uma alteração começa como proposta, passa pela plenária e exige a deliberação registrada."
                  : "Registre o texto que a comissão vai levar à plenária. Para preencher a configuração a partir dele, use \"Preencher pelo regimento\" na aba Configuração."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <NovaProposta congressoId={id} alteracao={!!e.vigente} />
            </CardContent>
          </Card>
        )
      )}

      {/* Histórico */}
      <Card>
        <CardHeader>
          <CardTitle>Versões</CardTitle>
          <CardDescription>Cada proposta, a aprovação e as alterações, com a configuração em vigor na hora.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!versoes.length && <p className="text-muted-foreground text-sm">Nenhuma versão ainda.</p>}
          {[...versoes].reverse().map((v) => {
            const anterior = versoes.filter((x) => x.numero < v.numero && x.texto).pop()
            return (
              <div key={v.id} className="grid gap-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-medium">Versão {v.numero}</span>
                  <Badge variant={v.tipo === "proposta" ? "secondary" : "success"}>{ROTULO_TIPO_VERSAO[v.tipo]}</Badge>
                  {e.vigente?.id === v.id && <Badge variant="outline">Em vigor</Badge>}
                  <span className="text-muted-foreground text-xs">
                    {ROTULO_ORIGEM_VERSAO[v.origem]} · {formatarDataHora(v.decididoEm ?? v.createdAt)}
                    {v.registradoPor ? ` · ${v.registradoPor}` : ""}
                    {v.configVersao ? ` · configuração v${v.configVersao}` : ""}
                  </span>
                </div>
                {v.tipo !== "proposta" && (
                  <div className="text-muted-foreground flex flex-wrap gap-2 text-xs">
                    <Placar v={v} />
                    {v.deliberacao && <span>· Deliberação: {v.deliberacao}</span>}
                    {v.obs && <span>· {v.obs}</span>}
                  </div>
                )}
                {v.tipo === "proposta" && v.destaques.length > 0 && (
                  <p className="text-muted-foreground text-xs">
                    {v.destaques.length} destaque(s): {v.destaques.filter((d) => d.situacao === "aprovado").length} aprovado(s),{" "}
                    {v.destaques.filter((d) => d.situacao === "rejeitado").length} rejeitado(s), {v.destaques.filter((d) => d.situacao === "retirado").length} retirado(s).
                  </p>
                )}
                {anterior && v.texto && v.id !== e.emApreciacao?.id && <Comparacao antes={anterior} depois={v} titulo={`Diferença para a versão ${anterior.numero}`} />}
                {v.texto && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-xs underline underline-offset-2">Ler o texto</summary>
                    <div className="mt-2 max-h-96 overflow-auto rounded-md border p-3 whitespace-pre-wrap">{v.texto}</div>
                  </details>
                )}
                {gestor && ultima?.id === v.id && v.tipo !== "proposta" && (
                  <div>
                    <DesfazerAprovacao congressoId={id} versaoId={v.id} numero={v.numero} />
                  </div>
                )}
              </div>
            )
          })}
        </CardContent>
      </Card>
    </>
  )
}
