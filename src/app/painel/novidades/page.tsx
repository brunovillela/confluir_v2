import type { Metadata } from "next"
import Link from "next/link"
import { Sparkles } from "lucide-react"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { requireSessaoPainel } from "@/lib/auth"
import { formatarData } from "@/lib/formato"
import { MODULOS_NOVIDADE, NOVIDADES, porModulo, type ModuloNovidade } from "@/lib/novidades"
import { cn } from "@/lib/utils"

export const metadata: Metadata = { title: "O que há de novo — Confluir" }

/** Módulos que têm pelo menos um item, na ordem do menu, com a contagem. */
const CONTAGEM = MODULOS_NOVIDADE.map((modulo) => ({
  modulo,
  total: NOVIDADES.reduce((n, nv) => n + nv.itens.filter((i) => i.modulo === modulo).length, 0),
})).filter((m) => m.total > 0)

export default async function NovidadesPage({
  searchParams,
}: {
  searchParams: Promise<{ modulo?: string }>
}) {
  await requireSessaoPainel()
  const { modulo: pedido } = await searchParams
  const filtro = MODULOS_NOVIDADE.find((m) => m === pedido) as ModuloNovidade | undefined

  // Com filtro, só as entregas que mexeram naquele módulo.
  const entregas = NOVIDADES.map((n) => ({
    ...n,
    grupos: porModulo(filtro ? n.itens.filter((i) => i.modulo === filtro) : n.itens),
  })).filter((n) => n.grupos.length > 0)

  return (
    <>
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <Sparkles className="text-muted-foreground size-5" />
          <h1 className="text-2xl font-semibold tracking-tight">O que há de novo</h1>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          O que mudou no Confluir a cada entrega, da mais recente para a mais antiga, separado
          por módulo. Escolha um módulo para ver só o que mudou nele.
        </p>
      </div>

      <nav aria-label="Filtrar por módulo" className="flex flex-wrap gap-1.5">
        <FiltroLink href="/painel/novidades" ativo={!filtro}>
          Todos
        </FiltroLink>
        {CONTAGEM.map(({ modulo, total }) => (
          <FiltroLink
            key={modulo}
            href={`/painel/novidades?modulo=${encodeURIComponent(modulo)}`}
            ativo={filtro === modulo}
          >
            {modulo} <span className="text-muted-foreground tabular-nums">{total}</span>
          </FiltroLink>
        ))}
      </nav>

      {entregas.map((n) => (
        <Card key={n.id}>
          <CardHeader className="pb-3">
            {/* Com filtro, o título da entrega (a mudança principal do dia) pode
                ser de outro módulo: fica só a data. */}
            <CardTitle className="flex flex-wrap items-baseline gap-x-3 text-base">
              {formatarData(n.id)}
              {!filtro && (
                <span className="text-muted-foreground text-xs font-normal">{n.titulo}</span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4">
            {n.grupos.map((g) => (
              <section key={g.modulo} aria-label={g.modulo}>
                {!filtro && (
                  <h2 className="text-muted-foreground mb-1 text-xs font-semibold tracking-wide uppercase">
                    {g.modulo}
                  </h2>
                )}
                <ul className="list-disc space-y-1.5 pl-5 text-sm">
                  {g.textos.map((texto, i) => (
                    <li key={i}>{texto}</li>
                  ))}
                </ul>
              </section>
            ))}
          </CardContent>
        </Card>
      ))}
    </>
  )
}

function FiltroLink({
  href,
  ativo,
  children,
}: {
  href: string
  ativo: boolean
  children: React.ReactNode
}) {
  return (
    <Link
      href={href}
      aria-current={ativo ? "page" : undefined}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors",
        ativo ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
      )}
    >
      {children}
    </Link>
  )
}
