"use client"

import { useActionState } from "react"
import { Loader2, Save } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { type EstadoForm } from "@/lib/contas"
import { type OpcaoPessoa } from "@/lib/db/nucleo"
import { cn } from "@/lib/utils"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Textarea } from "@/components/ui/textarea"

import { PartirDeModelo, type ModeloParaDemanda } from "./partir-de-modelo"

export type DemandaFormDados = {
  id?: string
  nome?: string | null
  descricao?: string | null
  prazo?: string | null
  orcamento?: number | null
  membro_responsavel_id?: string | null
}

export function DemandaForm({
  action,
  dados,
  pessoas,
  modelos,
}: {
  action: (prev: EstadoForm, formData: FormData) => Promise<EstadoForm>
  dados?: DemandaFormDados
  pessoas: OpcaoPessoa[]
  /** Só na demanda nova: a chave "Criar a partir de um modelo", ao lado dos campos. */
  modelos?: ModeloParaDemanda[]
}) {
  const [estado, formAction, pendente] = useActionState(action, {})
  const envio = useEnvioFormulario(formAction, estado)

  return (
    <form action={formAction} {...envio} className={cn("grid gap-4", modelos ? "items-start gap-6 lg:grid-cols-[3fr_2fr]" : "max-w-2xl")}>
      <div className="grid gap-4">
        {dados?.id && <input type="hidden" name="demanda_id" value={dados.id} />}

        <div className="grid gap-1.5">
          <Label htmlFor="nome">Nome da demanda *</Label>
          <Input
            id="nome"
            name="nome"
            required
            defaultValue={dados?.nome ?? ""}
            placeholder="Ex.: Atuação no Conselho Nacional de Saúde"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="membro_responsavel_id">Responsável</Label>
            <SelectNativo
              id="membro_responsavel_id"
              name="membro_responsavel_id"
              defaultValue={dados?.membro_responsavel_id ?? ""}

            >
              <option value="">(não definido)</option>
              {pessoas.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome}
                </option>
              ))}
            </SelectNativo>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="prazo">Prazo</Label>
            <Input
              id="prazo"
              name="prazo"
              type="date"
              defaultValue={dados?.prazo ?? ""}
              className="[color-scheme:light] dark:[color-scheme:dark]"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="orcamento">Orçamento (R$)</Label>
            <Input
              id="orcamento"
              name="orcamento"
              type="number"
              min={0}
              step="0.01"
              defaultValue={dados?.orcamento ?? ""}
              className="tabular-nums"
            />
            <span className="text-muted-foreground text-xs">
              Informativo — a demanda não passa por Aquisição.
            </span>
          </div>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="descricao">Descrição</Label>
          <Textarea
            id="descricao"
            name="descricao"
            rows={5}
            defaultValue={dados?.descricao ?? ""}
            className="min-h-24"
            placeholder="Objetivo, contexto e encaminhamentos"
          />
        </div>

      </div>

      {modelos && <PartirDeModelo modelos={modelos} pessoas={pessoas} />}

      <div className={cn("grid gap-4", modelos && "lg:col-span-2")}>
        {estado.erro && <p className="text-destructive text-sm">{estado.erro}</p>}
        <div>
          <Button type="submit" disabled={pendente}>
            {pendente ? <Loader2 className="animate-spin" /> : <Save />}
            {dados?.id ? "Salvar alterações" : "Criar demanda"}
          </Button>
        </div>
      </div>
    </form>
  )
}
