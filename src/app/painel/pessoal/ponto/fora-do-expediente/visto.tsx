"use client"

import { useActionState, useState } from "react"
import { Eye, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { desmarcarUsoVistoAction, marcarUsoVistoAction, type EstadoVisto } from "./actions"

/** Marcar como visto, com observação opcional. Leva o que estava na tela, para o que surgir depois não passar por visto. */
export function MarcarVistoForm({
  usuarioId,
  nome,
  mes,
  considerado,
  dias,
}: {
  usuarioId: string
  nome: string
  mes: string
  considerado: number
  dias: string[]
}) {
  const [estado, formAction, pendente] = useActionState<EstadoVisto, FormData>(marcarUsoVistoAction, {})
  const [aberto, setAberto] = useState(false)
  if (!aberto)
    return (
      <Button type="button" variant="outline" size="sm" className="mt-2 w-fit" onClick={() => setAberto(true)} aria-label={`Marcar como visto: ${nome}`}>
        <Eye />
        Marcar como visto
      </Button>
    )
  return (
    <form action={formAction} className="mt-2 grid w-72 gap-2 rounded-md border p-3">
      {estado.erro && (
        <p role="alert" className="text-destructive text-sm">
          {estado.erro}
        </p>
      )}
      <input type="hidden" name="usuario" value={usuarioId} />
      <input type="hidden" name="mes" value={mes} />
      <input type="hidden" name="considerado" value={considerado} />
      <input type="hidden" name="dias" value={dias.join(",")} />
      <Input name="observacao" maxLength={300} placeholder="Observação (opcional)" aria-label="Observação do visto" />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Eye />}
          Confirmar visto
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setAberto(false)} disabled={pendente}>
          Voltar
        </Button>
      </div>
    </form>
  )
}

export function DesfazerVistoForm({ usuarioId, nome, mes }: { usuarioId: string; nome: string; mes: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoVisto, FormData>(desmarcarUsoVistoAction, {})
  return (
    <form action={formAction} className="inline">
      <input type="hidden" name="usuario" value={usuarioId} />
      <input type="hidden" name="mes" value={mes} />
      <Button type="submit" variant="link" size="sm" disabled={pendente} className="h-auto p-0 text-xs" aria-label={`Desfazer o visto: ${nome}`}>
        Desfazer
      </Button>
      {estado.erro && (
        <span role="alert" className="text-destructive ml-2">
          {estado.erro}
        </span>
      )}
    </form>
  )
}
