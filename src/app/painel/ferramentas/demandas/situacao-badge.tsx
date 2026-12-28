import { Badge } from "@/components/ui/badge"

const CLASSE_SITUACAO: Record<string, string> = {
  "A fazer": "border-warning/40 bg-warning/10 text-warning-fg",
  Fazendo: "border-primary/40 text-primary",
  Feito: "text-muted-foreground",
}

/** Etiqueta da situação da demanda (lista e página da demanda). */
export function SituacaoBadge({ situacao }: { situacao: string | null }) {
  return (
    <Badge variant="outline" className={CLASSE_SITUACAO[situacao ?? ""] ?? "text-muted-foreground"}>
      {situacao ?? "—"}
    </Badge>
  )
}
