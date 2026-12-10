import Link from "next/link"
import { ArrowDownRight, ArrowUpRight, Minus, type LucideIcon } from "lucide-react"

import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * Grade dos indicadores de um hub ou de uma tela (onda 3 de design, 10/12/2026):
 * 1 coluna no celular, 2 de `sm` e, de `lg`, quantas couberem com no mínimo
 * 12rem — 3, 4 ou 5 indicadores enchem a linha sem buraco.
 */
export const GRADE_INDICADORES = "grid gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(12rem,1fr))]"

/**
 * O indicador do sistema (o "número de destaque"): rótulo, valor grande,
 * complemento, tom e link opcional. Server-safe.
 *
 * - `moldura="cartao"` (padrão): um Card, para a grade do hub.
 * - `moldura="caixa"`: `rounded-lg border p-3`, para números dentro de um Card.
 * - `tom`: "sucesso" (verde), "atencao" (amarelo) ou "erro" (vermelho) pinta o número quando
 *   algo está fora do esperado.
 *
 * Origem: stat tile (skill dataviz): rótulo, valor grande em figuras proporcionais,
 * delta assinado contra um período nomeado (cor = direção × se subir é bom)
 * e, opcionalmente, uma sparkline de 12 pontos na cor de de-ênfase com o
 * período atual no acento. Server-safe.
 */
export function TileIndicador({
  rotulo,
  valor,
  delta,
  deltaRotulo,
  subirEhBom = true,
  sparkline,
  href,
  nota,
  icone: Icone,
  tom = "normal",
  moldura = "cartao",
}: {
  rotulo: string
  /** Número vem formatado em pt-BR; texto e JSX passam como estão. */
  valor: React.ReactNode | number
  /** Variação já formatada (ex.: "+3,2%" ou "−12"); sem ela, não mostra. */
  delta?: { texto: string; sinal: -1 | 0 | 1 } | null
  deltaRotulo?: string
  subirEhBom?: boolean
  sparkline?: number[]
  href?: string
  /** Texto curto de contexto (ex.: "regra não configurada"). */
  nota?: React.ReactNode
  /** Ícone ao lado do rótulo (lucide, size-4). */
  icone?: LucideIcon
  tom?: "normal" | "sucesso" | "atencao" | "erro"
  moldura?: "cartao" | "caixa"
}) {
  const bom = delta ? (delta.sinal === 0 ? null : (delta.sinal > 0) === subirEhBom) : null
  const Seta = delta ? (delta.sinal > 0 ? ArrowUpRight : delta.sinal < 0 ? ArrowDownRight : Minus) : null
  const corpo = (
    <div className={cn("flex items-end justify-between gap-3", moldura === "cartao" ? "px-(--card-spacing)" : "")}>
      <div className="min-w-0 flex-1">
        <p className="text-muted-foreground flex items-center justify-between gap-2 text-xs">
          {rotulo}
          {Icone && <Icone aria-hidden className="size-4 shrink-0" />}
        </p>
        <p
          className={cn(
            "mt-1 truncate leading-none font-semibold whitespace-nowrap tabular-nums",
            moldura === "cartao" ? "text-2xl" : "text-xl",
            tom === "sucesso" && "text-success-fg",
            tom === "atencao" && "text-warning-fg",
            tom === "erro" && "text-destructive"
          )}
          title={typeof valor === "string" ? valor : undefined}
        >
          {typeof valor === "number" ? valor.toLocaleString("pt-BR") : valor}
        </p>
        {delta && Seta && (
          <p
            className={cn(
              "mt-1.5 flex items-center gap-1 text-xs",
              bom === true && "text-success-fg",
              bom === false && "text-destructive",
              bom === null && "text-muted-foreground"
            )}
          >
            <Seta className="size-3.5" />
            {delta.texto}
            {deltaRotulo && <span className="text-muted-foreground">{deltaRotulo}</span>}
          </p>
        )}
        {nota && <p className="text-muted-foreground mt-1.5 text-xs">{nota}</p>}
      </div>
      {sparkline && sparkline.length > 1 && <Sparkline valores={sparkline} />}
    </div>
  )
  const realce = href && "group-hover:border-primary/40 transition-colors"
  const card =
    moldura === "caixa" ? (
      <div className={cn("bg-card h-full rounded-lg border p-3", realce)}>{corpo}</div>
    ) : (
      <Card className={cn("h-full", realce)}>{corpo}</Card>
    )
  return href ? (
    <Link href={href} className="group block h-full">
      {card}
    </Link>
  ) : (
    card
  )
}

function Sparkline({ valores }: { valores: number[] }) {
  const l = 96
  const a = 32
  const max = Math.max(...valores, 1)
  const min = Math.min(...valores, 0)
  const x = (i: number) => (i / (valores.length - 1)) * (l - 4) + 2
  const y = (v: number) => a - 2 - ((v - min) / (max - min || 1)) * (a - 4)
  const pontos = valores.map((v, i) => `${x(i)},${y(v)}`).join(" L")
  const ultimo = valores.length - 1
  return (
    <svg viewBox={`0 0 ${l} ${a}`} width={l} height={a} className="shrink-0" aria-hidden>
      <path d={`M${pontos}`} fill="none" stroke="var(--graf-outros)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(ultimo)} cy={y(valores[ultimo])} r={3.5} fill="var(--graf-1)" stroke="var(--card)" strokeWidth={2} />
    </svg>
  )
}
