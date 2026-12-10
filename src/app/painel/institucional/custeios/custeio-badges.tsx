import { Badge } from "@/components/ui/badge"
import {
  ROTULOS_SITUACAO_CUSTEIO,
  type SituacaoCusteio,
} from "@/lib/custeio-constantes"

const CLASSE: Record<string, string> = {
  rascunho: "",
  aguardando_autorizacao: "border-warning/40 bg-warning/10 text-warning-fg",
  autorizado: "border-success/40 bg-success/10 text-success-fg",
  concluido: "border-info/40 bg-info/10 text-info-fg",
  reprovado: "border-error/40 bg-error/10 text-error-fg",
  cancelado: "opacity-70",
}

/** Badge da situação interna do custeio (antes da alçada do Financeiro). */
export function SituacaoCusteioBadge({ situacao }: { situacao: string }) {
  const s = situacao as SituacaoCusteio
  const rotulo = ROTULOS_SITUACAO_CUSTEIO[s] ?? situacao
  return (
    <Badge variant="outline" className={CLASSE[s] ?? ""}>
      {rotulo}
    </Badge>
  )
}
