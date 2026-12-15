"use client"

import { useActionState } from "react"
import { ArrowRightLeft, Loader2, X } from "lucide-react"

import { Button } from "@/components/ui/button"

import { cancelarReservaEquipeAction, remanejarAction } from "./actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"

export function RemanejarForm({
  cupomId,
  quartoAtual,
  totalQuartos,
}: {
  cupomId: string
  quartoAtual: number
  totalQuartos: number
}) {
  const [estado, formAction, pendente] = useActionState(remanejarAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: `Remanejar para o quarto ${new FormData(e.currentTarget).get("quarto")}?`,
        descricao:
          "A reserva muda de quarto em todas as noites da estadia, mesmo com a alocação travada. Ninguém é avisado. Dá para desfazer remanejando de volta.",
        confirmar: "Remanejar",
      }),
  })
  const outros = Array.from({ length: totalQuartos }, (_, i) => i + 1).filter(
    (q) => q !== quartoAtual
  )
  if (outros.length === 0) return null

  return (
    <form action={formAction} {...envio} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="cupom_id" value={cupomId} />
      <SelectNativo name="quarto" className="w-auto" defaultValue={outros[0]} aria-label="Quarto de destino">
        {outros.map((q) => (
          <option key={q} value={q}>
            Quarto {q}
          </option>
        ))}
      </SelectNativo>
      <Button type="submit" size="sm" variant="outline" className="h-8" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
        Remanejar
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      {estado.ok && <span className="text-success-fg text-xs">{estado.ok}</span>}
    </form>
  )
}

/**
 * `filaParada`: por que a lista de espera não oferece vaga agora ("a parte
 * Hospedagem está suspensa", "o portal está fora do ar"), lido pela página na
 * Área do associado. Com ela, a confirmação não promete a oferta na hora —
 * como a ação de Cupons, que já não promete (cupons/actions.ts).
 */
export function CancelarReservaEquipe({ cupomId, filaParada = null }: { cupomId: string; filaParada?: string | null }) {
  const [estado, formAction, pendente] = useActionState(cancelarReservaEquipeAction, {})
  const envio2 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(
          e,
          filaParada
            ? `Cancelar esta reserva? O quarto fica livre, mas a lista de espera está parada (${filaParada}): a vaga só é oferecida quando a Hospedagem e o portal voltarem a ficar habilitados em Filiados › Área do associado.`
            : "Cancelar esta reserva? A vaga vai para a lista de espera."
        )
      },
  })
  if (estado.ok) return <span className="text-success-fg text-xs">{estado.ok}</span>

  return (
    <form
      action={formAction} {...envio2}
      className="inline-flex items-center gap-2"
    >
      <input type="hidden" name="cupom_id" value={cupomId} />
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
      <Button
        type="submit"
        size="sm"
        variant="ghost"
        className="text-destructive hover:text-destructive h-8"
        disabled={pendente}
      >
        {pendente ? <Loader2 className="animate-spin" /> : <X />}
        Cancelar reserva
      </Button>
    </form>
  )
}
