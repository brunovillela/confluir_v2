"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, Plus, Save, Trash2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type EstadoForm } from "@/lib/contas"
import type { MotivoJustificativa } from "@/lib/ponto-ocorrencias"

import { decidirJustificativaAction, salvarMotivosAction } from "./actions"

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return null
}

/** Aprovar ou recusar uma justificativa (a recusa pede a observação). */
export function DecidirJustificativaForm({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(decidirJustificativaAction, {})
  if (estado.ok) return <Retorno estado={estado} />
  return (
    <form action={formAction} className="grid gap-2">
      <Retorno estado={estado} />
      <input type="hidden" name="id" value={id} />
      <Input name="obs" placeholder="Observação (obrigatória para recusar)" className="h-8 text-sm" maxLength={500} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decisao" value="aprovar" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Aprovar
        </Button>
        <Button type="submit" name="decisao" value="recusar" size="sm" variant="outline" disabled={pendente}>
          <X />
          Recusar
        </Button>
      </div>
    </form>
  )
}

type Linha = { chave: string; rotulo: string; anexo: boolean; saude: boolean; texto: boolean; ativo: boolean }

/** O catálogo de motivos da entidade. */
export function MotivosForm({ motivos }: { motivos: MotivoJustificativa[] }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(salvarMotivosAction, {})
  const [linhas, setLinhas] = useState<Linha[]>(() =>
    motivos.map((m) => ({ chave: m.chave, rotulo: m.rotulo, anexo: m.anexo, saude: m.saude === true, texto: m.texto === true, ativo: m.ativo }))
  )
  const muda = (i: number, p: Partial<Linha>) => setLinhas((ls) => ls.map((l, j) => (j === i ? { ...l, ...p } : l)))
  return (
    <form action={formAction} className="grid gap-3">
      <Retorno estado={estado} />
      <input type="hidden" name="motivos" value={JSON.stringify(linhas)} />
      <div className="grid gap-2">
        {linhas.map((l, i) => (
          <div key={i} className="flex flex-wrap items-center gap-3 text-sm">
            <Input aria-label="Motivo" value={l.rotulo} onChange={(e) => muda(i, { rotulo: e.target.value })} className="min-w-56 flex-1" />
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.anexo} onChange={(e) => muda(i, { anexo: e.target.checked })} />
              pede comprovante
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.saude} onChange={(e) => muda(i, { saude: e.target.checked })} />
              saúde
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.texto} onChange={(e) => muda(i, { texto: e.target.checked })} />
              pede explicação
            </label>
            <label className="flex items-center gap-1">
              <input type="checkbox" checked={l.ativo} onChange={(e) => muda(i, { ativo: e.target.checked })} />
              ativo
            </label>
            {l.chave !== "outro" && (
              <Button type="button" variant="ghost" size="icon" aria-label="Remover motivo" onClick={() => setLinhas((ls) => ls.filter((_, j) => j !== i))}>
                <Trash2 />
              </Button>
            )}
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">
        &quot;Saúde&quot;: o comprovante só a gestão do Pessoal abre; o coordenador vê apenas o motivo. Desativar esconde o motivo dos
        novos envios sem apagar as justificativas antigas.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setLinhas((ls) => [...ls, { chave: "", rotulo: "", anexo: false, saude: false, texto: false, ativo: true }])}>
          <Plus />
          Motivo
        </Button>
        <Button type="submit" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          Salvar motivos
        </Button>
      </div>
    </form>
  )
}
