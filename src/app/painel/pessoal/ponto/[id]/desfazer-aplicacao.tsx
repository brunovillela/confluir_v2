"use client"

import { useActionState } from "react"
import { Loader2, Undo2 } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { type EstadoForm } from "@/lib/contas"

import { desfazerAplicacaoAction } from "./desfazer-actions"

/**
 * Desfazer a última aplicação (AFD ou relatório em PDF, 04/12/2026): os
 * registros voltam ao que eram e os criados por ela são apagados.
 */
export function DesfazerAplicacao({ remessaId, lote, rotulo, oque }: { remessaId: string; lote: string; rotulo: string; oque: string }) {
  // O sucesso vai num aviso solto: sem nada mais a desfazer, este bloco some da página.
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(async (anterior, dados) => {
    const r = await desfazerAplicacaoAction(anterior, dados)
    if (r.ok) toast.success(r.ok, { duration: 15_000 })
    return r
  }, {})
  const envio = useEnvioFormulario(formAction, estado, {
    antes: (e) =>
      confirmarEnvio(e, {
        titulo: `Desfazer a aplicação ${oque}?`,
        descricao: `${rotulo}. As marcações e as horas voltam ao que eram antes, os registros criados por ela são apagados e o saldo dos meses seguintes é refeito. Quem foi mexido depois, ou já liberado ao funcionário, fica como está.`,
        confirmar: "Desfazer",
      }),
  })
  return (
    <form action={formAction} {...envio} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="remessa_id" value={remessaId} />
      <input type="hidden" name="lote" value={lote} />
      <Button type="submit" size="sm" variant="outline" disabled={pendente}>
        {pendente ? <Loader2 className="animate-spin" /> : <Undo2 />}
        Desfazer a última aplicação
      </Button>
      <span className="text-muted-foreground text-xs">{rotulo}</span>
      {estado.erro && <span className="text-destructive text-xs">{estado.erro}</span>}
    </form>
  )
}
