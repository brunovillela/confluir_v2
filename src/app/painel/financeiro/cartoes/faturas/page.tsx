import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Paginacao } from "@/components/paginacao"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { listarFaturas } from "@/lib/db/cartao-faturas"
import { listarCartoes, nomeCartao } from "@/lib/db/compras-pagamento"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { lerPaginacao, paginar } from "@/lib/paginacao"

import { SituacaoBadge } from "../../situacao-badge"

export const metadata: Metadata = { title: "Faturas dos cartões — Confluir" }

const SELECT =
  "border-input bg-background text-foreground h-9 max-w-64 truncate rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"

/** As faturas de todos os cartões numa lista só (02/12/2026). */
export default async function FaturasPage({
  searchParams,
}: {
  searchParams: Promise<{ cartao?: string; situacao?: string; pagina?: string; porPagina?: string }>
}) {
  await requirePermissao("financeiro_pagamento", ["financeiro_caixa", "financeiro_leitura"])
  const sp = await searchParams
  const [{ disponivel, faturas: todas }, { cartoes }] = await Promise.all([listarFaturas(), listarCartoes()])
  const nomes = new Map(cartoes.map((c) => [c.id, nomeCartao(c)]))
  const comFatura = new Set(todas.map((f) => f.cartaoId))
  const cartao = comFatura.has(sp.cartao ?? "") ? sp.cartao! : ""
  const situacao = ["aberta", "a-pagar", "paga"].includes(sp.situacao ?? "") ? sp.situacao! : ""
  const faturas = todas.filter((f) => {
    if (cartao && f.cartaoId !== cartao) return false
    if (situacao === "aberta") return f.situacao === "aberta"
    if (situacao === "paga") return f.situacao === "fechada" && f.ordemSituacao === "Paga"
    if (situacao === "a-pagar") return f.situacao === "fechada" && f.ordemSituacao !== "Paga"
    return true
  })
  const paginacao = lerPaginacao(sp, 30)
  const pag = paginar(faturas, paginacao)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/financeiro/cartoes">
            <ArrowLeft />
            Cartões
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">Faturas dos cartões</h1>
        <p className="text-muted-foreground mt-1 text-xs">
          As faturas de todos os cartões de crédito: as abertas primeiro, depois da fechada mais recente para a mais
          antiga.
        </p>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            As faturas do cartão ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      {disponivel && todas.length > 0 && (
        <form method="GET" className="flex flex-wrap items-center gap-2">
          <select name="cartao" defaultValue={cartao} aria-label="Filtrar por cartão" className={SELECT}>
            <option value="">Todos os cartões</option>
            {cartoes
              .filter((c) => comFatura.has(c.id))
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {nomeCartao(c)}
                </option>
              ))}
          </select>
          <select name="situacao" defaultValue={situacao} aria-label="Filtrar por situação" className={SELECT}>
            <option value="">Todas as situações</option>
            <option value="aberta">Abertas</option>
            <option value="a-pagar">Fechadas, ainda não pagas</option>
            <option value="paga">Pagas</option>
          </select>
          <Button type="submit" variant="outline">
            Filtrar
          </Button>
          {(cartao || situacao) && (
            <Button variant="ghost" asChild>
              <Link href="/painel/financeiro/cartoes/faturas">Limpar</Link>
            </Button>
          )}
        </form>
      )}

      {disponivel && (
        <div className="overflow-hidden rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Cartão</TableHead>
                <TableHead>Fatura</TableHead>
                <TableHead className="hidden md:table-cell">Período</TableHead>
                <TableHead className="text-right">Compras</TableHead>
                <TableHead className="text-right">Valor da fatura</TableHead>
                <TableHead>Ordem</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pag.linhas.length === 0 && (
                <TableRow>
                  <TableCell colSpan={6} className="text-muted-foreground h-20 text-center text-sm">
                    {todas.length === 0
                      ? "Nenhuma fatura ainda: a primeira abre na primeira compra com um cartão de crédito."
                      : "Nenhuma fatura neste filtro."}
                  </TableCell>
                </TableRow>
              )}
              {pag.linhas.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>
                    <Link href={`/painel/financeiro/cartoes/${f.cartaoId}`} className="hover:underline">
                      {nomes.get(f.cartaoId) ?? "Cartão excluído"}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Link href={`/painel/financeiro/cartoes/faturas/${f.id}`} className="font-medium hover:underline">
                      Nº {f.numero}
                    </Link>{" "}
                    <Badge variant={f.situacao === "aberta" ? "default" : "secondary"} className="ml-1">
                      {f.situacao === "aberta" ? "Aberta" : "Fechada"}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden md:table-cell">
                    {formatarData(f.abertaEm.slice(0, 10))} a {f.fechadaEm ? formatarData(f.fechadaEm.slice(0, 10)) : "hoje"}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatarMoeda(f.soma)}
                    <span className="text-muted-foreground block text-xs">{f.compras} compra(s)</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {f.valorFatura === null ? "—" : formatarMoeda(f.valorFatura)}
                    {f.vencimento && (
                      <span className="text-muted-foreground block text-xs">vence {formatarData(f.vencimento)}</span>
                    )}
                  </TableCell>
                  <TableCell>
                    {f.ordemId ? (
                      <Link
                        href={`/painel/financeiro/ordens/${f.ordemId}`}
                        className="inline-flex flex-col gap-1 hover:underline"
                      >
                        <span className="text-xs">{f.ordemCodigo}</span>
                        <SituacaoBadge situacao={f.ordemSituacao} />
                      </Link>
                    ) : (
                      <span className="text-muted-foreground text-xs">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Paginacao
        total={pag.total}
        pagina={pag.pagina}
        totalPaginas={pag.totalPaginas}
        porPagina={paginacao.porPagina}
        padrao={30}
      />
    </>
  )
}
