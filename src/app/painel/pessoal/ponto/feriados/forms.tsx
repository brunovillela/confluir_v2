"use client"

import Link from "next/link"
import { useActionState, useState } from "react"
import { Loader2, MapPin, Save, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"
import type { FeriadoLocal } from "@/lib/feriados-locais"

import { definirSedesAction, excluirFeriadoAction, salvarFeriadoAction } from "./actions"

type Sede = { id: string; nome: string; cidade: string | null; estado: string | null }

function Retorno({ estado }: { estado: EstadoForm }) {
  if (estado.erro)
    return (
      <Alert variant="destructive">
        <AlertDescription>{estado.erro}</AlertDescription>
      </Alert>
    )
  if (estado.ok)
    return (
      <Alert className="border-success/40 text-success-fg">
        <AlertDescription>{estado.ok}</AlertDescription>
      </Alert>
    )
  return null
}

const rotuloSede = (s: Sede) => [s.nome, [s.cidade, s.estado].filter(Boolean).join("/")].filter(Boolean).join(" — ")

export function FeriadoForm({ feriado, sedes }: { feriado: FeriadoLocal | null; sedes: Sede[] }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(salvarFeriadoAction, {})
  const [abrangencia, setAbrangencia] = useState(feriado?.abrangencia ?? "municipal")
  const marcadas = new Set(feriado?.sedeIds ?? [])
  return (
    <form action={formAction} className="grid gap-4">
      <Retorno estado={estado} />
      {feriado && <input type="hidden" name="id" value={feriado.id} />}
      <div className="grid gap-4 sm:grid-cols-[10rem_1fr_10rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="f-data">Dia</Label>
          <Input id="f-data" name="data" type="date" required defaultValue={feriado?.data ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="f-nome">Nome</Label>
          <Input id="f-nome" name="nome" required maxLength={120} placeholder="Ex.: Aniversário da cidade, São Jorge" defaultValue={feriado?.nome ?? ""} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="f-abr">Abrangência</Label>
          <SelectNativo id="f-abr" name="abrangencia" value={abrangencia} onChange={(e) => setAbrangencia(e.target.value as "municipal" | "estadual")}>
            <option value="municipal">Municipal</option>
            <option value="estadual">Estadual</option>
          </SelectNativo>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="recorrente" defaultChecked={feriado?.recorrente ?? true} />
        Repete todo ano neste dia e mês
      </label>
      {sedes.length > 1 && (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">Em quais sedes vale</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {sedes.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="sede" value={s.id} defaultChecked={marcadas.has(s.id)} />
                {rotuloSede(s)}
              </label>
            ))}
          </div>
          <span className="text-muted-foreground text-xs">
            {abrangencia === "estadual"
              ? "Estadual: marque as sedes do estado (nenhuma marcada = todas)."
              : "Municipal: marque a sede da cidade (nenhuma marcada = todas)."}
          </span>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Save />}
          {feriado ? "Salvar alterações" : "Cadastrar feriado"}
        </Button>
        {feriado && (
          <Button variant="ghost" asChild>
            <Link href="/painel/pessoal/ponto/feriados">Cancelar</Link>
          </Button>
        )}
      </div>
    </form>
  )
}

export function ExcluirFeriadoForm({ id, nome }: { id: string; nome: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(excluirFeriadoAction, {})
  const envio = useEnvioFormulario(formAction, estado, { antes: (e) => confirmarEnvio(e, `Excluir o feriado "${nome}"? Os registros de ponto já aplicados não mudam.`) })
  if (estado.ok) return <span className="text-success-fg text-xs">{estado.ok}</span>
  return (
    <form action={formAction} {...envio} className="inline-flex items-center gap-2">
      <input type="hidden" name="id" value={id} />
      <Button type="submit" size="sm" variant="ghost" disabled={pendente} aria-label={`Excluir ${nome}`}>
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
      </Button>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}

export function SedesFuncionariosForm({
  funcionarios,
  sedes,
}: {
  funcionarios: { id: string; nome: string; departamento: string | null; sedeId: string | null; pelaLotacao: boolean }[]
  sedes: Sede[]
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(definirSedesAction, {})
  const nomeSede = new Map(sedes.map((s) => [s.id, s.nome]))
  const [marcados, setMarcados] = useState<Set<string>>(new Set())
  const alternar = (id: string) =>
    setMarcados((m) => {
      const n = new Set(m)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })
  const semSede = funcionarios.filter((f) => !f.sedeId).map((f) => f.id)
  return (
    <form action={formAction} className="grid gap-3">
      <Retorno estado={estado} />
      <div className="flex flex-wrap gap-2 text-xs">
        <Button type="button" size="sm" variant="outline" onClick={() => setMarcados(new Set(funcionarios.map((f) => f.id)))}>
          Marcar todos
        </Button>
        {semSede.length > 0 && (
          <Button type="button" size="sm" variant="outline" onClick={() => setMarcados(new Set(semSede))}>
            Marcar os sem sede ({semSede.length})
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" onClick={() => setMarcados(new Set())}>
          Desmarcar
        </Button>
      </div>
      <div className="max-h-[28rem] overflow-y-auto rounded-lg border">
        {funcionarios.map((f) => (
          <label key={f.id} className="hover:bg-muted/40 flex items-center gap-3 border-b px-3 py-2 text-sm last:border-0">
            <input type="checkbox" name="funcionario" value={f.id} checked={marcados.has(f.id)} onChange={() => alternar(f.id)} />
            <span className="flex-1">
              <span className="font-medium">{f.nome}</span>
              {f.departamento && <span className="text-muted-foreground text-xs"> · {f.departamento}</span>}
            </span>
            <span className={f.sedeId ? "text-sm" : "text-warning-fg text-xs"}>
              {f.sedeId ? (nomeSede.get(f.sedeId) ?? "—") : "sem sede"}
              {f.pelaLotacao && <span className="text-muted-foreground text-xs"> (pela lotação)</span>}
            </span>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <SelectNativo name="sede_id" required defaultValue="" className="h-9 max-w-72 text-sm" aria-label="Sede">
          <option value="">Trabalham em…</option>
          {sedes.map((s) => (
            <option key={s.id} value={s.id}>
              {rotuloSede(s)}
            </option>
          ))}
          <option value="-">(voltar à da lotação)</option>
        </SelectNativo>
        <Button type="submit" disabled={pendente || marcados.size === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <MapPin />}
          Definir para {marcados.size} marcado(s)
        </Button>
      </div>
    </form>
  )
}
