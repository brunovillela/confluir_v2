"use client"

import { useActionState, useState } from "react"
import { Loader2, Send, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { type EstadoForm } from "@/lib/contas"

import { cancelarCompensacaoAction, pedirCompensacaoAction } from "./compensacao-actions"

/**
 * Pedido de compensação do banco de horas (19/12/2026): o dia inteiro ou um
 * intervalo, antes ou depois do dia. `hoje` = AAAA-MM-DD em São Paulo.
 */
export function PedirCompensacaoForm({ hoje }: { hoje: string }) {
  // "Pedir outro dia" remonta o formulário: o estado da action volta ao início.
  const [chave, setChave] = useState(0)
  return <FormularioCompensacao key={chave} hoje={hoje} novo={() => setChave((k) => k + 1)} />
}

function FormularioCompensacao({ hoje, novo }: { hoje: string; novo: () => void }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(pedirCompensacaoAction, {})
  const [parte, setParte] = useState(false)
  const [data, setData] = useState("")
  if (estado.ok)
    return (
      <div className="grid gap-2">
        <p className="text-success-fg text-sm">{estado.ok}</p>
        <Button type="button" variant="outline" size="sm" className="w-fit" onClick={novo}>
          Pedir outro dia
        </Button>
      </div>
    )
  const passado = data !== "" && data < hoje
  return (
    <form action={formAction} className="grid gap-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5 sm:max-w-xs">
        <Label htmlFor="comp-data">Dia</Label>
        <Input id="comp-data" name="data" type="date" required value={data} onChange={(e) => setData(e.target.value)} aria-invalid={estado.campo === "data"} />
        {passado && (
          <span className="text-warning-fg text-xs">Dia que já passou: o pedido vai com o aviso de que foi informado depois da compensação.</span>
        )}
      </div>
      <fieldset className="grid gap-1.5 text-sm">
        <legend className="mb-1 text-sm font-medium">Quanto</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="periodo" value="inteiro" checked={!parte} onChange={() => setParte(false)} />
          O dia inteiro (não venho)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="periodo" value="parte" checked={parte} onChange={() => setParte(true)} />
          Parte do dia (chego mais tarde ou saio mais cedo)
        </label>
      </fieldset>
      {parte && (
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="comp-ini">Das</Label>
            <Input id="comp-ini" name="hora_inicio" type="time" required className="w-32" aria-invalid={estado.campo === "hora_inicio"} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="comp-fim">Às</Label>
            <Input id="comp-fim" name="hora_fim" type="time" required className="w-32" aria-invalid={estado.campo === "hora_fim"} />
          </div>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="comp-obs">Observação (opcional)</Label>
        <Textarea id="comp-obs" name="observacao" rows={2} maxLength={500} placeholder="Ex.: combinado com a coordenação na reunião de segunda" />
      </div>
      <Button type="submit" disabled={pendente} className="w-fit">
        {pendente ? <Loader2 className="animate-spin" /> : <Send />}
        Pedir a compensação
      </Button>
    </form>
  )
}

export function CancelarCompensacaoBotao({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(cancelarCompensacaoAction, {})
  if (estado.ok) return <span className="text-success-fg text-xs">{estado.ok}</span>
  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        if (!confirm("Cancelar este pedido de compensação?")) e.preventDefault()
      }}
      className="inline-flex flex-wrap items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" className="text-destructive h-7 px-2" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <X />}
        Cancelar
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
