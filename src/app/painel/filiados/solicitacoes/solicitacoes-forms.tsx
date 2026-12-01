"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

import { avaliarSolicitacaoAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

export function AvaliarFichaForm({
  id,
  refiliacao = false,
  alertaAssinatura = null,
}: {
  id: string
  refiliacao?: boolean
  /** A assinatura não confere (item 33): aprovar pede confirmação. */
  alertaAssinatura?: string | null
}) {
  const [estado, formAction, pendente] = useActionState(
    avaliarSolicitacaoAction,
    {}
  )
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <input type="hidden" name="id" value={id} />
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="motivo">Motivo (obrigatório para reprovar)</Label>
        <Textarea id="motivo" name="motivo" rows={2} />
      </div>
      {alertaAssinatura && (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="aceitar_sem_assinatura" className="mt-0.5 size-4 shrink-0" />
          <span>
            <strong>{alertaAssinatura}</strong> Conferi a ficha por outro meio (assinatura à mão, presencial) e quero aprovar
            mesmo assim.
          </span>
        </label>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decisao" value="aprovar" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {refiliacao ? "Aprovar e atualizar o cadastro" : "Aprovar e criar filiação"}
        </Button>
        <Button
          type="submit"
          name="decisao"
          value="reprovar"
          variant="destructive"
          disabled={pendente}
        >
          Reprovar
        </Button>
      </div>
    </form>
  )
}
