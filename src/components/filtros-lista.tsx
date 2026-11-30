import Link from "next/link"
import { Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

const SELECT_FILTRO =
  "border-input bg-background text-foreground h-9 max-w-52 truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

export type FiltroSelect = {
  nome: string
  valor: string
  rotulo: string
  /** Primeira opção, sem filtro (valor vazio). */
  todos: string
  opcoes: readonly { valor: string; rotulo: string }[]
}

export type FiltroMarcador = { nome: string; rotulo: string; marcado: boolean }

/**
 * Barra de busca e filtros das listas simples (GET na própria página): busca,
 * selects e caixinhas "só…". Com algum filtro ligado mostra Limpar e a
 * contagem (26/11/2026: caixas, remessas e tributos).
 */
export function FiltrosLista({
  base,
  busca,
  placeholder,
  selects = [],
  marcadores = [],
  mostrando,
  total,
  rotuloTotal,
}: {
  base: string
  busca: string
  placeholder: string
  selects?: FiltroSelect[]
  marcadores?: FiltroMarcador[]
  mostrando: number
  total: number
  /** Plural do que se conta ("contas", "remessas"…). */
  rotuloTotal: string
}) {
  const filtrando = Boolean(busca) || selects.some((s) => s.valor) || marcadores.some((m) => m.marcado)
  return (
    <form method="GET" action={base} className="flex flex-wrap items-center gap-2">
      <div className="relative min-w-0 flex-1 sm:max-w-sm">
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
        <Input name="busca" defaultValue={busca} placeholder={placeholder} className="pl-8" aria-label="Buscar" />
      </div>
      {selects.map((s) => (
        <select key={s.nome} name={s.nome} defaultValue={s.valor} aria-label={s.rotulo} className={SELECT_FILTRO}>
          <option value="">{s.todos}</option>
          {s.opcoes.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      ))}
      {marcadores.map((m) => (
        <label key={m.nome} className="flex items-center gap-1.5 text-sm">
          <input type="checkbox" name={m.nome} value="1" defaultChecked={m.marcado} className="accent-primary size-4" />
          {m.rotulo}
        </label>
      ))}
      <Button type="submit" variant="secondary">
        Buscar
      </Button>
      {filtrando && (
        <>
          <Button variant="ghost" size="sm" asChild>
            <Link href={base}>Limpar</Link>
          </Button>
          <span className="text-muted-foreground text-xs">
            {mostrando} de {total} {rotuloTotal}
          </span>
        </>
      )}
    </form>
  )
}

/** A URL da lista com o recorte (para LembrarLista). */
export function urlDoRecorte(base: string, valores: Record<string, string | boolean>): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(valores)) {
    if (v === true) q.set(k, "1")
    else if (typeof v === "string" && v) q.set(k, v)
  }
  return `${base}${q.size ? `?${q}` : ""}`
}
