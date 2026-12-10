"use client"

import { startTransition, useActionState } from "react"

import { Button } from "@/components/ui/button"
import { type EstadoForm } from "@/lib/contas"

import { salvarAssinaturaFichaAction } from "./actions"
import { SelectNativo } from "@/components/ui/select-nativo"

/** "Como a ficha é assinada": só no gov.br ou também na própria página. */
export function AssinaturaFichaForm({ valor }: { valor: "govbr" | "govbr_ou_confluir" }) {
  const [estado, acao, pendente] = useActionState<EstadoForm, FormData>(salvarAssinaturaFichaAction, {})
  return (
    <form
      className="mt-4 grid gap-2 border-t pt-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault()
        const dados = new FormData(e.currentTarget)
        startTransition(() => acao(dados))
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="assinatura-ficha">Como a ficha é assinada</label>
        <SelectNativo
          id="assinatura-ficha"
          name="valor"
          defaultValue={valor}
          className="w-auto max-w-full"
        >
          <option value="govbr">Só no gov.br</option>
          <option value="govbr_ou_confluir">No gov.br ou na página da ficha, com código por e-mail</option>
        </SelectNativo>
        <Button type="submit" variant="outline" size="sm" disabled={pendente}>
          Salvar
        </Button>
        {estado.erro && <span className="text-destructive">{estado.erro}</span>}
        {estado.ok && <span className="text-success-fg">{estado.ok}</span>}
      </div>
      <p className="text-muted-foreground text-xs">
        O código comprova o e-mail; o gov.br comprova o CPF. Antes de aceitar as duas formas, confira com o jurídico e
        com as empresas que recebem a autorização de desconto.
      </p>
    </form>
  )
}
