"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { FREQUENCIAS } from "@/lib/pessoal-sst-constantes"

import { salvarLimiarRotina } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"

export function LimiarForm({ atual }: { atual: string }) {
  const [estado, action, pendente] = useActionState(salvarLimiarRotina, {})
  const envio = useEnvioFormulario(action, estado)
  return (
    <form action={action} {...envio} className="flex flex-wrap items-end gap-3">
      {estado.erro && (
        <Alert variant="destructive" className="w-full">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      {estado.ok && (
        <Alert className="border-success/40 text-success-fg w-full">
          <AlertDescription>{estado.ok}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-1.5">
        <Label htmlFor="sst_rotina_frequencia">
          Rotineira a partir de (frequência)
        </Label>
        <SelectNativo
          id="sst_rotina_frequencia"
          name="sst_rotina_frequencia"
          defaultValue={atual}
          className="w-auto"
        >
          {FREQUENCIAS.filter((f) => f.valor !== "sob_demanda").map((f) => (
            <option key={f.valor} value={f.valor}>
              {f.rotulo}
            </option>
          ))}
        </SelectNativo>
      </div>
      <Button type="submit" disabled={pendente}>
        {pendente && <Loader2 className="animate-spin" />}
        Salvar limiar
      </Button>
    </form>
  )
}
