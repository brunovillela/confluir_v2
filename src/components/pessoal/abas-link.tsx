import Link from "next/link"
import { ArrowUpRight } from "lucide-react"

import { Alternador } from "@/components/alternador"

/**
 * Abas por link (o estado fica na URL, ?aba=): voltar e recarregar mantêm a
 * aba. Padrão das áreas do Pessoal.
 *
 * Visual (01/12/2026): segmento (fundo cinza, a aba ativa em destaque) com o
 * contador em selo; desde 10/12/2026 é o `Alternador`, o mesmo de todo o
 * painel. Link que leva a outra página não é aba: vai em `atalhos`, à
 * direita, com a seta de "abre outra tela".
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
  const selo = (n: number | null | undefined) =>
    n !== undefined && n !== null ? (
      <span className="bg-background/80 text-muted-foreground rounded-full border px-1.5 py-px text-2xs leading-4 font-medium tabular-nums">
        {n.toLocaleString("pt-BR")}
      </span>
    ) : null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <Alternador rotulo={rotulo} itens={abas} />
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
