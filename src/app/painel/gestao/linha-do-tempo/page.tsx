import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Bot, History } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requirePermissao } from "@/lib/auth"
import { linhaDoTempoGestao } from "@/lib/db/gestao-linha-do-tempo"
import { formatarData } from "@/lib/formato"
import { AREAS_LINHA_DO_TEMPO, areaLinhaDoTempo, diaBrasilia, rotuloAreaLinhaDoTempo, type ItemLinhaDoTempo } from "@/lib/gestao-linha-do-tempo"

export const metadata: Metadata = { title: "Linha do tempo — Gestão — Confluir" }

const ROTA = "/painel/gestao/linha-do-tempo"
const LIMITE = 300
const DIA = 24 * 3600_000

const PERIODOS = [
  { valor: "7d", rotulo: "7 dias", dias: 7 },
  { valor: "30d", rotulo: "30 dias", dias: 30 },
  { valor: "90d", rotulo: "90 dias", dias: 90 },
  { valor: "12m", rotulo: "12 meses", dias: 365 },
] as const

type Busca = { area?: string; periodo?: string }

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })

export default async function LinhaDoTempoGestaoPage({ searchParams }: { searchParams: Promise<Busca> }) {
  await requirePermissao("gestao_sistema")
  const sp = await searchParams
  const area = areaLinhaDoTempo(sp.area)
  const periodo = PERIODOS.find((p) => p.valor === sp.periodo) ?? PERIODOS[1]
  const agora = new Date()
  const { itens, cortado } = await linhaDoTempoGestao({
    area,
    de: new Date(agora.getTime() - periodo.dias * DIA),
    ate: new Date(agora.getTime() + 60_000),
    limite: LIMITE,
  })

  const urlCom = (extra: Partial<Record<keyof Busca, string | null>>) => {
    const q = new URLSearchParams()
    const v = { area: area ?? null, periodo: periodo.valor, ...extra }
    if (v.area) q.set("area", v.area)
    if (v.periodo && v.periodo !== "30d") q.set("periodo", v.periodo)
    const s = q.toString()
    return s ? `${ROTA}?${s}` : ROTA
  }

  const porDia = new Map<string, ItemLinhaDoTempo[]>()
  for (const i of itens) {
    const d = diaBrasilia(i.momento)
    porDia.set(d, [...(porDia.get(d) ?? []), i])
  }

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" className="-ml-2 mb-1" asChild>
          <Link href="/painel/gestao">
            <ArrowLeft />
            Gestão
          </Link>
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          <History className="text-muted-foreground size-5" />
          <h1 className="text-2xl font-semibold tracking-tight">Linha do tempo</h1>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          O que mudou na Gestão, de quem foi e quando: acessos e perfis, revisão de acessos, IA, e-mail e chaves de API — e os avisos que o sistema mandou
          sozinho.
        </p>
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">{area ? rotuloAreaLinhaDoTempo(area) : "Tudo"}</CardTitle>
              <CardDescription className="text-xs">
                {itens.length
                  ? `${itens.length} ${itens.length === 1 ? "registro" : "registros"} em ${periodo.rotulo}${cortado ? ` — os ${LIMITE} mais recentes; escolha uma área ou um período menor para ver o resto` : ""}.`
                  : `Nada registrado em ${periodo.rotulo}.`}
              </CardDescription>
            </div>
            <nav className="flex flex-wrap gap-1" aria-label="Período">
              {PERIODOS.map((p) => (
                <Button key={p.valor} size="sm" variant={p.valor === periodo.valor ? "default" : "outline"} asChild>
                  <Link href={urlCom({ periodo: p.valor })}>{p.rotulo}</Link>
                </Button>
              ))}
            </nav>
          </div>
          <nav className="flex flex-wrap gap-1 border-b pt-2 pb-2" aria-label="Área">
            <Button size="sm" variant={!area ? "secondary" : "ghost"} asChild>
              <Link href={urlCom({ area: null })} scroll={false}>
                Tudo
              </Link>
            </Button>
            {AREAS_LINHA_DO_TEMPO.map((a) => (
              <Button key={a.valor} size="sm" variant={a.valor === area ? "secondary" : "ghost"} asChild>
                <Link href={urlCom({ area: a.valor })} scroll={false}>
                  {a.rotulo}
                </Link>
              </Button>
            ))}
          </nav>
        </CardHeader>
        <CardContent className="grid gap-5">
          {[...porDia.entries()].map(([dia, lista]) => (
            <section key={dia} className="grid gap-1">
              <h2 className="text-muted-foreground text-xs font-medium tracking-wide uppercase">{formatarData(dia)}</h2>
              <ul className="divide-y">
                {lista.map((i) => (
                  <li key={i.id} className="grid grid-cols-[3rem_1fr] gap-3 py-2 text-sm">
                    <span className="text-muted-foreground pt-0.5 font-mono text-xs">{hora(i.momento)}</span>
                    <div className="grid gap-0.5">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        {i.link ? (
                          <Link href={i.link} className="font-medium hover:underline">
                            {i.titulo}
                          </Link>
                        ) : (
                          <span className="font-medium">{i.titulo}</span>
                        )}
                        {!area && (
                          <Badge variant="secondary" className="text-[10px]">
                            {rotuloAreaLinhaDoTempo(i.area)}
                          </Badge>
                        )}
                      </div>
                      {i.detalhe && <span className="text-muted-foreground text-xs">{i.detalhe}</span>}
                      <span className="text-muted-foreground flex items-center gap-1 text-xs">
                        {i.automatico ? (
                          <>
                            <Bot className="size-3" /> Sistema
                          </>
                        ) : (
                          (i.pessoa ?? "Feito direto no banco (migração ou script), não pela tela")
                        )}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </CardContent>
      </Card>
    </>
  )
}
