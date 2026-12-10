import { Badge } from "@/components/ui/badge"
import { ROTULOS_NIVEL_PROJETO, type NivelProjeto } from "@/lib/projetos-constantes"

const CORES: Record<NivelProjeto, string> = {
  atrasado: "border-error/40 bg-error/10 text-error-fg",
  atencao: "border-warning/40 bg-warning/10 text-warning-fg",
  no_prazo: "border-success/40 bg-success/10 text-success-fg",
  finalizado: "text-muted-foreground",
}

/** Selo da situação calculada do projeto (carteira); os motivos vão no title. */
export function SeloSituacaoProjeto({ nivel, motivos = [] }: { nivel: NivelProjeto; motivos?: string[] }) {
  return (
    <Badge variant="outline" className={CORES[nivel]} title={motivos.length ? motivos.join(" · ") : undefined}>
      {ROTULOS_NIVEL_PROJETO[nivel]}
    </Badge>
  )
}
