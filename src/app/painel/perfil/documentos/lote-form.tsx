"use client"

import { useActionState, useState } from "react"
import { Check, Loader2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { aprovarEmLoteAction, type EstadoLote } from "./actions"

export type ItemDoLote = { versaoId: string; hash: string; titulo: string; codigo: string | null; codigoAntes: string | null; retiradas: string[] }

/** Aprovação em lote das revisões que não mudam o texto. */
export function LoteForm({ itens, maximo }: { itens: ItemDoLote[]; maximo: number }) {
  const [estado, formAction, pendente] = useActionState<EstadoLote, FormData>(aprovarEmLoteAction, {})
  const [marcados, setMarcados] = useState<string[]>([])
  const validos = itens.filter((i) => marcados.includes(i.versaoId))
  const envio = useEnvioFormulario(formAction, estado, {
    manter: true,
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: validos.length === 1 ? "Aprovar 1 documento?" : `Aprovar ${validos.length} documentos?`,
        descricao: "A sua decisão fica registrada em cada um.",
        confirmar: "Aprovar",
      }),
  })
  const disponiveis = itens.slice(0, maximo)
  const todos = disponiveis.every((i) => marcados.includes(i.versaoId))
  return (
    <form action={formAction} {...envio} className="grid gap-3">
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          checked={todos}
          onChange={() => setMarcados(todos ? [] : disponiveis.map((i) => i.versaoId))}
          className="accent-primary size-4"
        />
        {itens.length > maximo ? `Marcar os primeiros ${maximo}` : "Marcar todos"}
      </label>
      <ul className="divide-y border-y text-sm">
        {itens.map((i) => (
          <li key={i.versaoId} className="flex flex-wrap items-start justify-between gap-2 py-2">
            <label className="flex min-w-0 items-start gap-2">
              <input
                type="checkbox"
                name="revisao"
                value={`${i.versaoId}:${i.hash}`}
                checked={marcados.includes(i.versaoId)}
                onChange={() => setMarcados((m) => (m.includes(i.versaoId) ? m.filter((x) => x !== i.versaoId) : [...m, i.versaoId]))}
                className="accent-primary mt-0.5 size-4"
              />
              <span>
                <span className="font-medium">{i.titulo}</span>
                <span className="text-muted-foreground block text-xs">
                  {i.codigoAntes === i.codigo ? i.codigo : `Código: ${i.codigoAntes ?? "sem código"} → ${i.codigo ?? "sem código"}`}
                  {i.retiradas.length > 0 && ` · Sai do documento: ${i.retiradas.join(", ")}`}
                </span>
              </span>
            </label>
            <a href={`/painel/perfil/documentos/${i.versaoId}`} className="text-primary hover:underline">
              Ler
            </a>
          </li>
        ))}
      </ul>
      <div>
        <Button type="submit" size="sm" disabled={pendente || validos.length === 0 || validos.length > maximo}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Aprovar marcados{validos.length > 0 && ` (${validos.length})`}
        </Button>
      </div>
      {estado.erro && (
        <p role="alert" className="text-destructive text-sm">
          {estado.erro}
        </p>
      )}
    </form>
  )
}
