"use client"

import { useActionState } from "react"
import Link from "next/link"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

import { perguntarAction } from "./actions"

const Referencias = ({ numeros }: { numeros: number[] }) =>
  numeros.length > 0 ? <span className="text-muted-foreground text-xs"> [{numeros.join(", ")}]</span> : null

/** Pergunta respondida com os documentos em vigor que a pessoa pode abrir. */
export function PerguntaForm() {
  const [estado, formAction, pendente] = useActionState(perguntarAction, {})
  const envio = useEnvioFormulario(formAction, estado, { manter: true })
  const r = estado.resposta
  return (
    <div className="grid gap-4">
      <form action={formAction} {...envio} className="grid gap-2">
        <Label htmlFor="pergunta">Sua pergunta</Label>
        <Textarea id="pergunta" name="pergunta" rows={2} required minLength={5} maxLength={1000} placeholder="Ex.: Como peço o reembolso de uma despesa?" />
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={pendente}>
            {pendente && <Loader2 className="animate-spin" />}
            Perguntar
          </Button>
          <p className="text-muted-foreground text-xs">A resposta é da IA. Confira na fonte. Não escreva dados pessoais.</p>
        </div>
      </form>
      <div aria-live="polite" className="grid gap-3 text-sm">
        {!pendente && estado.erro && (
          <Alert variant="destructive">
            <AlertDescription>{estado.erro}</AlertDescription>
          </Alert>
        )}
        {!pendente && r && r.paragrafos.length === 0 && <p>Não encontrei a resposta nos documentos que você pode consultar.</p>}
        {!pendente &&
          r?.paragrafos.map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              {p.texto}
              <Referencias numeros={p.fontes} />
            </p>
          ))}
        {!pendente && r && r.conflitos.length > 0 && (
          <Alert variant="warning">
            <AlertDescription className="grid gap-1">
              <span className="font-medium">Os documentos não dizem a mesma coisa:</span>
              {r.conflitos.map((c, i) => (
                <span key={i}>
                  {c.texto}
                  <Referencias numeros={c.fontes} />
                </span>
              ))}
            </AlertDescription>
          </Alert>
        )}
        {!pendente && r && r.fontes.length > 0 && (
          <div>
            <p className="font-medium">Fontes</p>
            <ol className="list-inside list-decimal">
              {r.fontes.map((f, i) => (
                <li key={i}>
                  {f.href ? (
                    <Link href={f.href} target="_blank" prefetch={false} className="text-primary hover:underline">
                      {f.rotulo}
                    </Link>
                  ) : (
                    f.rotulo
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}
      </div>
    </div>
  )
}
