"use client"

import type { ComponentProps } from "react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"
import { confirmacaoEmailEmpresaInformada } from "@/lib/filiacao"

/**
 * O botão de enviar do Avançar etapa (Acompanhamento e página do filiado).
 * Com `avisaPorEmail` — o avanço para "Desfiliação aguarda fonte" com Minha
 * filiação › E-mail quando a empresa for informada ligada (decisão de
 * 15/12/2026) — e a caixa Avisar o filiado marcada no mesmo formulário, mostra
 * a caixa de advertência antes de enviar. Desmarcada, avança direto, sem aviso.
 */
export function BotaoAvancarEtapa({
  avisaPorEmail,
  ...props
}: Omit<ComponentProps<typeof Button>, "type" | "onClick"> & { avisaPorEmail: boolean }) {
  return (
    <Button
      type="submit"
      {...props}
      onClick={(e) => {
        if (!avisaPorEmail) return
        const form = e.currentTarget.form
        if (!form || new FormData(form).get("avisar_filiado") !== "on") return
        confirmarEnvio(e, confirmacaoEmailEmpresaInformada())
      }}
    />
  )
}
