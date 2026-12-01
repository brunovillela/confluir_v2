"use client"

import { useEffect } from "react"

/**
 * Ao voltar de uma edição (`…#reg-<id>`), leva a lista até a linha em que se
 * clicou e a destaca — reforço para quando a navegação não rola sozinha.
 * `chave` muda com os filtros/página, para rodar de novo na mesma rota.
 */
export function RolarParaLinha({ chave }: { chave: string }) {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1))
    if (!id.startsWith("reg-")) return
    const alvo = document.getElementById(id)
    if (alvo) {
      alvo.scrollIntoView({ block: "center" })
      // :target não vale quando a volta é navegação do próprio app: destaca à mão.
      alvo.style.backgroundColor = "color-mix(in oklab, var(--primary) 12%, transparent)"
      const t = window.setTimeout(() => {
        alvo.style.backgroundColor = ""
      }, 4000)
      return () => window.clearTimeout(t)
    }
  }, [chave])
  return null
}
