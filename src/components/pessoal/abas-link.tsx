import Link from "next/link"
import { ArrowUpRight } from "lucide-react"

import { cn } from "@/lib/utils"

/**
 * Abas por link (o estado fica na URL, ?aba=): voltar e recarregar mantêm a
 * aba. Padrão das áreas do Pessoal.
 *
 * Visual (01/12/2026): segmento (fundo cinza, a aba ativa em destaque) com o
 * contador em selo. Link que leva a outra página não é aba: vai em `atalhos`,
 * à direita, com a seta de "abre outra tela".
 */
export function AbasLink({
  abas,
  atalhos = [],
  rotulo,
}: {
  abas: { href: string; rotulo: string; ativo: boolean; contador?: number | null }[]
  /** Outras telas da área (não são visões desta página). */
  atalhos?: { href: string; rotulo: string; contador?: number | null }[]
  /** Nome do conjunto para leitores de tela. */
  rotulo: string
}) {
  const selo = (n: number | null | undefined, ativo = false) =>
    n !== undefined && n !== null ? (
      <span
        className={cn(
          "rounded-full px-1.5 py-px text-[11px] leading-4 font-medium tabular-nums",
          ativo ? "bg-primary text-primary-foreground" : "bg-background/80 text-muted-foreground border"
        )}
      >
        {n.toLocaleString("pt-BR")}
      </span>
    ) : null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <nav aria-label={rotulo} className="bg-muted inline-flex max-w-full gap-1 overflow-x-auto rounded-lg p-1 text-sm">
        {abas.map((a) => (
          <Link
            scroll={false}
            key={a.href}
            href={a.href}
            aria-current={a.ativo ? "page" : undefined}
            className={cn(
              "inline-flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 transition-colors",
              a.ativo ? "bg-background text-foreground font-medium shadow-xs" : "text-muted-foreground hover:text-foreground hover:bg-background/50"
            )}
          >
            {a.rotulo}
            {selo(a.contador, a.ativo)}
          </Link>
        ))}
      </nav>
      {atalhos.length > 0 && (
        <nav aria-label="Outras telas" className="flex flex-wrap items-center gap-1 text-sm">
          {atalhos.map((a) => (
            <Link
              key={a.href}
              href={a.href}
              className="text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 transition-colors"
            >
              {a.rotulo}
              {selo(a.contador)}
              <ArrowUpRight className="size-3.5" />
            </Link>
          ))}
        </nav>
      )}
    </div>
  )
}
