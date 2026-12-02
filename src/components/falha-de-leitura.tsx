import { TriangleAlert } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"

/** Diz o que a página não conseguiu carregar (ver lib/falhas-de-leitura.ts). */
export function FalhaDeLeitura({ falhas }: { falhas: string[] }) {
  if (falhas.length === 0) return null
  const lista = new Intl.ListFormat("pt-BR", { type: "conjunction" }).format(falhas)
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertDescription>
        Não foi possível carregar agora: {lista}. O que falta aqui não quer dizer que não existe — recarregue a página. Se
        continuar, avise o suporte do Confluir.
      </AlertDescription>
    </Alert>
  )
}
