"use client"

import { useActionState, useId, useState } from "react"
import { Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio, type OpcoesConfirmacao } from "@/components/ui/confirmacao"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import type { EstadoForm } from "@/lib/contas"

/**
 * Botão de uma ação sobre o documento (tornar vigente, arquivar, descartar…).
 * Com `motivo`, o botão abre o campo antes de enviar; com `pergunta`, pede
 * confirmação.
 */
export function AcaoDocumento({
  acao,
  campos,
  rotulo,
  icone,
  pergunta,
  motivo,
  variante = "outline",
}: {
  acao: (prev: EstadoForm, dados: FormData) => Promise<EstadoForm>
  campos: Record<string, string>
  rotulo: string
  icone?: React.ReactNode
  pergunta?: string | OpcoesConfirmacao
  motivo?: { rotulo: string; obrigatorio: boolean }
  variante?: "default" | "outline" | "ghost" | "destructive"
}) {
  const [estado, formAction, pendente] = useActionState(acao, {})
  const [aberto, setAberto] = useState(false)
  const id = useId()
  const envio = useEnvioFormulario(formAction, estado, { antes: (e) => pergunta && confirmarEnvio(e, pergunta) })

  if (motivo && !aberto) {
    return (
      <Button type="button" size="sm" variant={variante} onClick={() => setAberto(true)}>
        {icone}
        {rotulo}
      </Button>
    )
  }
  return (
    <form action={formAction} {...envio} className={motivo ? "grid w-full max-w-md gap-2 rounded-md border p-3" : "inline-flex flex-col items-start gap-1"}>
      {Object.entries(campos).map(([nome, valor]) => (
        <input key={nome} type="hidden" name={nome} value={valor} />
      ))}
      {motivo && (
        <div className="grid gap-1.5">
          <Label htmlFor={id}>
            {motivo.rotulo}
            {motivo.obrigatorio ? " *" : " (opcional)"}
          </Label>
          <Textarea id={id} name="motivo" rows={3} required={motivo.obrigatorio} autoFocus />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" variant={variante} disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : icone}
          {rotulo}
        </Button>
        {motivo && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setAberto(false)}>
            Cancelar
          </Button>
        )}
      </div>
      {estado.erro && (
        <p role="alert" className="text-destructive max-w-72 text-xs">
          {estado.erro}
        </p>
      )}
    </form>
  )
}
