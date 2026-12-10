import { Badge } from "@/components/ui/badge"

/**
 * Situação derivada do cupom: cancelado > reservado (vinculado a um serviço)
 * > aguardando. A retirada do cupom não garante reserva nem serviço — por
 * isso "aguardando" é o estado de emissão.
 */
export function SituacaoCupomBadge({
  cancelado,
  servicoId,
}: {
  cancelado: boolean | null
  servicoId: string | null
}) {
  if (cancelado === true) {
    return (
      <Badge variant="error">
        Cancelado
      </Badge>
    )
  }
  if (servicoId) {
    return (
      <Badge
        variant="success"
       
      >
        Reservado
      </Badge>
    )
  }
  return (
    <Badge variant="warning">
      Aguardando
    </Badge>
  )
}
