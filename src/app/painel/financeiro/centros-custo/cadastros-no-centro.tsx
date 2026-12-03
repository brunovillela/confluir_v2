import Link from "next/link"

import type { CadastroNoCentro } from "@/lib/db/centros-cadastros"

/** Lista de cadastros (projeto, contrato, configuração…) com link para corrigir. */
export function ListaCadastrosNoCentro({
  cadastros,
  nomeCentro,
}: {
  cadastros: CadastroNoCentro[]
  /** Na lista geral, mostra em qual centro cada cadastro lança. */
  nomeCentro?: (id: string) => { nome: string; href: string } | null
}) {
  return (
    <ul className="divide-y text-sm">
      {cadastros.map((c, i) => {
        const centro = nomeCentro?.(c.centroId) ?? null
        return (
          <li key={`${c.href}-${c.centroId}-${i}`} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-1.5">
            <span className="text-muted-foreground w-44 shrink-0 text-xs">{c.tipo}</span>
            <Link href={c.href} className="font-medium underline-offset-4 hover:underline">
              {c.rotulo}
            </Link>
            {c.detalhe && <span className="text-muted-foreground text-xs">({c.detalhe})</span>}
            {centro && (
              <span className="text-muted-foreground text-xs">
                → lança em{" "}
                <Link href={centro.href} className="text-foreground underline underline-offset-4">
                  {centro.nome}
                </Link>
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
