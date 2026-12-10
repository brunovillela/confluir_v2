"use client"

import { useActionState, useState } from "react"
import { Eraser, Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { cancelarLancamentoAction } from "./actions"

type Estado = { erro?: string; ok?: string; avisos?: string[] }

/**
 * Compra direta lançada por engano (10/12/2026): cancela a compra, as ordens
 * e o débito do caixa. A análise (o que trava, o que acontece) vem do servidor.
 */
export function CancelarLancamentoBotao({
  processoId,
  bloqueio,
  ordens,
  avisos,
}: {
  processoId: string
  bloqueio: string | null
  ordens: string
  avisos: string[]
}) {
  const [aberto, setAberto] = useState(false)
  const [estado, acao, pendente] = useActionState(async (prev: Estado, fd: FormData) => {
    const r = await cancelarLancamentoAction(prev, fd)
    if (r.ok && !r.avisos?.length) setAberto(false)
    return r
  }, {})
  const envio = useEnvioFormulario(acao, estado)
  const feito = !!estado.ok
  return (
    <Dialog open={aberto} onOpenChange={setAberto}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <Eraser />
          Cancelar lançamento
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Cancelar o lançamento desta compra?</DialogTitle>
          <DialogDescription>
            Para compra lançada por engano — em duplicidade, no valor errado ou relançada depois. A compra e as
            ordens dela são canceladas; paga em dinheiro pelo caixa, o débito sai do caixa e o saldo volta. Se
            o vendedor cancelou a compra, use &quot;Compra cancelada pelo vendedor&quot;.
          </DialogDescription>
        </DialogHeader>
        {bloqueio ? (
          <Alert variant="destructive">
            <AlertDescription>{bloqueio}</AlertDescription>
          </Alert>
        ) : (
          <form action={acao} {...envio} className="grid gap-3">
            <input type="hidden" name="processo_id" value={processoId} />
            <p className="text-muted-foreground text-sm">Ordens que serão canceladas: {ordens}</p>
            {avisos.map((a) => (
              <Alert key={a} variant="warning">
                <AlertDescription>{a}</AlertDescription>
              </Alert>
            ))}
            <div className="grid gap-1.5">
              <Label htmlFor="cl-motivo">O que foi lançado errado? *</Label>
              <Textarea
                id="cl-motivo"
                name="motivo"
                rows={3}
                required
                minLength={10}
                maxLength={900}
                disabled={feito}
                placeholder="Ex.: lançada em duplicidade — a compra certa é a 2026.1210.0839.2730."
              />
            </div>
            {estado.erro && (
              <Alert variant="destructive">
                <AlertDescription>{estado.erro}</AlertDescription>
              </Alert>
            )}
            {feito && (
              <Alert variant="warning">
                <AlertDescription>
                  {estado.ok} {estado.avisos?.join(" ")}
                </AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={() => setAberto(false)}>
                Fechar
              </Button>
              {!feito && (
                <Button type="submit" variant="destructive" disabled={pendente}>
                  {pendente ? <Loader2 className="animate-spin" /> : <Eraser />}
                  Cancelar lançamento
                </Button>
              )}
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
