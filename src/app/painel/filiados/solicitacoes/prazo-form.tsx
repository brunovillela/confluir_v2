"use client"

import { startTransition, useActionState } from "react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type EstadoForm } from "@/lib/contas"

import { salvarPrazoAvaliacaoAction } from "./actions"

/** "Prazo para avaliar": quantos dias a entidade se dá depois da ficha enviada. */
export function PrazoForm({ dias }: { dias: number }) {
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(salvarPrazoAvaliacaoAction, {})
  return (
    <form
      className="mb-4 flex flex-wrap items-center gap-2 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        const dados = new FormData(e.currentTarget)
        startTransition(() => acao(dados))
      }}
    >
      <label htmlFor="prazo-dias">Prazo para avaliar (dias)</label>
      <Input id="prazo-dias" name="dias" type="number" min={1} max={60} required defaultValue={dias} className="w-20" />
      <Button type="submit" variant="outline" size="sm" disabled={pendente}>
        Salvar
      </Button>
      {estado.erro && <span className="text-destructive">{estado.erro}</span>}
      {estado.ok && <span className="text-success-fg">{estado.ok}</span>}
    </form>
  )
}
