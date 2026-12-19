"use client"

import { useActionState, useState } from "react"
import { Check, Loader2, X } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { type EstadoForm } from "@/lib/contas"

import { decidirCompensacaoAction, desfazerCompensacaoAction } from "./actions"

/** Autorizar ou recusar um pedido de compensação (a recusa pede o motivo). */
export function DecidirCompensacaoForm({ id }: { id: string }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(decidirCompensacaoAction, {})
  const [recusando, setRecusando] = useState(false)
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  return (
    <form action={formAction} className="grid gap-2">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="id" value={id} />
      {recusando && <Input name="obs" placeholder="Por que não pode ser autorizada (a pessoa vai ler)" required minLength={5} aria-label="Motivo da recusa" />}
      <div className="flex flex-wrap gap-2">
        {!recusando ? (
          <>
            <Button type="submit" name="decisao" value="autorizar" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <Check />}
              Autorizar
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={() => setRecusando(true)} disabled={pendente}>
              <X />
              Recusar
            </Button>
          </>
        ) : (
          <>
            <Button type="submit" name="decisao" value="recusar" variant="destructive" size="sm" disabled={pendente}>
              {pendente ? <Loader2 className="animate-spin" /> : <X />}
              Confirmar a recusa
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setRecusando(false)} disabled={pendente}>
              Voltar
            </Button>
          </>
        )}
      </div>
    </form>
  )
}

/**
 * Desfazer uma compensação autorizada (só a gestão do Pessoal), com o motivo.
 * Depois do dia, o aviso lembra que o dia volta a contar no ponto.
 */
export function DesfazerCompensacaoForm({ id, jaComecou }: { id: string; jaComecou: boolean }) {
  const [estado, formAction, pendente] = useActionState<EstadoForm, FormData>(desfazerCompensacaoAction, {})
  const [aberto, setAberto] = useState(false)
  if (estado.ok) return <p className="text-success-fg text-sm">{estado.ok}</p>
  if (!aberto)
    return (
      <Button type="button" variant="outline" size="sm" className="w-fit" onClick={() => setAberto(true)}>
        <X />
        Desfazer a compensação
      </Button>
    )
  return (
    <form action={formAction} className="grid gap-2 rounded-md border p-3">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <input type="hidden" name="id" value={id} />
      <p className="text-muted-foreground text-xs">
        {jaComecou
          ? "O dia já passou: desfeita, a compensação deixa de valer e o dia volta a ser cobrado no ponto (a pessoa terá de justificar a ausência)."
          : "Desfeita, a compensação deixa de valer e a ausência do dia sai."}{" "}
        A pessoa é avisada com o motivo.
      </p>
      <Input name="motivo" placeholder="Por que a compensação foi desfeita (a pessoa vai ler)" required minLength={5} aria-label="Motivo para desfazer" />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="destructive" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <X />}
          Confirmar: desfazer
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setAberto(false)} disabled={pendente}>
          Voltar
        </Button>
      </div>
    </form>
  )
}
