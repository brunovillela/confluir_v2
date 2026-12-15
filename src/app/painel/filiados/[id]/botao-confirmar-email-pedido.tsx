"use client"

import type { ComponentProps } from "react"

import { Button } from "@/components/ui/button"
import { confirmarEnvio } from "@/components/ui/confirmacao"

type PropsBotao = Omit<ComponentProps<typeof Button>, "type" | "onClick">

/**
 * "Confirmar o e-mail" do pedido de e-mail informado na Oposição (15/12/2026):
 * o e-mail passa a abrir a Área do associado e as votações daquela pessoa,
 * então a equipe confirma numa caixa que diz tudo o que muda antes de gravar —
 * o nascimento informado que vai junto e os outros e-mails que são arquivados.
 */
export function BotaoConfirmarEmailPedido({
  email,
  nascimento,
  outros,
  ...props
}: PropsBotao & {
  email: string
  /** O nascimento informado (dd/mm/aaaa), quando a ficha não tinha nenhum. */
  nascimento?: string | null
  /** Quantos outros e-mails aguardam para a mesma ficha (são arquivados). */
  outros?: number
}) {
  const partes = [
    `${email || "O e-mail"} vai para a ficha como e-mail pessoal. A partir daí, ele recebe os códigos de acesso à Área do associado e às votações, e a conta que conferiu o código passa a entrar como este filiado.`,
    nascimento
      ? `O nascimento informado pela pessoa (${nascimento}) também vai para a ficha, se ela continuar sem nascimento: confira esse dado também.`
      : null,
    outros
      ? `${outros === 1 ? "O outro e-mail que aguarda" : `Os ${outros} outros e-mails que aguardam`} para esta ficha ${outros === 1 ? "é arquivado" : "são arquivados"}.`
      : null,
    "Confirme só depois de conferir com a pessoa que o e-mail é dela.",
  ].filter(Boolean)
  return (
    <Button
      type="submit"
      {...props}
      onClick={(e) =>
        confirmarEnvio(e, {
          titulo: "Confirmar o e-mail na ficha?",
          descricao: partes.join(" "),
          confirmar: "Confirmar o e-mail",
        })
      }
    />
  )
}

/**
 * "Arquivar (não confirmar)" do mesmo pedido: a pessoa perde na hora o acesso
 * à Oposição por esse e-mail, e ele não pode ser usado de novo para esta
 * ficha pela entrada da Oposição — a caixa diz isso antes.
 */
export function BotaoArquivarEmailPedido({ email, ...props }: PropsBotao & { email: string }) {
  return (
    <Button
      type="submit"
      {...props}
      onClick={(e) =>
        confirmarEnvio(e, {
          titulo: "Arquivar sem confirmar o e-mail?",
          descricao: `${email || "O e-mail"} não vai para a ficha. Quem entrou na Oposição por ele perde o acesso na hora (a oposição já registrada continua), e esse e-mail não pode ser usado de novo para esta ficha pela entrada da Oposição. Para usar outro e-mail, a pessoa procura o sindicato ou informa outro na entrada.`,
          confirmar: "Arquivar",
        })
      }
    />
  )
}
