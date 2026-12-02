"use client"

import { useActionState, useState } from "react"
import { Loader2, MessageSquarePlus, Send } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { pedirAlteracaoAction } from "./actions"

/**
 * Depois que a equipe começou a atender, quem viaja não edita nem cancela
 * sozinho: pede, e a equipe responde (a reserva pode já ter custo).
 */
export function PedirAlteracao({ viagemId }: { viagemId: string }) {
  const [aberto, setAberto] = useState(false)
  const [tipo, setTipo] = useState<"alteracao" | "cancelamento">("alteracao")
  const [estado, formAction, pendente] = useActionState(pedirAlteracaoAction, {})
  const envio = useEnvioFormulario(formAction, estado)

  if (estado.ok) {
    return (
      <Alert variant="success">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  }
  if (!aberto) {
    return (
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => setAberto(true)}>
          <MessageSquarePlus />
          Pedir alteração ou cancelamento
        </Button>
      </div>
    )
  }
  return (
    <form action={formAction} {...envio} className="grid gap-3 rounded-lg border p-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="viagem_id" value={viagemId} />
      <input type="hidden" name="tipo" value={tipo} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-semibold">O que você precisa</legend>
        <div className="flex flex-wrap gap-2">
          {(["alteracao", "cancelamento"] as const).map((t) => (
            <Button
              key={t}
              type="button"
              size="sm"
              variant={tipo === t ? "default" : "outline"}
              aria-pressed={tipo === t}
              onClick={() => setTipo(t)}
            >
              {t === "alteracao" ? "Alterar a viagem" : "Cancelar a viagem"}
            </Button>
          ))}
        </div>
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor="texto-alteracao">
          {tipo === "alteracao" ? "O que precisa mudar *" : "Por que a viagem não vai mais acontecer *"}
        </Label>
        <Textarea
          id="texto-alteracao"
          name="texto"
          rows={3}
          required
          maxLength={2000}
          placeholder={
            tipo === "alteracao"
              ? "Ex.: a reunião mudou para quinta; preciso voltar no voo da noite."
              : "Ex.: o evento foi adiado."
          }
        />
        <p className="text-muted-foreground text-xs">
          Vai para a equipe de viagens. A reserva pode já ter custo — quanto antes, melhor.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
          Fechar
        </Button>
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Send />}
          Enviar pedido
        </Button>
      </div>
    </form>
  )
}
