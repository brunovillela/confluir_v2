import Link from "next/link"
import { CircleAlert, TriangleAlert } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { hrefPendencia, type PendenciaGuiado } from "@/lib/votacao-guiado"

/**
 * Pendências da rodada (Onda 2): o que deixa o cadastro incompleto e o que
 * convém resolver, cada item com o link que resolve. Vai no alto da página,
 * antes das abas e dos botões (alertas antes das áreas).
 */
export function PendenciasRodada({
  rodadaId,
  pendencias,
  guiado = true,
  naRodada = true,
}: {
  rodadaId: string
  pendencias: PendenciaGuiado[]
  /** Mostra "Continuar no cadastro guiado" quando o cadastro está incompleto. */
  guiado?: boolean
  /** Na própria página da rodada, o que se corrige nela não ganha link. */
  naRodada?: boolean
}) {
  if (pendencias.length === 0) return null
  const bloqueia = pendencias.filter((p) => p.gravidade === "bloqueia")
  const atencao = pendencias.filter((p) => p.gravidade === "atencao")
  return (
    <Alert variant={bloqueia.length ? "warning" : "info"}>
      <AlertDescription className="grid gap-2">
        <span className="font-medium">
          {bloqueia.length ? "Cadastro incompleto." : "Pontos de atenção nesta rodada."}
        </span>
        <ul className="grid gap-1.5">
          {[...bloqueia, ...atencao].map((p) => (
            <li key={p.chave} className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {p.gravidade === "bloqueia" ? (
                <CircleAlert className="text-destructive size-4 shrink-0" aria-label="Falta" />
              ) : (
                <TriangleAlert className="text-warning-fg size-4 shrink-0" aria-label="Atenção" />
              )}
              <span>{p.texto}</span>
              {!(naRodada && p.onde === "rodada") && (
                <Link href={hrefPendencia(p, rodadaId)} className="font-medium underline underline-offset-4">
                  Resolver
                </Link>
              )}
            </li>
          ))}
        </ul>
        {guiado && bloqueia.length > 0 && (
          <span>
            <Button size="sm" variant="outline" asChild>
              <Link href={`/painel/representacao/votacoes/guiado?rodada=${rodadaId}`}>Continuar no cadastro guiado</Link>
            </Button>
          </span>
        )}
      </AlertDescription>
    </Alert>
  )
}
