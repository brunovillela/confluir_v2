import Link from "next/link"
import { Copy } from "lucide-react"

import { JANELA_DIAS, SITUACOES_JA_PAGAS } from "@/lib/db/ordens-duplicidade"
import type { OrdemDoPar, ParDuplicidade } from "@/lib/db/ordens-pendencias"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

import { SituacaoBadge } from "../situacao-badge"
import { descartarDuplicidadeAction } from "./actions"
import { EstadoVazio } from "@/components/estado-vazio"

/** Uma das duas já saiu ou está saindo (Paga ou Processando): risco de pagar duas vezes. */
export function segundoPagamento(p: ParDuplicidade): boolean {
  return [p.a, p.b].some((o) => SITUACOES_JA_PAGAS.includes(String(o.situacao)))
}

function Ponta({ o }: { o: OrdemDoPar }) {
  return (
    <div className="min-w-0 flex-1">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={`/painel/financeiro/ordens/${o.id}`} className="text-primary font-mono text-sm font-medium hover:underline">
          {o.codigo ?? "ordem"}
        </Link>
        <SituacaoBadge situacao={o.situacao} />
      </div>
      <p className="text-muted-foreground truncate text-xs" title={o.descricao ?? undefined}>
        {o.descricao ?? "—"}
      </p>
      <p className="text-muted-foreground text-xs">
        {o.vencimento ? `vence ${formatarData(o.vencimento)}` : "sem vencimento"}
        {o.dataPagamento ? ` · paga em ${formatarData(o.dataPagamento)}` : ""}
      </p>
    </div>
  )
}

/**
 * Possíveis duplicadas em PARES (26/11/2026): "a ordem X parece a mesma
 * cobrança da ordem Y", com as duas lado a lado — a lista abaixo continua
 * com as ordens soltas.
 */
export function ParesDuplicidade({
  pares,
  podeDescartar,
  voltar,
}: {
  pares: ParDuplicidade[]
  /** Quem paga pode marcar "não é a mesma cobrança". */
  podeDescartar: boolean
  /** A lista como está (para voltar a ela depois de descartar). */
  voltar: string
}) {
  return (
    <section className="bg-card border-warning/50 overflow-hidden rounded-xl border">
      <header className="flex items-start gap-2 border-b px-4 py-3">
        <Copy className="text-warning-fg mt-0.5 size-4 shrink-0" />
        <div>
          <h2 className="text-sm font-semibold">
            {pares.length} par{pares.length === 1 ? "" : "es"} de possível duplicidade
          </h2>
          <p className="text-muted-foreground text-xs">
            Mesmo favorecido e mesmo valor, com vencimento a até {JANELA_DIAS} dias. Abra as duas e confira se não é a
            mesma cobrança antes de pagar.
          </p>
        </div>
      </header>
      {pares.length === 0 ? (
        <EstadoVazio className="px-4">Nenhuma ordem a pagar parece duplicada.</EstadoVazio>
      ) : (
        <ul className="divide-y">
          {[...pares].sort((x, y) => Number(segundoPagamento(y)) - Number(segundoPagamento(x))).map((p) => (
            <li key={`${p.a.id}|${p.b.id}`} className={`grid gap-2 px-4 py-3 ${segundoPagamento(p) ? "bg-destructive/5" : ""}`}>
              {segundoPagamento(p) && (
                <p className="text-destructive text-xs font-semibold">
                  Possível segundo pagamento: uma das duas já está paga ou em Processando. Confira antes que a outra saia.
                </p>
              )}
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{p.favorecido ?? "Favorecido não identificado"}</span>
                <span className="text-sm font-semibold tabular-nums">{formatarMoeda(p.a.valor)}</span>
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <Ponta o={p.a} />
                <span className="text-warning-fg shrink-0 text-xs font-medium">parece duplicada de</span>
                <Ponta o={p.b} />
              </div>
              {podeDescartar && (
                <details className="group">
                  <summary className="text-muted-foreground hover:text-foreground w-fit cursor-pointer text-xs select-none">
                    Conferi: não é a mesma cobrança
                  </summary>
                  <form action={descartarDuplicidadeAction} className="mt-2 flex flex-wrap items-center gap-2">
                    <input type="hidden" name="ordem_a" value={p.a.id} />
                    <input type="hidden" name="ordem_b" value={p.b.id} />
                    <input type="hidden" name="voltar" value={voltar} />
                    <Input
                      name="motivo"
                      required
                      minLength={3}
                      placeholder="Por quê? Ex.: parcelas diferentes do contrato"
                      aria-label="Motivo"
                      className="h-8 max-w-md flex-1 text-sm"
                    />
                    <Button type="submit" size="sm" variant="outline">
                      Tirar da lista
                    </Button>
                  </form>
                  <p className="text-muted-foreground mt-1 text-xs">
                    O motivo fica na trilha das duas ordens, e o par deixa de ser apontado.
                  </p>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
