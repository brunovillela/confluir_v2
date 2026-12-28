"use client"

import { useActionState } from "react"
import { Loader2, Trash2 } from "lucide-react"

import { Button } from "@/components/ui/button"
import { type EstadoForm } from "@/lib/contas"

import { excluirDemandaAction } from "../actions"
import { confirmarEnvio } from "@/components/ui/confirmacao"

/**
 * Exclusão da demanda — só aparece para quem pode apagar (o criador; nas
 * demandas antigas, sem criador registrado, o responsável).
 *
 * A confirmação NOMEIA o que vai junto: checklists e comentários somem, mas as
 * tarefas apenas se desligam da demanda. Elas pertencem à área Tarefas, podem
 * ser de outra pessoa, e apagá-las junto destruiria trabalho alheio.
 */
export function ExcluirDemanda({
  demandaId,
  nome,
  tarefas,
  checklists,
  comentarios,
}: {
  demandaId: string
  nome: string | null
  tarefas: number
  checklists: number
  comentarios: number
}) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(
    excluirDemandaAction,
    {}
  )

  const somem = [
    checklists > 0
      ? `${checklists} ${checklists === 1 ? "checklist" : "checklists"}`
      : null,
    comentarios > 0
      ? `${comentarios} ${comentarios === 1 ? "comentário" : "comentários"}`
      : null,
  ].filter(Boolean)

  const aviso = [
    `Excluir a demanda "${nome ?? ""}"?`,
    somem.length > 0 ? `Serão apagados: ${somem.join(" e ")}.` : null,
    tarefas > 0
      ? `${tarefas} ${tarefas === 1 ? "tarefa continua existindo" : "tarefas continuam existindo"}, mas ${tarefas === 1 ? "fica" : "ficam"} sem demanda.`
      : null,
    "Esta ação não pode ser desfeita.",
  ]
    .filter(Boolean)
    .join("\n\n")

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        confirmarEnvio(e, aviso)}}
      className="grid gap-2"
    >
      <input type="hidden" name="demanda_id" value={demandaId} />
      {estado.erro && (
        <p className="text-destructive text-xs">{estado.erro}</p>
      )}
      <div>
        <Button
          type="submit"
          variant="ghost"
          size="sm"
          className="text-destructive"
          disabled={pendente}
        >
          {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
          Excluir demanda
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        {tarefas > 0
          ? `${tarefas === 1 ? "A tarefa" : `As ${tarefas} tarefas`} não ${tarefas === 1 ? "será apagada" : "serão apagadas"} — apenas ${tarefas === 1 ? "deixa" : "deixam"} de pertencer a esta demanda.`
          : "Checklists e comentários desta demanda serão apagados junto."}
      </p>
    </form>
  )
}
