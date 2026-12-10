import * as React from "react"
import { Search } from "lucide-react"

import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

type CampoBuscaProps = Omit<React.ComponentProps<typeof Input>, "type"> & {
  /** Classes do invólucro (largura): o padrão cresce na linha até 24rem. */
  className?: string
}

/**
 * Campo de busca das listas: lupa à esquerda e o `Input` padrão (32 px, 44 px no
 * toque). Nunca fica mais estreito que 12rem (`basis-48`): numa barra com
 * filtros ou chips ao lado, o que não couber desce para a linha de baixo em vez
 * de espremer o campo até sobrar só a lupa (era o caso de Funcionários no
 * celular). Vai dentro de um `<form method="GET">` com o botão Buscar.
 */
export function CampoBusca({ className, ...props }: CampoBuscaProps) {
  return (
    <div className={cn("relative min-w-0 flex-1 basis-48 sm:max-w-sm", className)}>
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      <Input type="search" className="pl-8" {...props} />
    </div>
  )
}
