"use client"

import { useActionState } from "react"
import { Check, Loader2, Undo2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { marcarLancamentoAction } from "./actions"

/** Botão "Lancei no Secullum" / "Desfazer" de um dia. */
export function MarcarLancamento({ remessaId, registroId, data, lancado }: { remessaId: string; registroId: string; data: string; lancado: boolean }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(marcarLancamentoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="flex flex-col items-start gap-1">
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="hidden" name="registro_id" value={registroId} />
      <input type="hidden" name="data" value={data} />
      <input type="hidden" name="lancado" value={lancado ? "0" : "1"} />
      <Button type="submit" size="sm" variant={lancado ? "ghost" : "outline"} disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : lancado ? <Undo2 /> : <Check />}
        {lancado ? "Desfazer" : "Lancei no Secullum"}
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
