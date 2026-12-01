"use client"

import * as React from "react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio, type OpcoesConfirmacao } from "@/components/ui/confirmacao"

/**
 * Botão de envio que pergunta antes de enviar o formulário — para usar em
 * página de servidor (`<form action={...}>`), onde não dá para passar
 * `onSubmit` com `confirmarEnvio`.
 */
export function BotaoConfirmar({
  mensagem,
  onClick,
  ...props
}: React.ComponentProps<typeof Button> & { mensagem: string | OpcoesConfirmacao }) {
  return (
    <Button
      type="submit"
      {...props}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented) confirmarEnvio(e, mensagem)
      }}
    />
  )
}
