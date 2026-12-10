import { Badge } from "@/components/ui/badge"
import type { SituacaoReembolso } from "@/lib/db/reembolsos"

/** Badge de situação do reembolso de ACT (gestão e funcionário). */
export function SituacaoReembolsoBadge({
  situacao,
}: {
  situacao: SituacaoReembolso
}) {
  if (situacao === "pago") {
    return (
      <Badge variant="success">
        Pago
      </Badge>
    )
  }
  if (situacao === "aprovado") {
    return (
      <Badge variant="info">
        Aprovado
      </Badge>
    )
  }
  if (situacao === "aguardando") {
    return (
      <Badge variant="warning">
        Aguardando
      </Badge>
    )
  }
  if (situacao === "reprovado") {
    return (
      <Badge
        variant="error"
       
      >
        Reprovado
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="text-muted-foreground">
      Cancelado
    </Badge>
  )
}
