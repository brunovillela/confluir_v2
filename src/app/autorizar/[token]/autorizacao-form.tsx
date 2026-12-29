"use client"

import { useActionState } from "react"
import { Loader2 } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

import { autorizacaoAction } from "./actions"

export function AutorizacaoForm({ token, entidade }: { token: string; entidade: string }) {
  const [estado, acao, pendente] = useActionState(autorizacaoAction, {})
  if (estado.resposta) {
    return (
      <Alert variant={estado.resposta === "autorizou" ? "success" : "info"}>
        <AlertDescription>
          {estado.resposta === "autorizou"
            ? `Autorização registrada. ${entidade} vai encaminhar seu caso ao escritório.`
            : `Sua resposta foi registrada. Nada será enviado ao escritório. Se mudar de ideia, fale com ${entidade}.`}
        </AlertDescription>
      </Alert>
    )
  }
  const erro = estado.erro && (
    <Alert variant="destructive">
      <AlertDescription>{estado.erro}</AlertDescription>
    </Alert>
  )
  if (!estado.leitura) {
    return (
      <form action={acao} className="grid gap-3">
        <input type="hidden" name="token" value={token} />
        <Label htmlFor="cpf">Confirme seu CPF para ler o que será enviado</Label>
        <Input id="cpf" name="cpf" inputMode="numeric" autoComplete="off" required maxLength={14} className="w-56 max-w-full" />
        {erro}
        <div>
          <Button type="submit" disabled={pendente}>
            {pendente && <Loader2 className="animate-spin" />}
            Continuar
          </Button>
        </div>
      </form>
    )
  }
  return (
    <form action={acao} className="grid gap-4">
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="cpf" value={estado.leitura.cpf} />
      <input type="hidden" name="hash" value={estado.leitura.hash} />
      <p className="rounded-lg border p-4 text-sm break-words whitespace-pre-line">{estado.leitura.texto}</p>
      {erro}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decisao" value="autorizo" disabled={pendente}>
          {pendente && <Loader2 className="animate-spin" />}
          Autorizo
        </Button>
        <Button type="submit" name="decisao" value="nao_autorizo" variant="outline" disabled={pendente}>
          Não autorizo
        </Button>
      </div>
    </form>
  )
}
