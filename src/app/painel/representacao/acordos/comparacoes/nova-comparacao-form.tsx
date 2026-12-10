"use client"

import { useActionState } from "react"
import { GitCompareArrows, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"

import { criarComparacaoAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"

export function NovaComparacaoForm({
  acordos,
  inicialA,
  inicialB,
}: {
  acordos: { id: string; rotulo: string; clausulas: number }[]
  inicialA?: string
  inicialB?: string
}) {
  const [estado, acao, pendente] = useActionState(criarComparacaoAction, {})
  const envio = useEnvioFormulario(acao, estado)
  const opcoes = acordos.map((a) => (
    <option key={a.id} value={a.id} disabled={a.clausulas === 0}>
      {a.rotulo} — {a.clausulas > 0 ? `${a.clausulas} cláusulas` : "sem cláusulas (extraia do PDF)"}
    </option>
  ))
  return (
    <form action={acao} {...envio} className="grid gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="acordo_a">A — base (o anterior, o vigente)</Label>
          <SelectNativo id="acordo_a" name="acordo_a" required defaultValue={inicialA ?? ""}>
            <option value="" disabled>
              Escolha…
            </option>
            {opcoes}
          </SelectNativo>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="acordo_b">B — comparado (o novo, a proposta, outra empresa)</Label>
          <SelectNativo id="acordo_b" name="acordo_b" required defaultValue={inicialB ?? ""}>
            <option value="" disabled>
              Escolha…
            </option>
            {opcoes}
          </SelectNativo>
        </div>
      </div>
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <GitCompareArrows />}
          {pendente ? "Comparando…" : "Comparar"}
        </Button>
        {pendente && (
          <span className="text-muted-foreground text-xs">
            A IA analisa cada mudança — um acordo de 100 cláusulas leva até dois minutos.
          </span>
        )}
      </div>
    </form>
  )
}
