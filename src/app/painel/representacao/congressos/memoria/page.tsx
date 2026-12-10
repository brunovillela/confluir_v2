import type { Metadata } from "next"
import Link from "next/link"
import { Search } from "lucide-react"

import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SelectNativo } from "@/components/ui/select-nativo"
import { requirePermissao } from "@/lib/auth"
import { ROTULO_SITUACAO_RESOLUCAO, type SituacaoResolucao } from "@/lib/congressos/encerramento"
import { buscarNaMemoria, temasQueVoltam, type ItemMemoria } from "@/lib/congressos/pesquisa"
import { itensDaMemoria } from "@/lib/db/congressos-depois"

export const metadata: Metadata = { title: "Memória das edições — Confluir" }

const ABERTAS = ["a_encaminhar", "em_andamento", "parcial"]

function situacao(s: string) {
  const rotulo = ROTULO_SITUACAO_RESOLUCAO[s as SituacaoResolucao] ?? s
  const cor = s === "cumprida" ? "success" : s === "nao_cumprida" ? "destructive" : "secondary"
  return <Badge variant={cor as "success" | "destructive" | "secondary"}>{rotulo}</Badge>
}

function Decisao({ i, nota }: { i: ItemMemoria; nota?: string }) {
  return (
    <li className="grid gap-1 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/painel/representacao/congressos/${i.congressoId}/resolucoes`} className="font-medium underline-offset-2 hover:underline">
          {i.congresso} · Resolução {i.numero}
        </Link>
        {situacao(i.situacao)}
        {i.reservada && <Badge variant="outline">Reservada</Badge>}
        {nota && <span className="text-muted-foreground text-xs">{nota}</span>}
      </div>
      {i.titulo && <div className="font-medium">{i.titulo}</div>}
      <p className="text-muted-foreground line-clamp-4 whitespace-pre-wrap">{i.texto}</p>
    </li>
  )
}

/** O que já foi deliberado em todas as edições: busca, filtros e os temas que voltam. */
export default async function MemoriaPage({ searchParams }: { searchParams: Promise<{ q?: string; edicao?: string; situacao?: string }> }) {
  // Como as resoluções e o assistente: as reservadas (estratégia, não divulgada) não vão a quem só opera o credenciamento.
  await requirePermissao("congressos_relatoria", ["congressos_gestao"])
  const { q = "", edicao = "", situacao: filtroSituacao = "" } = await searchParams
  const { itens, edicoes } = await itensDaMemoria()
  const filtrados = itens.filter(
    (i) => (!edicao || i.congressoId === edicao) && (!filtroSituacao || (filtroSituacao === "abertas" ? ABERTAS.includes(i.situacao) : i.situacao === filtroSituacao))
  )
  const busca = q.trim()
  const achados = busca ? buscarNaMemoria(filtrados, busca) : []
  const temas = busca ? [] : temasQueVoltam(filtrados)
  const parecidas = achados.length > 0 && achados[0].forma === "parecida"

  return (
    <>
      <RotuloTrilha valores={{ congressos: "Congressos", memoria: "Memória das edições" }} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Memória das edições</h1>
        <p className="text-muted-foreground mt-1 max-w-2xl text-xs">
          Tudo o que os congressos já deliberaram, em todas as edições, com a situação do cumprimento. Antes de propor, veja se já foi aprovado e o que aconteceu depois.
        </p>
      </div>

      <form className="flex flex-wrap items-end gap-2" action="/painel/representacao/congressos/memoria">
        <div className="grid min-w-64 flex-1 gap-1">
          <label htmlFor="memoria-q" className="text-xs font-medium">
            Buscar
          </label>
          <Input id="memoria-q" name="q" defaultValue={q} placeholder='Ex.: plano de saúde, "ajuda de custo"' />
        </div>
        <div className="grid gap-1">
          <label htmlFor="memoria-edicao" className="text-xs font-medium">
            Edição
          </label>
          <SelectNativo id="memoria-edicao" name="edicao" defaultValue={edicao} className="h-9 min-w-48">
            <option value="">Todas · {edicoes.length}</option>
            {edicoes.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </SelectNativo>
        </div>
        <div className="grid gap-1">
          <label htmlFor="memoria-situacao" className="text-xs font-medium">
            Situação
          </label>
          <SelectNativo id="memoria-situacao" name="situacao" defaultValue={filtroSituacao} className="h-9 min-w-44">
            <option value="">Todas</option>
            <option value="abertas">Ainda em aberto</option>
            {Object.entries(ROTULO_SITUACAO_RESOLUCAO).map(([v, t]) => (
              <option key={v} value={v}>
                {t}
              </option>
            ))}
          </SelectNativo>
        </div>
        <Button type="submit">
          <Search />
          Buscar
        </Button>
      </form>

      {itens.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nenhuma resolução registrada ainda. Elas nascem no encerramento de cada congresso.</p>
      ) : busca ? (
        <Card>
          <CardHeader>
            <CardTitle>{achados.length ? `${achados.length} decisão(ões)` : "Nada encontrado"}</CardTitle>
            <CardDescription>
              {achados.length === 0
                ? "Nenhuma resolução tem esses termos. Tente menos palavras, ou descreva o assunto numa frase para achar as parecidas."
                : parecidas
                  ? "Nenhuma tem todos os termos; estas são as de sentido mais parecido (comparação de palavras, sem IA)."
                  : `Com todos os termos, em ${new Set(achados.map((a) => a.item.congressoId)).size} edição(ões).`}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-2">
              {achados.map((a) => (
                <Decisao key={a.item.id} i={a.item} nota={a.forma === "parecida" ? `${Math.round(a.nota * 100)}% parecida` : undefined} />
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Temas que voltam · {temas.length}</CardTitle>
            <CardDescription>
              Decisões parecidas aprovadas em mais de uma edição: pauta permanente ou o que não foi cumprido e voltou. {filtrados.length} resolução(ões) no filtro.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4">
            {temas.length === 0 ? (
              <p className="text-muted-foreground text-sm">Nenhum tema repetido entre edições.</p>
            ) : (
              temas.slice(0, 30).map((t, k) => (
                <div key={k} className="grid gap-2">
                  <div className="text-sm font-medium">
                    {t.itens[0].titulo ?? t.itens[0].texto.slice(0, 80)} · {t.edicoes} edições
                  </div>
                  <ul className="grid gap-2">
                    {t.itens.map((i) => (
                      <Decisao key={i.id} i={i} />
                    ))}
                  </ul>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
