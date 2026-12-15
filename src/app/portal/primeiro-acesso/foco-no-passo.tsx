"use client"

import { useEffect } from "react"

/**
 * Primeiro acesso: depois de um passo concluído (?feito=…), o foco vai para o
 * título do primeiro passo que ainda falta. O passo concluído sai da página
 * levando o botão que tinha o foco, e o Next não põe o foco em nada que se
 * alcance pelo teclado: quem usa teclado ou leitor de tela ficava no começo
 * da página, sem saber onde estava (o mesmo cuidado de oposicao-flow.tsx).
 *
 * A página decide (ela já validou o `feito`) e monta este componente com
 * key={feito}: assim o foco roda de novo no segundo passo concluído. Não lê a
 * URL de propósito: o AvisoDaUrl tira o `feito` dela logo depois.
 */
export function FocoNoPasso({ alvo }: { alvo: string }) {
  useEffect(() => {
    document.getElementById(alvo)?.focus()
  }, [alvo])
  return null
}
