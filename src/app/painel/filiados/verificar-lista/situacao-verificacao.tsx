import { Badge } from "@/components/ui/badge"
import type { Verificacao } from "@/lib/db/filiacao-verificacao-lista"
import { type Situacao, ROTULOS_SITUACAO } from "@/lib/verificacao-lista"

export function SituacaoVerificacao({ situacao }: { situacao: Verificacao["situacao"] }) {
  if (situacao === "pronta") return <Badge variant="success">Pronta</Badge>
  if (situacao === "lendo") return <Badge variant="outline">Lendo…</Badge>
  return <Badge variant="destructive">Falhou</Badge>
}

const VARIANTE: Record<Situacao, "success" | "info" | "warning" | "outline" | "error"> = {
  filiado: "success",
  em_filiacao: "info",
  em_desfiliacao: "warning",
  sem_filiacao: "outline",
  homonimos: "warning",
  nao_encontrado: "error",
}

export function SituacaoPessoa({ situacao }: { situacao: Situacao }) {
  return <Badge variant={VARIANTE[situacao]}>{ROTULOS_SITUACAO[situacao]}</Badge>
}
