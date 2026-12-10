import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { faixaDaSaude, percentualSaude } from "@/components/medidor-saude-cadastros"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { cadastrosPendentes, ROTULO_PENDENCIA, type TipoPendencia } from "@/lib/db/filiacao-cadastros-pendentes"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { configSaudeCadastros } from "@/lib/db/organizacao"
import { formatarDataHora } from "@/lib/formato"
import { ROTULO_FALTA_VINCULO } from "@/lib/filiacao"
import { nomeCategoriaDaFonte, type ChaveCampoVinculo } from "@/lib/saude-cadastros"
import {
  diferencaDaMedia,
  ROTULO_GRUPO_ESPECIAL,
  saudeSemFicha,
  somarResumos,
  type ResumoFonte,
} from "@/lib/saude-cadastros-fontes"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "Saúde dos cadastros por fonte — Confluir" }

/** Abaixo disto a fonte entra no grupo "outras" (a não ser com ?todas=1). */
const MINIMO_ATIVOS = 10

const ORDENS = {
  pendentes: "Mais pendentes",
  saude: "Pior saúde",
  semFicha: "Pior saúde sem a ficha",
  ativos: "Mais ativos",
} as const
type Ordem = keyof typeof ORDENS

/** Colunas da matriz: faltas do cadastro e campos do vínculo, na ordem da tela de pendentes. */
const TIPOS_CADASTRO: TipoPendencia[] = [
  "cpf",
  "cpf_duplicado",
  "matricula",
  "nome",
  "lgpd",
  "desconto",
  "nascimento",
  "email",
  "email_bloqueado",
  "motivo_saida",
]
const CAMPOS_VINCULO = Object.keys(ROTULO_FALTA_VINCULO) as ChaveCampoVinculo[]

type Linha = ResumoFonte & {
  nome: string
  categoria: string | null
  /** Grupo especial ou agregado: sem link para a ficha da fonte. */
  especial: boolean
  saude: number
  /** Saúde contando como completo quem só não tem a ficha de filiação. */
  semFicha: number
  /** Pontos percentuais de pendência acima (+) ou abaixo (−) da média geral. */
  diferenca: number | null
}

const BASE = "/painel/filiados/saude-cadastros/fontes"
const PENDENTES = "/painel/filiados/cadastros-pendentes"

/**
 * Saúde dos cadastros por fonte pagadora: os ativos agrupados pela fonte do
 * vínculo corrente, para ver se as pendências se concentram em alguma fonte
 * (pedido de 08/12/2026). Mesma varredura e mesma regra da saúde geral.
 */
export default async function SaudePorFontePage({
  searchParams,
}: {
  searchParams: Promise<{ ordem?: string; todas?: string }>
}) {
  await requirePermissao("filiacao_filiados", ["filiacao_gestao"])
  const sp = await searchParams
  const ordem: Ordem = sp.ordem && sp.ordem in ORDENS ? (sp.ordem as Ordem) : "pendentes"
  const todas = sp.todas === "1"

  const [dados, fontes, { categorias }] = await Promise.all([
    cadastrosPendentes(),
    listarFontesPagadoras(),
    configSaudeCadastros(),
  ])
  const fontePorId = new Map(fontes.map((f) => [f.id, f]))
  const totalAtivos = dados.ativos
  const totalPendentes = dados.pendentes

  const completar = (r: ResumoFonte, nome: string, categoria: string | null, especial: boolean): Linha => ({
    ...r,
    nome,
    categoria,
    especial,
    saude: percentualSaude(r.completos, r.ativos),
    semFicha: saudeSemFicha(r),
    diferenca: diferencaDaMedia(r, totalAtivos, totalPendentes),
  })

  const todasLinhas: Linha[] = dados.porFonte.map((r) => {
    const especial = ROTULO_GRUPO_ESPECIAL[r.grupo]
    if (especial) return completar(r, especial, null, true)
    const f = fontePorId.get(r.grupo)
    return completar(
      r,
      f?.nome_fantasia ?? f?.nome_razao ?? "Fonte não encontrada",
      f ? nomeCategoriaDaFonte(f, categorias) : null,
      false
    )
  })

  // Fontes pequenas viram uma linha só (não somem: a soma bate com o total).
  const candidatas = todas ? [] : todasLinhas.filter((l) => !l.especial && l.ativos < MINIMO_ATIVOS)
  // Uma só não vale o grupo: aparece com o próprio nome.
  const pequenas = candidatas.length >= 2 ? candidatas : []
  let linhas = todas ? todasLinhas : todasLinhas.filter((l) => !pequenas.includes(l))
  if (pequenas.length > 0) {
    const soma = somarResumos(pequenas, "outras")
    linhas.push(
      completar(soma, `Outras ${pequenas.length} fontes (menos de ${MINIMO_ATIVOS} ativos cada)`, null, true)
    )
  }
  linhas = ordenar(linhas, ordem)

  const geral = somarResumos(todasLinhas, "todos")
  const geralSemFicha = saudeSemFicha(geral)
  const fontesReais = todasLinhas.filter((l) => !l.especial)
  const emVariasFontes = todasLinhas.reduce((s, l) => s + l.comOutraFonte, 0)
  const saudeGeral = percentualSaude(totalAtivos - totalPendentes, totalAtivos)
  // As 3 fontes que mais somam pendências: quanto do problema está nelas.
  const top3 = [...fontesReais].sort((a, b) => b.pendentes - a.pendentes).slice(0, 3)
  const pendentesTop3 = top3.reduce((s, l) => s + l.pendentes, 0)
  const ativosTop3 = top3.reduce((s, l) => s + l.ativos, 0)

  const colunasCadastro = TIPOS_CADASTRO.filter((t) => linhas.some((l) => (l.porTipo[t] ?? 0) > 0))
  const colunasVinculo = CAMPOS_VINCULO.filter((c) => linhas.some((l) => (l.porCampoVinculo[c] ?? 0) > 0))

  const urlOrdem = (o: Ordem) => `${BASE}?ordem=${o}${todas ? "&todas=1" : ""}`
  const urlPendentes = (grupo: string, tipo?: string) =>
    grupo === "outras" ? null : `${PENDENTES}?fonte=${grupo}${tipo ? `&tipo=${tipo}` : ""}`

  return (
    <>
      <div>
        <Button asChild variant="ghost" size="sm" className="-ml-2 mb-3">
          <Link href={PENDENTES}>
            <ArrowLeft />
            Cadastros pendentes
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Saúde dos cadastros por fonte pagadora</h1>
        <p className="text-muted-foreground mt-1 max-w-3xl text-xs">
          Os filiados ativos agrupados pela fonte do vínculo corrente (o vínculo em aberto mais recente,
          que é o que a saúde confere). Cada pessoa conta uma vez. A regra é a mesma da saúde geral, com a
          configuração de cada categoria de fonte. Por isso, compare fontes da mesma categoria: em fundo de
          pensão, cargo e lotação não costumam ser pendência.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <Numero
          titulo="Saúde geral"
          valor={`${saudeGeral.toLocaleString("pt-BR")}%`}
          nota={`${(totalAtivos - totalPendentes).toLocaleString("pt-BR")} de ${totalAtivos.toLocaleString("pt-BR")} ativos completos`}
        />
        <Numero
          titulo="Sem contar a ficha"
          valor={`${geralSemFicha.toLocaleString("pt-BR")}%`}
          nota={`${geral.soFicha.toLocaleString("pt-BR")} ativos só têm a ficha de filiação pendente`}
        />
        <Numero
          titulo="Fontes com ativos"
          valor={fontesReais.length.toLocaleString("pt-BR")}
          nota={`${fontesReais.filter((l) => l.ativos >= MINIMO_ATIVOS).length} com ${MINIMO_ATIVOS} ativos ou mais`}
        />
        <Numero
          titulo={top3.length === 1 ? "Na fonte com mais pendências" : `Nas ${top3.length} fontes com mais pendências`}
          valor={totalPendentes > 0 ? `${Math.round((pendentesTop3 / totalPendentes) * 100)}% dos pendentes` : "—"}
          nota={
            totalAtivos > 0
              ? `${top3.length === 1 ? "ela tem" : "elas têm"} ${Math.round((ativosTop3 / totalAtivos) * 100)}% dos ativos: ${top3.map((l) => l.nome).join(", ")}`
              : ""
          }
        />
        <Numero
          titulo="Ativos em mais de uma fonte"
          valor={emVariasFontes.toLocaleString("pt-BR")}
          nota="contam só na fonte do vínculo corrente"
        />
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <CardTitle>Por fonte</CardTitle>
              <CardDescription>
                “Contra a média” compara o percentual de cadastros com pendência da fonte com o da entidade
                toda (em pontos percentuais): positivo, a fonte está pior do que a média.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1 text-xs">
              {(Object.keys(ORDENS) as Ordem[]).map((o) => (
                <Link
                  key={o}
                  href={urlOrdem(o)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5",
                    o === ordem ? "border-primary/50 bg-primary/10 font-medium" : "hover:bg-muted"
                  )}
                >
                  {ORDENS[o]}
                </Link>
              ))}
              <Link
                href={`${BASE}?ordem=${ordem}${todas ? "" : "&todas=1"}`}
                className="text-muted-foreground hover:text-foreground ml-2 underline-offset-2 hover:underline"
              >
                {todas ? `Agrupar fontes com menos de ${MINIMO_ATIVOS} ativos` : "Mostrar todas as fontes"}
              </Link>
            </div>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fonte pagadora</TableHead>
                <TableHead className="text-right">Ativos</TableHead>
                <TableHead>Saúde</TableHead>
                <TableHead title="Contando como completo quem só não tem a ficha de filiação">Sem a ficha</TableHead>
                <TableHead className="text-right">Com pendência</TableHead>
                <TableHead className="text-right">Parte dos pendentes</TableHead>
                <TableHead className="text-right">Contra a média</TableHead>
                <TableHead>O que mais falta</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {linhas.map((l) => {
                const link = urlPendentes(l.grupo)
                return (
                  <TableRow key={l.grupo}>
                    <TableCell className="max-w-72">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {l.especial ? (
                          <span className="text-muted-foreground font-medium italic">{l.nome}</span>
                        ) : (
                          <Link
                            href={`/painel/representacao/empregadores/${l.grupo}`}
                            className="truncate font-medium underline-offset-2 hover:underline"
                          >
                            {l.nome}
                          </Link>
                        )}
                        {l.categoria && (
                          <Badge variant="outline" className="text-muted-foreground font-normal">
                            {l.categoria}
                          </Badge>
                        )}
                      </div>
                      {l.comOutraFonte > 0 && (
                        <span className="text-muted-foreground text-xs">
                          {l.comOutraFonte.toLocaleString("pt-BR")} também em outra fonte
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{l.ativos.toLocaleString("pt-BR")}</TableCell>
                    <TableCell>
                      <BarraSaude valor={l.saude} />
                    </TableCell>
                    <TableCell>
                      <BarraSaude valor={l.semFicha} />
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {link && l.pendentes > 0 ? (
                        <Link href={link} className="underline-offset-2 hover:underline">
                          {l.pendentes.toLocaleString("pt-BR")}
                        </Link>
                      ) : (
                        l.pendentes.toLocaleString("pt-BR")
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {totalPendentes > 0 ? `${((l.pendentes / totalPendentes) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <Diferenca valor={l.diferenca} pendentes={l.pendentes} />
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-80 text-xs">{principaisFaltas(l)}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {colunasCadastro.length + colunasVinculo.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>O que falta em cada fonte</CardTitle>
            <CardDescription>
              Percentual dos ativos da fonte com cada pendência. Quanto mais forte a cor, maior a falta. Clique
              para ver a lista. Os campos do vínculo são os do vínculo corrente.
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="bg-background sticky left-0">Fonte pagadora</TableHead>
                  {colunasCadastro.map((t) => (
                    <TableHead key={t} className="min-w-20 text-center text-xs leading-tight whitespace-normal">
                      {ROTULO_PENDENCIA[t]}
                    </TableHead>
                  ))}
                  {colunasVinculo.map((c) => (
                    <TableHead key={c} className="min-w-20 text-center text-xs leading-tight whitespace-normal">
                      Vínculo: {ROTULO_FALTA_VINCULO[c]}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow className="bg-muted/40">
                  <TableCell className="bg-muted sticky left-0 text-sm font-semibold">Todos os ativos</TableCell>
                  {colunasCadastro.map((t) => (
                    <Celula key={t} n={geral.porTipo[t] ?? 0} ativos={totalAtivos} href={`${PENDENTES}?tipo=${t}`} />
                  ))}
                  {colunasVinculo.map((c) => (
                    <Celula key={c} n={geral.porCampoVinculo[c] ?? 0} ativos={totalAtivos} href={`${PENDENTES}?tipo=vinculo`} />
                  ))}
                </TableRow>
                {linhas.map((l) => (
                  <TableRow key={l.grupo}>
                    <TableCell className="bg-background sticky left-0 max-w-56 truncate text-sm font-medium" title={l.nome}>
                      {l.nome}
                    </TableCell>
                    {colunasCadastro.map((t) => (
                      <Celula key={t} n={l.porTipo[t] ?? 0} ativos={l.ativos} href={urlPendentes(l.grupo, t)} />
                    ))}
                    {colunasVinculo.map((c) => (
                      <Celula key={c} n={l.porCampoVinculo[c] ?? 0} ativos={l.ativos} href={urlPendentes(l.grupo, "vinculo")} />
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <p className="text-muted-foreground text-xs">
        Mesma varredura dos cadastros pendentes, guardada por 10 minutos. Última apuração:{" "}
        {formatarDataHora(dados.geradoEm)}.
      </p>
    </>
  )
}

function ordenar(linhas: Linha[], ordem: Ordem): Linha[] {
  // Grupos especiais (sem vínculo, sem fonte, outras) sempre no fim.
  const chave: Record<Ordem, (l: Linha) => number> = {
    pendentes: (l) => -l.pendentes,
    saude: (l) => l.saude,
    semFicha: (l) => l.semFicha,
    ativos: (l) => -l.ativos,
  }
  return [...linhas].sort(
    (a, b) => Number(a.especial) - Number(b.especial) || chave[ordem](a) - chave[ordem](b) || b.ativos - a.ativos
  )
}

/** As três faltas mais comuns da fonte, com o percentual dos ativos. */
function principaisFaltas(l: Linha): string {
  const itens: [string, number][] = [
    ...Object.entries(l.porTipo)
      .filter(([t]) => t !== "vinculo")
      .map(([t, n]): [string, number] => [ROTULO_PENDENCIA[t as TipoPendencia] ?? t, n]),
    ...Object.entries(l.porCampoVinculo).map(([c, n]): [string, number] => [
      `vínculo: ${ROTULO_FALTA_VINCULO[c as ChaveCampoVinculo] ?? c}`,
      n,
    ]),
  ]
  if (itens.length === 0) return "—"
  return itens
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([rotulo, n]) => `${rotulo} (${Math.round((n / l.ativos) * 100)}%)`)
    .join(" · ")
}

function Diferenca({ valor, pendentes }: { valor: number | null; pendentes: number }) {
  if (valor === null) return <span className="text-muted-foreground">—</span>
  // Destaque só com volume: 2 pendentes num grupo de 3 não diz nada.
  const pior = pendentes >= 20 && valor >= 10
  const melhor = valor <= -10
  const texto = `${valor > 0 ? "+" : valor < 0 ? "−" : ""}${Math.abs(valor).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} p.p.`
  return <span className={cn(pior && "text-destructive font-semibold", melhor && "text-success-fg")}>{texto}</span>
}

function Celula({ n, ativos, href }: { n: number; ativos: number; href: string | null }) {
  if (n === 0) return <TableCell className="text-muted-foreground/50 text-center text-xs">·</TableCell>
  const p = ativos > 0 ? (n / ativos) * 100 : 0
  const cor =
    p >= 50 ? "bg-destructive/30" : p >= 25 ? "bg-destructive/15" : p >= 10 ? "bg-warning/20" : "bg-muted"
  const texto = `${Math.round(p)}%`
  return (
    <TableCell className="p-1 text-center">
      {href ? (
        <Link
          href={href}
          title={`${n.toLocaleString("pt-BR")} de ${ativos.toLocaleString("pt-BR")} ativos`}
          className={cn("block rounded px-1.5 py-1 text-xs tabular-nums hover:ring-1 hover:ring-current", cor)}
        >
          {texto}
        </Link>
      ) : (
        <span
          title={`${n.toLocaleString("pt-BR")} de ${ativos.toLocaleString("pt-BR")} ativos`}
          className={cn("block rounded px-1.5 py-1 text-xs tabular-nums", cor)}
        >
          {texto}
        </span>
      )}
    </TableCell>
  )
}

function BarraSaude({ valor }: { valor: number }) {
  const faixa = faixaDaSaude(valor)
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-1.5 w-16 overflow-hidden rounded-full">
        <div className="h-full rounded-full" style={{ width: `${valor}%`, background: faixa.cor }} />
      </div>
      <span className="w-12 text-right text-sm tabular-nums">{valor.toLocaleString("pt-BR")}%</span>
      <Badge variant="outline" className={cn("hidden 2xl:inline-flex", faixa.classeBadge)}>
        {faixa.rotulo}
      </Badge>
    </div>
  )
}

function Numero({ titulo, valor, nota }: { titulo: string; valor: string; nota: string }) {
  return (
    <Card>
      <CardContent className="grid gap-1">
        <span className="text-muted-foreground text-xs">{titulo}</span>
        <span className="text-2xl font-semibold tabular-nums">{valor}</span>
        <span className="text-muted-foreground text-xs">{nota}</span>
      </CardContent>
    </Card>
  )
}
