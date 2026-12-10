import type { LucideIcon } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"

/**
 * Lista vazia, num desenho só, no painel e no portal (A140; painel desde a
 * onda 3 de design, 10/12/2026): a frase centralizada e, quando ajuda, ícone,
 * explicação e a ação que resolve. Antes o painel tinha 28 variações
 * (py-4, py-6, py-8, py-10…).
 *
 *  - padrão: centralizado, dentro do cartão que já existe (o da lista);
 *  - `cartao`: o mesmo, num cartão próprio — a lista era a página inteira;
 *  - `compacto`: uma linha com o ícone à esquerda, para o cartão que tem mais
 *    coisa além da lista (os blocos do Início, uma sublista).
 *
 * A frase vem em `titulo` ou como filho: `<EstadoVazio>Nenhuma ordem.</EstadoVazio>`.
 * Espaço apertado (sublista dentro de cartão pequeno): `className="py-4"`.
 * No Pessoal, a linha tracejada com botão de lançar é o `SemRegistros`.
 */
export function EstadoVazio({
  icone: Icone,
  titulo,
  children,
  descricao,
  acao,
  cartao = false,
  compacto = false,
  tituloComo,
  className,
}: {
  icone?: LucideIcon
  titulo?: React.ReactNode
  children?: React.ReactNode
  descricao?: React.ReactNode
  /** Botão ou link que tira a pessoa do vazio ("Ver todos", "Cadastrar o primeiro…"). */
  acao?: React.ReactNode
  cartao?: boolean
  compacto?: boolean
  /**
   * O título é o da PÁGINA (a página inteira virou o vazio, ex.: a parte
   * "indisponível"): vira o h1 dela, para o leitor de tela. Padrão: parágrafo.
   */
  tituloComo?: "h1"
  className?: string
}) {
  const frase = titulo ?? children
  const Titulo = tituloComo ?? "p"
  if (compacto) {
    return (
      <div className={cn("text-muted-foreground flex items-start gap-2 py-1 text-sm", className)}>
        {Icone && <Icone aria-hidden className="mt-0.5 size-4 shrink-0" />}
        <div className="grid min-w-0 gap-1">
          <p>{frase}</p>
          {descricao && <p className="text-xs">{descricao}</p>}
          {acao && <div className="mt-1">{acao}</div>}
        </div>
      </div>
    )
  }

  // Só a frase: um parágrafo (o mesmo elemento que as telas usavam).
  const miolo =
    !Icone && !descricao && !acao && !tituloComo ? (
      <p className={cn("text-muted-foreground py-8 text-center text-sm", className)}>{frase}</p>
    ) : (
      <div className={cn("text-muted-foreground flex flex-col items-center gap-2 text-center", Icone ? "py-10" : "py-8", className)}>
        {Icone && <Icone aria-hidden className="size-6" />}
        {/* Com explicação, a frase vira o título dela. */}
        <Titulo className={cn("text-sm", descricao && "text-foreground font-medium")}>{frase}</Titulo>
        {descricao && <p className="max-w-prose text-sm text-balance">{descricao}</p>}
        {acao && <div className="mt-2 flex flex-wrap justify-center gap-2">{acao}</div>}
      </div>
    )

  if (!cartao) return miolo
  return (
    <Card>
      <CardContent>{miolo}</CardContent>
    </Card>
  )
}
