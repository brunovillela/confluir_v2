"use client"

import { useActionState } from "react"
import { Loader2, Undo2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

import { desfazerFaturaAction } from "../actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/**
 * Desfazer a fatura: enquanto a ordem está em autorização (lançou errado) ou
 * depois que o financeiro a cancelou — aí a ordem e a compra ficam no
 * histórico, canceladas, e só os itens voltam para "a faturar".
 */
export function DesfazerFatura({ id, ordemCancelada = false }: { id: string; ordemCancelada?: boolean }) {
  const [estado, formAction, pendente] = useActionState(desfazerFaturaAction, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      confirmarEnvio(
        e,
        ordemCancelada
          ? "Desfazer esta fatura? A ordem cancelada e a compra continuam no histórico; os itens voltam para “a faturar” e a fatura pode ser lançada de novo. Depois disso, a ordem cancelada não pode mais ser reaberta."
          : "Desfazer esta fatura? A ordem de pagamento e a compra são apagadas e os itens voltam para “a faturar”."
      )
    },
  })
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      <input type="hidden" name="id" value={id} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex items-center justify-end gap-3">
        <p className="text-muted-foreground text-xs">
          {ordemCancelada
            ? "A ordem desta fatura foi cancelada. Desfaça para lançar os itens de novo."
            : "Lançou errado? Enquanto a ordem está em autorização, dá para desfazer."}
        </p>
        <Button
          type="submit"
          variant="ghost"
          className="text-destructive hover:text-destructive"
          disabled={pendente}
        >
          {pendente ? <Loader2 className="animate-spin" /> : <Undo2 />}
          Desfazer fatura
        </Button>
      </div>
    </form>
  )
}
