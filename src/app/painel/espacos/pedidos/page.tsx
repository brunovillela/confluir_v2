import type { Metadata } from "next"
import { NomeFiliado } from "@/components/nome-filiado"
import Link from "next/link"
import { ArrowLeft, Inbox, Plus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"
import { listarEspacos } from "@/lib/db/espacos"
import {
  ROTULO_SITUACAO,
  listarSolicitacoes,
  type SituacaoSolicitacao,
} from "@/lib/db/espacos-esteira"
import { formatarDataHora } from "@/lib/formato"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { SelectNativo } from "@/components/ui/select-nativo"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"

export const metadata: Metadata = { title: "Pedidos de uso de espaço — Confluir" }

const COR: Record<SituacaoSolicitacao, string> = {
  rascunho: "text-muted-foreground",
  solicitada: "border-info/40 bg-info/10 text-info-fg",
  em_analise: "border-warning/40 bg-warning/10 text-warning-fg",
  confirmada: "border-success/40 bg-success/10 text-success-fg",
  recusada: "border-error/40 bg-error/10 text-error-fg",
  cancelada: "text-muted-foreground",
}

export default async function PedidosPage({
  searchParams,
}: {
  searchParams: Promise<{ situacao?: string; espaco?: string }>
}) {
  // Quem só autoriza (espacos_autorizacao) vê a fila para achar o que autorizar,
  // sem registrar pedido nem abrir a área de espaços.
  const sessao = await requirePermissao("espacos", ["espacos_gestao", "espacos_autorizacao"])
  const operaCessao = podeAcessar(sessao.permissoes, "espacos", ["espacos_gestao"])
  const { situacao = "todas", espaco = "" } = await searchParams

  const [{ linhas, esquemaPronto }, espacos] = await Promise.all([
    listarSolicitacoes({ situacao, espacoId: espaco || undefined }),
    listarEspacos(),
  ])

  const naFila = linhas.filter((s) => s.situacao === "solicitada").length
  const emAnalise = linhas.filter((s) => s.situacao === "em_analise").length

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="icon" asChild>
          <Link
            href={operaCessao ? "/painel/espacos" : "/painel"}
            aria-label={operaCessao ? "Voltar para cessão de espaços" : "Voltar ao painel"}
          >
            <ArrowLeft />
          </Link>
        </Button>
        <CabecalhoPagina titulo="Pedidos de uso de espaço">
          A fila da cessão: visita técnica, autorização e custeio
        </CabecalhoPagina>
        {esquemaPronto && operaCessao && (
          <Button asChild className="ml-auto">
            <Link
              href={`/painel/espacos/pedidos/novo${espaco ? `?espaco=${espaco}` : ""}`}
            >
              <Plus />
              Registrar pedido
            </Link>
          </Button>
        )}
      </div>

      {!esquemaPronto && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta supabase/cessao-esteira.sql. */}
            {avisoIndisponivel("A esteira de pedidos")}
          </AlertDescription>
        </Alert>
      )}

      {esquemaPronto && (naFila > 0 || emAnalise > 0) && (
        <Alert variant="info">
          <AlertDescription>
            {naFila > 0 && (
              <>
                <strong>
                  {naFila} pedido{naFila === 1 ? "" : "s"} na fila
                </strong>
                {emAnalise > 0 && " · "}
              </>
            )}
            {emAnalise > 0 && (
              <>
                {emAnalise} em análise
              </>
            )}
            .
          </AlertDescription>
        </Alert>
      )}

      <form className="flex flex-wrap items-center gap-2" action="/painel/espacos/pedidos">
        <SelectNativo name="situacao" defaultValue={situacao} className="w-auto max-w-56 truncate">
          <option value="todas">Todas as situações</option>
          {(
            ["solicitada", "em_analise", "confirmada", "recusada", "cancelada"] as const
          ).map((s) => (
            <option key={s} value={s}>
              {ROTULO_SITUACAO[s]}
            </option>
          ))}
        </SelectNativo>
        {espacos.linhas.length > 0 && (
          <SelectNativo name="espaco" defaultValue={espaco} className="w-auto max-w-56 truncate">
            <option value="">Todos os espaços</option>
            {espacos.linhas.map((e) => (
              <option key={e.id} value={e.id}>
                {e.nome}
              </option>
            ))}
          </SelectNativo>
        )}
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
      </form>

      <Card>
        <CardContent>
          {linhas.length === 0 ? (
            <EstadoVazio>
              <Inbox className="mx-auto mb-2 size-5" />
              Nenhum pedido com estes filtros.
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Nº</TableHead>
                  <TableHead>Solicitante</TableHead>
                  <TableHead>Espaço</TableHead>
                  <TableHead>Quando</TableHead>
                  <TableHead className="text-right">Público</TableHead>
                  <TableHead>Situação</TableHead>
                  <TableHead>Com quem</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {linhas.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="tabular-nums">
                      <Link
                        href={`/painel/espacos/pedidos/${s.id}`}
                        className="text-primary font-medium hover:underline"
                      >
                        {s.numero ?? "—"}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-64">
                      <NomeFiliado id={s.solicitanteFiliadoId} nome={s.solicitante} className="block truncate font-medium" />
                      {s.entidade && (
                        <span className="text-muted-foreground block truncate text-xs">
                          {s.entidade}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-48 truncate">{s.espacoNome}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {formatarDataHora(s.inicio)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.publicoEstimado ?? "—"}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={COR[s.situacao]}>
                        {ROTULO_SITUACAO[s.situacao]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-muted-foreground max-w-40 truncate text-sm">
                      {s.analistaNome ?? "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </>
  )
}
