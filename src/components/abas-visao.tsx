import type { LucideIcon } from "lucide-react"

import { Alternador } from "@/components/alternador"

/**
 * Abas de visão de uma tela (Lista, Quadro, Calendário…), como links: a
 * visão vai na URL e os filtros seguem junto. Desenho do `Alternador`.
 */
export function AbasVisao({
  abas,
  atual,
}: {
  abas: { id: string; rotulo: string; href: string; icone: LucideIcon }[]
  atual: string
}) {
  return (
    <Alternador
      rotulo="Visão"
      itens={abas.map((a) => ({ href: a.href, rotulo: a.rotulo, icone: a.icone, ativo: a.id === atual }))}
    />
  )
}
