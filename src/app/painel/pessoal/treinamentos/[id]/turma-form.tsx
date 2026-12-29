"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { CAMPOS_CONTEUDO, type ConteudoTreinamento } from "@/lib/treinamentos"

import { criarEspecificacaoAction, salvarConteudo, salvarTurma } from "../actions"

function Aviso({ estado }: { estado: { erro?: string; ok?: string } }) {
  if (!estado.erro && !estado.ok) return null
  return (
    <Alert variant={estado.erro ? "destructive" : "success"}>
      <AlertDescription>{estado.erro ?? estado.ok}</AlertDescription>
    </Alert>
  )
}

export type TurmaFormDados = {
  id: string
  inicio: string
  termino: string | null
  horario: string | null
  local: string | null
  instrutor: string | null
}

/** Criar turma ou mudar a que ainda está prevista. */
export function TurmaForm({ treinamentoId, turma, cancelarHref }: { treinamentoId: string; turma?: TurmaFormDados; cancelarHref?: string }) {
  const [estado, formAction, pendente] = useActionState(salvarTurma, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <Aviso estado={estado} />
      <input type="hidden" name="treinamento_id" value={treinamentoId} />
      {turma && <input type="hidden" name="turma_id" value={turma.id} />}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="turma_inicio">Início *</Label>
          <Input id="turma_inicio" name="data_inicio" type="date" required defaultValue={turma?.inicio ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="turma_termino">Término</Label>
          <Input id="turma_termino" name="data_termino" type="date" defaultValue={turma?.termino ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="turma_horario">Horário</Label>
          <Input id="turma_horario" name="horario" maxLength={200} placeholder="Ex.: 8h às 12h" defaultValue={turma?.horario ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="turma_local">Local</Label>
          <Input id="turma_local" name="local" maxLength={200} defaultValue={turma?.local ?? ""} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="turma_instrutor">Quem conduz</Label>
          <Input id="turma_instrutor" name="instrutor" maxLength={200} defaultValue={turma?.instrutor ?? ""} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        {cancelarHref && (
          <Button variant="ghost" asChild>
            <Link href={cancelarHref}>Cancelar</Link>
          </Button>
        )}
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          {turma ? "Salvar turma" : "Criar turma"}
        </Button>
      </div>
    </form>
  )
}

/** O que o treinamento ensina: alimenta a especificação. */
export function ConteudoForm({ treinamentoId, conteudo }: { treinamentoId: string; conteudo: ConteudoTreinamento }) {
  const [estado, formAction, pendente] = useActionState(salvarConteudo, {})
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      <input type="hidden" name="id" value={treinamentoId} />
      {CAMPOS_CONTEUDO.map((c) => (
        <div key={c.nome} className="grid gap-1.5">
          <Label htmlFor={c.nome}>{c.rotulo}</Label>
          <Textarea id={c.nome} name={c.nome} maxLength={20000} defaultValue={conteudo[c.nome] ?? ""} aria-describedby={`${c.nome}-dica`} />
          <p id={`${c.nome}-dica`} className="text-muted-foreground text-xs">
            {c.dica}
          </p>
        </div>
      ))}
      <Aviso estado={estado} />
      <div className="flex justify-end">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Salvar conteúdo
        </Button>
      </div>
    </form>
  )
}

export function EspecificacaoForm({ treinamentoId, departamentos }: { treinamentoId: string; departamentos: { id: string; nome: string }[] }) {
  const [estado, formAction, pendente] = useActionState(criarEspecificacaoAction, {})
  const envio = useEnvioFormulario(formAction, estado)
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <input type="hidden" name="treinamento_id" value={treinamentoId} />
      <fieldset className="grid gap-2">
        <legend className="mb-1 text-sm font-medium">Departamentos da especificação *</legend>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {departamentos.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <input type="checkbox" name="departamento_id" value={d.id} className="size-4" />
              {d.nome}
            </label>
          ))}
        </div>
      </fieldset>
      <Aviso estado={estado} />
      <Button type="submit" disabled={pendente} className="justify-self-start">
        {pendente && <Loader2 className="animate-spin" />}
        Criar especificação
      </Button>
    </form>
  )
}
