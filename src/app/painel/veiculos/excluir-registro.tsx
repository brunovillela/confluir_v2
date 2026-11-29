"use client"

import { useActionState } from "react"
import { Loader2, Trash2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { type EstadoForm } from "@/lib/contas"

/**
 * Botão Excluir de um registro lançado errado (manutenção, checklist), com
 * confirmação. Só a gestão da frota o vê; a action confere a permissão.
 */
export function ExcluirRegistro({
  id,
  acao,
  pergunta,
}: {
  id: string
  acao: (prev: EstadoForm, fd: FormData) => Promise<EstadoForm>
  pergunta: string
}) {
  const [estado, formAction, pendente] = useActionState(acao, {})
  return (
    <form
      action={formAction}
      onSubmit={(e) => confirmarEnvio(e, pergunta)}
      className="grid justify-items-start gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="outline" size="sm" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Trash2 />}
        Excluir
      </Button>
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
    </form>
  )
}
