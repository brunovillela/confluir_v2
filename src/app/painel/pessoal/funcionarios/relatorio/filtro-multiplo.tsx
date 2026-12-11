"use client"

import { useEffect, useRef, useState } from "react"
import { ChevronDown } from "lucide-react"

/**
 * Filtro de lista com mais de um valor (11/12/2026): caixas de marcar numa
 * lista suspensa (details/summary). Cada marcada vai no formulário GET como
 * `nome=valor` repetido — sem JS, o formulário funciona do mesmo jeito; o JS
 * só atualiza o texto do resumo e fecha a lista ao clicar fora.
 */
export function FiltroMultiplo({
  nome,
  rotulo,
  opcoes,
  selecionados,
  todos = "Todos",
}: {
  nome: string
  rotulo: string
  opcoes: readonly { valor: string; rotulo: string }[]
  selecionados: string[]
  todos?: string
}) {
  const [marcados, setMarcados] = useState(() => new Set(selecionados))
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const fora = (e: MouseEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false
    }
    document.addEventListener("click", fora)
    return () => document.removeEventListener("click", fora)
  }, [])

  const escolhidos = opcoes.filter((o) => marcados.has(o.valor))
  const resumo = escolhidos.length === 0 ? todos : escolhidos.length <= 2 ? escolhidos.map((o) => o.rotulo).join(", ") : `${escolhidos.length} escolhidos`

  return (
    <div className="grid gap-1.5">
      <span id={`r-${nome}`} className="text-sm leading-none font-medium select-none">
        {rotulo}
      </span>
      <details ref={ref} className="group/multi relative">
        <summary
          aria-labelledby={`r-${nome}`}
          className="border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/50 flex h-8 w-full cursor-pointer list-none items-center justify-between gap-2 rounded-lg border bg-transparent px-2.5 text-base outline-none focus-visible:ring-3 md:text-sm pointer-coarse:h-11 [&::-webkit-details-marker]:hidden"
        >
          <span className={`min-w-0 truncate ${escolhidos.length ? "" : "text-muted-foreground"}`}>{resumo}</span>
          <ChevronDown className="text-muted-foreground size-4 shrink-0 transition-transform group-open/multi:rotate-180" />
        </summary>
        <div
          role="group"
          aria-labelledby={`r-${nome}`}
          className="bg-popover text-popover-foreground absolute z-30 mt-1 grid max-h-72 w-full min-w-56 gap-0.5 overflow-y-auto rounded-lg border p-1.5 shadow-md"
        >
          {opcoes.map((o) => (
            <label key={o.valor} className="hover:bg-muted flex cursor-pointer items-center gap-2 rounded-md px-1.5 py-1 text-sm">
              <input
                type="checkbox"
                name={nome}
                value={o.valor}
                checked={marcados.has(o.valor)}
                onChange={(e) => {
                  const novo = new Set(marcados)
                  if (e.target.checked) novo.add(o.valor)
                  else novo.delete(o.valor)
                  setMarcados(novo)
                }}
                className="accent-primary"
              />
              <span className={o.valor === "__sem" ? "text-muted-foreground" : ""}>{o.rotulo}</span>
            </label>
          ))}
          {marcados.size > 0 && (
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground mt-1 justify-self-start px-1.5 text-xs underline-offset-2 hover:underline"
              onClick={() => setMarcados(new Set())}
            >
              Limpar a escolha
            </button>
          )}
        </div>
      </details>
    </div>
  )
}
