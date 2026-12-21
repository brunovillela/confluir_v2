"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CamposDadosBancarios } from "@/components/dados-bancarios-campos"

import { cadastrarConvidadoAction } from "../actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"

/**
 * Convidado externo (21/12/2026): entra no cadastro de fornecedores, como
 * pessoa física. CPF que já tem cadastro é reaproveitado.
 */
export function ConvidadoForm({ aoCancelarHref }: { aoCancelarHref: string }) {
  const [estado, formAction, pendente] = useActionState(cadastrarConvidadoAction, {})
  const envio = useEnvioFormulario(formAction, estado)

  return (
    <form action={formAction} {...envio} className="grid gap-5">
      {estado.erro && (
        <Alert variant="destructive">
          <AlertDescription>{estado.erro}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="nome">Nome</Label>
          <Input id="nome" name="nome" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="cpf">CPF</Label>
          <Input id="cpf" name="cpf" inputMode="numeric" />
          <p className="text-muted-foreground text-xs">
            Se o CPF já está no cadastro de fornecedores, o custeio usa o cadastro que existe.
          </p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email">E-mail</Label>
          <Input id="email" name="email" type="email" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="telefone">Telefone</Label>
          <Input id="telefone" name="telefone" />
        </div>
      </div>

      <fieldset className="border-border grid gap-4 rounded-md border p-4">
        <legend className="text-muted-foreground px-1 text-xs">
          Conta ou Pix para o pagamento (opcional)
        </legend>
        <CamposDadosBancarios prefixo="convidado" valores={null} />
      </fieldset>

      <div className="flex gap-2">
        <Button type="submit" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Cadastrar convidado
        </Button>
        <Button type="button" variant="ghost" asChild>
          <a href={aoCancelarHref}>Cancelar</a>
        </Button>
      </div>
    </form>
  )
}
