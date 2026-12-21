import Link from "next/link"

import { formatarData, formatarMoeda } from "@/lib/formato"
import type { CusteioDaPessoa } from "@/lib/db/custeio"

import { SituacaoCusteioBadge } from "./custeio-badges"

/**
 * Custeios em favor de uma pessoa, com as parcelas (21/12/2026): o prontuário
 * do filiado e o Meus custeios do diretor. `linkar` abre o custeio (só para
 * quem tem acesso ao módulo).
 */
export function CusteiosDaPessoa({
  custeios,
  linkar = false,
  vazio = "Nenhum custeio.",
}: {
  custeios: CusteioDaPessoa[]
  linkar?: boolean
  vazio?: string
}) {
  if (custeios.length === 0) return <p className="text-muted-foreground text-sm">{vazio}</p>
  return (
    <ul className="grid gap-2 text-sm">
      {custeios.map((c) => {
        const pagas = c.parcelas.filter((p) => p.situacao === "Paga")
        const totalPago = pagas.reduce((s, p) => s + (p.valor ?? 0), 0)
        const titulo = c.descricao ?? c.finalidade ?? c.codigo ?? "Custeio"
        return (
          <li key={c.id} className="rounded-lg border p-3">
            <details>
              <summary className="cursor-pointer list-none">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">
                    {linkar ? (
                      <Link href={`/painel/institucional/custeios/${c.id}`} className="hover:underline">
                        {titulo}
                      </Link>
                    ) : (
                      titulo
                    )}
                  </span>
                  <SituacaoCusteioBadge situacao={c.situacao} />
                </span>
                <span className="text-muted-foreground mt-0.5 block text-xs">
                  {[
                    c.codigo,
                    c.finalidade && c.finalidade !== titulo ? c.finalidade : null,
                    c.valorParcela !== null
                      ? `${formatarMoeda(c.valorParcela)}${c.cadencia === "recorrente" ? ` × ${c.numParcelas} parcelas` : ""}`
                      : null,
                    c.primeiroVencimento ? `a partir de ${formatarData(c.primeiroVencimento)}` : null,
                    c.parcelas.length > 0
                      ? `${pagas.length} de ${c.parcelas.length} pagas${pagas.length ? ` (${formatarMoeda(totalPago)})` : ""}`
                      : "sem ordens ainda",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                  {c.parcelas.length > 0 && <span className="text-primary"> · ver parcelas</span>}
                </span>
              </summary>
              {c.parcelas.length > 0 && (
                <ul className="mt-2 grid gap-1 border-t pt-2 text-xs">
                  {c.parcelas.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span className="tabular-nums">
                        {p.vencimento ? formatarData(p.vencimento) : "sem vencimento"}
                        {p.codigo ? <span className="text-muted-foreground"> · {p.codigo}</span> : null}
                      </span>
                      <span className="flex items-center gap-2">
                        <span className="tabular-nums">{p.valor !== null ? formatarMoeda(p.valor) : "—"}</span>
                        <span className="text-muted-foreground">{p.situacao ?? "—"}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </details>
          </li>
        )
      })}
    </ul>
  )
}
