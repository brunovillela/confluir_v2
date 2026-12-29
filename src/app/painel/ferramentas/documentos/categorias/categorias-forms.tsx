"use client"

import { useActionState, useEffect, useState } from "react"
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { SelectNativo } from "@/components/ui/select-nativo"
import type { CategoriaDocumento } from "@/lib/db/documentos"
import { guardaEmTexto, type Guarda } from "@/lib/documentos-guarda"

import {
  atualizarCategoriaAction,
  criarCategoriaAction,
  excluirCategoriaAction,
} from "../actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { EstadoVazio } from "@/components/estado-vazio"

/** Por quanto tempo o arquivo fora de uso fica guardado. */
function CamposGuarda({ id, guarda }: { id: string; guarda: Guarda }) {
  const [tipo, setTipo] = useState<string>(guarda?.tipo ?? "")
  const meses = guarda?.tipo === "prazo" ? guarda.meses : null
  const emAnos = meses === null || meses % 12 === 0
  return (
    <>
      <div className="grid gap-1.5">
        <Label htmlFor={`guarda-${id}`}>Guarda dos arquivos fora de uso</Label>
        <SelectNativo id={`guarda-${id}`} name="guarda" value={tipo} onChange={(e) => setTipo(e.target.value)} className="w-52">
          <option value="">Prazo não definido</option>
          <option value="prazo">Por um prazo</option>
          <option value="permanente">Permanente</option>
        </SelectNativo>
      </div>
      {tipo === "prazo" && (
        <div className="grid gap-1.5">
          <Label htmlFor={`guarda-numero-${id}`}>Prazo</Label>
          <div className="flex gap-2">
            <Input
              id={`guarda-numero-${id}`}
              name="guarda_numero"
              type="number"
              min={1}
              required
              defaultValue={meses === null ? "" : emAnos ? meses / 12 : meses}
              className="w-20"
            />
            <SelectNativo name="guarda_unidade" aria-label="Unidade do prazo" defaultValue={emAnos ? "anos" : "meses"} className="w-24">
              <option value="anos">anos</option>
              <option value="meses">meses</option>
            </SelectNativo>
          </div>
        </div>
      )}
    </>
  )
}

export function NovaCategoria() {
  const [estado, formAction, pendente] = useActionState(criarCategoriaAction, {})
  const envio1 = useEnvioFormulario(formAction, estado)
  return (
    // key troca a cada sucesso → limpa o campo (React 19 não reseta em action).
    <form key={estado.ok ?? "novo"} action={formAction} {...envio1} className="flex flex-wrap items-end gap-2">
      <div className="grid gap-1.5">
        <Label htmlFor="nome">Nova categoria</Label>
        <Input id="nome" name="nome" required placeholder="Ex.: Alvarás" className="w-64" />
      </div>
      <CamposGuarda id="nova" guarda={null} />
      <Button type="submit" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Plus />}
        Adicionar
      </Button>
      {estado.erro && (
        <Alert variant="destructive" className="w-full">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
    </form>
  )
}

export function ListaCategorias({
  categorias,
}: {
  categorias: CategoriaDocumento[]
}) {
  if (categorias.length === 0) {
    return (
      <EstadoVazio>
        Nenhuma categoria cadastrada ainda.
      </EstadoVazio>
    )
  }
  return (
    <ul className="grid gap-2">
      {categorias.map((c) => (
        <LinhaCategoria key={c.id} categoria={c} />
      ))}
    </ul>
  )
}

function LinhaCategoria({ categoria }: { categoria: CategoriaDocumento }) {
  const [editando, setEditando] = useState(false)
  return (
    <li className="border-border rounded-lg border p-3">
      {editando ? (
        <EditarCategoria
          categoria={categoria}
          aoFechar={() => setEditando(false)}
        />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium">{categoria.nome ?? "(sem nome)"}</span>
            <span className="text-muted-foreground text-xs">
              {categoria.usos} documento{categoria.usos === 1 ? "" : "s"} · {guardaEmTexto(categoria.guarda)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => setEditando(true)}>
              <Pencil />
              Editar
            </Button>
            <ExcluirCategoria categoria={categoria} />
          </div>
        </div>
      )}
    </li>
  )
}

function EditarCategoria({
  categoria,
  aoFechar,
}: {
  categoria: CategoriaDocumento
  aoFechar: () => void
}) {
  const [estado, formAction, pendente] = useActionState(
    atualizarCategoriaAction,
    {}
  )
  const envio2 = useEnvioFormulario(formAction, estado)
  useEffect(() => {
    if (estado.ok) aoFechar()
  }, [estado.ok, aoFechar])
  return (
    <form action={formAction} {...envio2} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="categoria_id" value={categoria.id} />
      <div className="grid gap-1.5">
        <Label htmlFor={`nome-${categoria.id}`}>Nome</Label>
        <Input
          id={`nome-${categoria.id}`}
          name="nome"
          required
          defaultValue={categoria.nome ?? ""}
          className="w-64"
        />
      </div>
      <CamposGuarda id={categoria.id} guarda={categoria.guarda} />
      <Button type="submit" size="sm" disabled={pendente}>
        {pendente && <Loader2 className="animate-spin" />}
        Salvar
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={aoFechar}>
        <X />
        Cancelar
      </Button>
      {estado.erro && (
        <Alert variant="destructive" className="w-full">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
    </form>
  )
}

function ExcluirCategoria({ categoria }: { categoria: CategoriaDocumento }) {
  const [estado, formAction, pendente] = useActionState(
    excluirCategoriaAction,
    {}
  )
  const envio3 = useEnvioFormulario(formAction, estado, {
    antes: (e) => {
        confirmarEnvio(e, `Excluir a categoria "${categoria.nome ?? ""}"?`)
      },
  })
  return (
    <form
      action={formAction} {...envio3}
      className="inline-flex flex-col items-end"
    >
      <input type="hidden" name="categoria_id" value={categoria.id} />
      <Button
        type="submit"
        variant="ghost"
        size="sm"
        className="text-destructive"
        disabled={pendente}
      >
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
        Excluir
      </Button>
      {estado.erro && (
        <span className="text-destructive mt-1 max-w-72 text-right text-xs">
          {estado.erro}
        </span>
      )}
    </form>
  )
}
