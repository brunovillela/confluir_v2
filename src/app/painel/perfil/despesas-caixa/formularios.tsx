"use client"

import { useActionState, useState } from "react"
import { ArrowRightLeft, Check, Loader2, X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { Input } from "@/components/ui/input"

import { avaliarDespesaCaixaAction, transferirDespesaCaixaAction } from "./actions"
import { useEnvioFormulario } from "@/hooks/use-envio-formulario"
import { SelectNativo } from "@/components/ui/select-nativo"
import { ErroNoCampo } from "@/components/ui/erro-no-campo"

/** Reconhecer ou não (com motivo) a despesa lançada na sua conta. */
export function AvaliarDespesa({ id, resumo }: { id: string; resumo: string }) {
  const [estado, acao, pendente] = useActionState(avaliarDespesaCaixaAction, {})
  const envio = useEnvioFormulario(acao, estado, {
    antes: (e) => {
        const valor = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement)?.value
        if (valor === "reconhecer") confirmarEnvio(e, `Reconhecer a despesa ${resumo}? Ela fica no extrato da sua conta.`)
        else if (motivo.trim().length < 5) {
          setFalta({ erro: "Diga por que não reconhece a despesa.", campo: "motivo" })
          e.preventDefault()
        }
      },
  })
  const [motivo, setMotivo] = useState("")
  const [falta, setFalta] = useState<{ erro?: string; campo?: string }>({})
  if (estado.ok) return <p className="text-success-fg text-xs font-medium">{estado.ok}</p>
  return (
    <form
      action={acao} {...envio}
      className="grid justify-items-end gap-1.5"
    >
      <ErroNoCampo estado={falta} />
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Input
          name="motivo"
          value={motivo}
          onChange={(e) => {
            setMotivo(e.target.value)
            setFalta({})
          }}
          placeholder="Motivo (para não reconhecer)"
          className="h-8 w-56 text-sm"
        />
        <Button type="submit" name="decisao" value="nao" variant="outline" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <X />}
          Não reconheço
        </Button>
        <Button type="submit" name="decisao" value="reconhecer" size="sm" disabled={pendente}>
          {pendente ? <Loader2 className="animate-spin" /> : <Check />}
          Reconheço
        </Button>
      </div>
      {estado.erro && <p className="text-destructive text-xs">{estado.erro}</p>}
    </form>
  )
}

/** Transferir a despesa para a conta de caixa certa. */
export function TransferirDespesa({
  id,
  contas,
}: {
  id: string
  contas: { id: string; rotulo: string }[]
}) {
  const [estado, acao, pendente] = useActionState(transferirDespesaCaixaAction, {})
  const envio2 = useEnvioFormulario(acao, estado, {
    antes: (e) => confirmarEnvio(e, "Transferir a despesa? Ela sai da conta atual e entra na escolhida."),
  })
  if (estado.ok) return <p className="text-success-fg text-xs font-medium">{estado.ok}</p>
  return (
    <form
      action={acao} {...envio2}
      className="grid justify-items-end gap-1.5"
    >
      <input type="hidden" name="id" value={id} />
      <div className="flex flex-wrap items-center justify-end gap-2">
        <SelectNativo name="conta_id" required defaultValue="" className="w-auto max-w-64 truncate" aria-label="Conta de caixa certa">
          <option value="" disabled>
            Conta certa…
          </option>
          {contas.map((c) => (
            <option key={c.id} value={c.id}>
              {c.rotulo}
            </option>
          ))}
        </SelectNativo>
        <Button type="submit" size="sm" disabled={pendente || contas.length === 0}>
          {pendente ? <Loader2 className="animate-spin" /> : <ArrowRightLeft />}
          Transferir
        </Button>
      </div>
      {contas.length === 0 && <p className="text-muted-foreground text-xs">Nenhuma outra conta de caixa aberta.</p>}
      {estado.erro && <p className="text-destructive text-xs">{estado.erro}</p>}
    </form>
  )
}
