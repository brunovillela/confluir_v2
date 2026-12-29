"use client"

import { useActionState, useState } from "react"
import Link from "next/link"
import { Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { descartarAction } from "./actions"

export type LinhaDescarte = { versaoId: string; documentoId: string; titulo: string; detalhe: string }

const MAXIMO = 100

/** Escolha dos arquivos com o prazo vencido e autorização do descarte. */
export function DescarteForm({ linhas }: { linhas: LinhaDescarte[] }) {
  const [estado, formAction, pendente] = useActionState(descartarAction, {})
  const [marcados, setMarcados] = useState<string[]>([])
  const [ciente, setCiente] = useState(false)
  // A confirmação vale para a lista que a pessoa viu.
  const marcar = (novos: string[]) => {
    setMarcados(novos)
    setCiente(false)
  }
  const validos = linhas.filter((l) => marcados.includes(l.versaoId))
  const quantos = validos.length === 1 ? "1 arquivo" : `${validos.length} arquivos`
  const envio = useEnvioFormulario(formAction, estado, {
    manter: true,
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: `Apagar ${quantos} em definitivo?`,
        descricao: "Não é possível recuperar depois. O registro de cada versão e o termo de descarte ficam guardados com o seu nome.",
        confirmar: "Apagar em definitivo",
        destrutivo: true,
      }),
  })
  const disponiveis = linhas.slice(0, MAXIMO)
  const todos = disponiveis.every((l) => marcados.includes(l.versaoId))
  return (
    <form action={formAction} {...envio} className="grid gap-4">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={todos}
          onChange={() => marcar(todos ? [] : disponiveis.map((l) => l.versaoId))}
          className="accent-primary size-4"
        />
        {linhas.length > MAXIMO ? `Marcar os primeiros ${MAXIMO}` : "Marcar todos"}
      </label>
      <ul className="divide-y border-y text-sm">
        {linhas.map((l) => (
          <li key={l.versaoId} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <label className="flex min-w-0 items-start gap-2">
              <input
                type="checkbox"
                name="versao"
                value={l.versaoId}
                checked={marcados.includes(l.versaoId)}
                onChange={() => marcar(marcados.includes(l.versaoId) ? marcados.filter((x) => x !== l.versaoId) : [...marcados, l.versaoId])}
                className="accent-primary mt-0.5 size-4"
              />
              <span>
                <span className="font-medium">{l.titulo}</span>
                <span className="text-muted-foreground block text-xs">{l.detalhe}</span>
              </span>
            </label>
            <span className="flex gap-3">
              <a href={`/painel/perfil/documentos/arquivo/${l.versaoId}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Abrir PDF
              </a>
              <Link href={`/painel/ferramentas/documentos/${l.documentoId}`} className="text-primary hover:underline">
                Ver documento
              </Link>
            </span>
          </li>
        ))}
      </ul>
      {validos.length > 0 && (
        <div className="grid gap-3 rounded-md border p-3">
          <div className="grid gap-1.5">
            <Label htmlFor="motivo-descarte">Motivo do descarte *</Label>
            <Textarea id="motivo-descarte" name="motivo" rows={2} required defaultValue="Prazo de guarda vencido." />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="ciente" checked={ciente} onChange={(e) => setCiente(e.target.checked)} className="accent-primary mt-0.5 size-4" />
            Conferi a lista e autorizo apagar {quantos} em definitivo.
          </label>
          <div>
            <Button type="submit" variant="destructive" size="sm" disabled={pendente || !ciente || validos.length > MAXIMO}>
              {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
              Descartar {quantos}
            </Button>
          </div>
        </div>
      )}
    </form>
  )
}
