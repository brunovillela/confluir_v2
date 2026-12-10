import Link from "next/link"
import type { LucideIcon } from "lucide-react"

import { cn } from "@/lib/utils"

export type ItemAlternador = {
  href: string
  rotulo: React.ReactNode
  ativo: boolean
  icone?: LucideIcon
  /** Selo com a contagem ao lado do rótulo. */
  contador?: number | null
}

/**
 * Segmento por link (fundo cinza, o item ativo em destaque): o desenho único
 * das abas e alternadores do painel (onda 3 de design, 10/12/2026). O estado
 * fica na URL, então voltar e recarregar mantêm a escolha.
 *
 * Uso (DESIGN.md › Abas e alternadores):
 *  - abas de seção da mesma coisa → `AbasLink` (que usa este);
 *  - modo de ver os mesmos dados (Extrato/Lista, Individual/Em massa),
 *    período ou ano → este, direto, ou `AbasVisao` quando cada visão tem ícone.
 *
 * `tamanho="sm"` (32 px, a altura dos botões `sm`): quando fica na mesma
 * linha de botões, numa barra de ferramentas.
 */
export function Alternador({
  itens,
  rotulo,
  tamanho = "padrao",
  className,
}: {
  itens: ItemAlternador[]
  /** Nome do conjunto para leitores de tela ("Visão", "Ano", "Período"). */
  rotulo: string
  tamanho?: "padrao" | "sm"
  className?: string
}) {
  return (
    <nav
      aria-label={rotulo}
      className={cn(
        "bg-muted inline-flex w-fit max-w-full gap-1 overflow-x-auto rounded-lg text-sm",
        tamanho === "sm" ? "p-0.5" : "p-1",
        className
      )}
    >
      {itens.map((item) => {
        const Icone = item.icone
        return (
          <Link
            scroll={false}
            key={item.href}
            href={item.href}
            aria-current={item.ativo ? "page" : undefined}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 transition-colors",
              tamanho === "sm" ? "py-1" : "py-1.5",
              item.ativo
                ? "bg-background text-foreground font-medium shadow-xs"
                : "text-muted-foreground hover:text-foreground hover:bg-background/50"
            )}
          >
            {Icone && <Icone aria-hidden className="size-4" />}
            {item.rotulo}
            {item.contador !== undefined && item.contador !== null && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-px text-2xs leading-4 font-medium tabular-nums",
                  item.ativo ? "bg-primary text-primary-foreground" : "bg-background/80 text-muted-foreground border"
                )}
              >
                {item.contador.toLocaleString("pt-BR")}
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
