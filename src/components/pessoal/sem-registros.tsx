import Link from "next/link"
import { Plus } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * No lugar de um cartão vazio (01/12/2026): uma linha só, tracejada, com o
 * que não há e, se couber, o botão de lançar.
 */
export function SemRegistros({ children, acao }: { children: React.ReactNode; acao?: React.ReactNode }) {
  return (
    <div className="text-muted-foreground flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed px-4 py-3 text-sm">
      <span>{children}</span>
      {acao}
    </div>
  )
}

/** O botão "Lançar …" que leva ao formulário da área (fechado até ser pedido). */
export function BotaoLancar({ href, rotulo }: { href: string; rotulo: string }) {
  return (
    <Button size="sm" variant="outline" asChild>
      <Link href={href}>
        <Plus />
        {rotulo}
      </Link>
    </Button>
  )
}
