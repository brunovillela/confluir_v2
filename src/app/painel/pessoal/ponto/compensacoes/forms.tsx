"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type EstadoForm } from "@/lib/contas"

import { decidirCompensacaoAction } from "./actions"

/** Autorizar ou recusar um pedido de compensação (a recusa pede o motivo). */
export function DecidirCompensacaoForm({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(decidirCompensacaoAction, {})
  const [recusando, setRecusando] = useState(false)
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return (
    <form action={formAction} className="grid gap-2">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="id" value={id} />
      {recusando && <Input name="obs" placeholder="Por que não pode ser autorizada (a pessoa vai ler)" required minLength={5} aria-label="Motivo da recusa" />}
      <div className="flex flex-wrap gap-2">
        {!recusando ? (
          <>
            <Button type="submit" name="decisao" value="autorizar" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />}
              Autorizar
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setRecusando(true)} disabled={pendente}>
              <X />
              Recusar
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" name="decisao" value="recusar" variant="destructive" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <X />}
              Confirmar a recusa
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRecusando(false)} disabled={pendente}>
              Voltar
            </Button>
          </>
        )}
      </div>
    </form>
  )
}
