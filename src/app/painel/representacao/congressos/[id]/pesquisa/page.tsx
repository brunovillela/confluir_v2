import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { MINIMO_PARA_MOSTRAR, perguntasTravadas, type ResultadoPergunta } from "@/lib/congressos/pesquisa"
import { obterCongresso } from "@/lib/db/congressos"
import { edicoesComPesquisa, regrasDaPesquisa, resultadoDoCongresso } from "@/lib/db/congressos-depois"
import { indicadoresDoCongresso } from "@/lib/db/congressos-encerramento"
import { formatarDataHora } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import { ComecarPesquisa, PerguntasDaPesquisa } from "../../depois-componentes"

export const metadata: Metadata = { title: "Pesquisa de avaliação — Confluir" }

function Barra({ n, total }: { n: number; total: number }) {
  const pct = total ? Math.round((n / total) * 100) : 0
  return (
    <div className="bg-muted h-2 w-full overflow-hidden rounded" aria-hidden>
      <div className="bg-primary h-full" style={{ width: `${pct}%` }} />
    </div>
  )
}

function Resultado({ r, antes, outra }: { r: ResultadoPergunta; antes: number | undefined; outra: string | null }) {
  const p = r.pergunta
  return (
    <div className="grid gap-2 rounded-md border p-3 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{p.texto}</span>
        <span className="text-muted-foreground text-xs">{r.respondidas} resposta(s)</span>
      </div>
      {p.tipo === "nota" && (
        <div className="flex flex-wrap items-baseline gap-3">
          <span className="text-2xl font-semibold tabular-nums">{r.media != null ? r.media.toLocaleString("pt-BR") : "—"}</span>
          <span className="text-muted-foreground text-xs">de 5</span>
          {antes != null && r.media != null && (
            <span className={`text-xs ${r.media > antes ? "text-emerald-700 dark:text-emerald-400" : r.media < antes ? "text-destructive" : "text-muted-foreground"}`}>
              {r.media > antes ? "▲" : r.media < antes ? "▼" : "="} {antes.toLocaleString("pt-BR")} no {outra}
            </span>
          )}
        </div>
      )}
      {p.tipo !== "texto" && (
        <div className="grid gap-1">
          {r.contagem.map((c) => (
            <div key={c.opcao} className="grid grid-cols-[minmax(4rem,12rem)_1fr_3rem] items-center gap-2 text-xs">
              <span className="truncate">{p.tipo === "nota" ? `Nota ${c.opcao}` : c.opcao}</span>
              <Barra n={c.n} total={r.respondidas} />
              <span className="text-right tabular-nums">{c.n}</span>
            </div>
          ))}
        </div>
      )}
      {p.tipo === "texto" &&
        (r.textos.length ? (
          <ul className="grid max-h-80 gap-1 overflow-auto">
            {r.textos.map((t, i) => (
              <li key={i} className="bg-muted/40 rounded px-2 py-1 whitespace-pre-wrap">
                {t}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-muted-foreground text-xs">Nenhum comentário.</span>
        ))}
    </div>
  )
}

/** Pesquisa de avaliação: perguntas (a comissão) e resultado (anônimo, a partir de um mínimo de respostas). */
export default async function PesquisaPage({ params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const gestor = podeAcessar(sessao.permissoes, "congressos_gestao")
  const { id } = await params
  const c = await obterCongresso(id)
  if (!c) notFound()
  const [res, edicoes, ind] = await Promise.all([resultadoDoCongresso(c), gestor ? edicoesComPesquisa(c) : Promise.resolve([]), indicadoresDoCongresso(c)])
  const regras = regrasDaPesquisa(c)
  const trava = perguntasTravadas(res.resultado.total)
  const base = `/painel/representacao/congressos/${id}`
  const s = res.situacao
  const adesao = ind.credenciados ? Math.round((res.resultado.total / ind.credenciados) * 100) : null

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", [id]: c.nome, pesquisa: "Pesquisa de avaliação" }} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Pesquisa de avaliação</h1>
          <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
            Cada credenciado responde uma vez pelo link pessoal. A resposta é anônima: fica guardado só quem já respondeu, separado do que respondeu.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}?aba=encerramento`}>Encerramento</Link>
          </Button>
          {gestor && (
            <Button asChild variant="ghost" size="sm">
              <Link href={`${base}?aba=configuracao`}>Quando abre e fecha</Link>
            </Button>
          )}
        </div>
      </div>

      {regras.modo === "nao" ? (
        <Alert>
          <AlertDescription>A configuração deste congresso diz que não há pesquisa de avaliação. Mude em Configuração → Encerramento para usar.</AlertDescription>
        </Alert>
      ) : (
        <Alert>
          <AlertDescription>
            {s.aberta
              ? `Aberta${s.fechaEm ? ` até ${formatarDataHora(s.fechaEm)}` : ` até ${regras.dias} dia(s) depois do encerramento`}. Aparece no link pessoal de quem foi credenciado.`
              : s.motivo}
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Resultado · {res.resultado.total} resposta(s)</CardTitle>
          <CardDescription>
            {adesao != null ? `${adesao}% dos ${ind.credenciados} credenciado(s) responderam.` : "Ninguém credenciado ainda."}
            {res.outra && ` As notas são comparadas com o ${res.outra.nome}, pelas perguntas de mesmo texto.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3">
          {!res.mostrar ? (
            <p className="text-muted-foreground text-sm">
              {s.aberta
                ? "O resultado aparece quando a pesquisa fechar: acompanhar as notas mudando a cada resposta revelaria o que cada um respondeu. Por enquanto, só a contagem."
                : `O resultado aparece a partir de ${MINIMO_PARA_MOSTRAR} respostas: com menos, daria para saber quem respondeu o quê.`}
            </p>
          ) : (
            res.resultado.perguntas.map((r) => <Resultado key={r.pergunta.id} r={r} antes={res.outra?.medias.get(r.pergunta.id)} outra={res.outra?.nome ?? null} />)
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Perguntas · {res.perguntas.length}</CardTitle>
          <CardDescription>
            {trava ?? "Podem mudar até a primeira resposta. Copiar as perguntas de outra edição permite comparar as notas entre edições."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {gestor && !trava && res.perguntas.length === 0 && <ComecarPesquisa congressoId={id} edicoes={edicoes} />}
          {gestor ? (
            <PerguntasDaPesquisa congressoId={id} perguntas={res.perguntas} travada={!!trava} />
          ) : (
            <ol className="grid gap-1 text-sm">
              {res.perguntas.map((p, i) => (
                <li key={p.id}>
                  {i + 1}. {p.texto}
                </li>
              ))}
            </ol>
          )}
          {gestor && !trava && res.perguntas.length > 0 && (
            <details className="text-sm">
              <summary className="text-muted-foreground cursor-pointer">Incluir as padrão ou copiar de outra edição</summary>
              <div className="mt-2">
                <ComecarPesquisa congressoId={id} edicoes={edicoes} />
              </div>
            </details>
          )}
        </CardContent>
      </Card>
    </>
  )
}
