import type { Metadata } from "next"
import { CloudOff } from "lucide-react"

export const metadata: Metadata = { title: "Sistema indisponível — Confluir" }

/**
 * Mostrada pelo proxy quando a consulta do tenant falha (banco fora do ar ou
 * lento demais). Não consulta o banco: precisa abrir justamente nessa hora.
 */
export default function TenantIndisponivelPage() {
  return (
    <main className="bg-muted/30 grid min-h-screen place-items-center p-6">
      <div className="bg-background w-full max-w-md rounded-xl border p-8 text-center shadow-sm">
        <CloudOff className="text-warning-fg mx-auto mb-4 size-8" />
        <h1 className="text-xl font-semibold tracking-tight">
          Sistema temporariamente indisponível
        </h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Não conseguimos falar com o servidor agora. Seus dados estão
          guardados: tente de novo em alguns minutos. Se continuar, avise o
          suporte do Confluir.
        </p>
      </div>
    </main>
  )
}
