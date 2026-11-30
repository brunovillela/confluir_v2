"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, MessageSquareWarning } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { responderCienciaAction } from "./ciencia-actions"

/** Botões da ciência de um espelho: de acordo, ou contestar com o motivo. */
export function CienciaEspelhoForm({ registroId, remessaNome, hash }: { registroId: string; remessaNome: string; hash: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(responderCienciaAction, {})
  const [contestando, setContestando] = useState(false)
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
      const resposta = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value")
      if (resposta === "concordo")
        confirmarEnvio(e, {
          titulo: `De acordo com o espelho de ${remessaNome}?`,
          descricao: "Você confirma que conferiu as marcações e as horas do mês. Fica registrado com a data, a hora e o código do espelho; se o espelho mudar depois, a ciência é pedida de novo.",
          confirmar: "Estou de acordo",
        })
    },
  })
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  return (
    <form action={formAction} {...envio} className="grid gap-2">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="registro_id" value={registroId} />
      <input type="hidden" name="hash" value={hash} />
      {contestando && (
        <Textarea
          name="motivo"
          required
          minLength={5}
          maxLength={2000}
          rows={3}
          placeholder="O que está errado: o dia e o que faltou ou sobrou (ex.: dia 12 trabalhei até 19h e saiu 17h)"
          aria-label="Motivo da contestação"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {!contestando ? (
          <>
            <Button type="submit" name="resposta" value="concordo" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />}
              Estou de acordo
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setContestando(true)}>
              <MessageSquareWarning />
              Contestar
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" name="resposta" value="contesto" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <MessageSquareWarning />}
              Enviar contestação ao Pessoal
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setContestando(false)}>
              Voltar
            </Button>
          </>
        )}
      </div>
    </form>
  )
}
