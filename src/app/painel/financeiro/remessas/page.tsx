import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, FileOutput, Landmark, Plus } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { FiltrosLista, urlDoRecorte } from "@/components/filtros-lista"
import { LembrarLista } from "@/components/voltar-lista"
import { requirePermissao } from "@/lib/auth"
import { listarContasBancarias, listarRemessas } from "@/lib/db/remessas"
import { formatarDataHora, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { semAcento } from "@/lib/texto"

export const metadata: Metadata = { title: "Remessas bancárias — Confluir" }

const ROTULO: Record<string, string> = { gerada: "Gerada", enviada: "Enviada ao banco", retornada: "Com retorno", cancelada: "Cancelada" }
const VARIANTE: Record<string, "secondary" | "warning" | "success" | "outline"> = { gerada: "secondary", enviada: "warning", retornada: "success", cancelada: "outline" }

/** Arquivos de pagamento gerados das ordens "A pagar" e seus retornos (onda 5, A2). */
const BASE = "/painel/financeiro/remessas"

export default async function RemessasPage({
  searchParams,
}: {
  searchParams: Promise<{ busca?: string; situacao?: string; conta?: string }>
}) {
  const sessao = await requirePermissao("financeiro_pagamento", ["financeiro_leitura"])
  const podeEscrever = podeAcessar(sessao.permissoes, "financeiro_pagamento")
  const [{ disponivel, remessas: todas }, { contas }] = await Promise.all([listarRemessas(), listarContasBancarias()])
  const contasAtivas = contas.filter((c) => c.ativa)

  // Filtros (26/11/2026); a remessa volta ao recorte (LembrarLista).
  const sp = await searchParams
  const busca = (sp.busca ?? "").trim()
  const termo = semAcento(busca.toLowerCase())
  const situacao = sp.situacao && sp.situacao in ROTULO ? sp.situacao : ""
  const contasDasRemessas = [...new Map(todas.map((r) => [r.contaId, r.contaApelido])).entries()].map(([valor, rotulo]) => ({ valor, rotulo }))
  const conta = contasDasRemessas.some((c) => c.valor === sp.conta) ? sp.conta! : ""
  const remessas = todas.filter((r) => {
    if (situacao && r.situacao !== situacao) return false
    if (conta && r.contaId !== conta) return false
    return !termo || semAcento(`${r.numero} ${r.arquivoNome} ${r.contaApelido}`.toLowerCase()).includes(termo)
  })
  const urlAtual = urlDoRecorte(BASE, { busca, situacao, conta })

  return (
    <>
      <LembrarLista chave="remessas" url={urlAtual} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
            <Link href="/painel/financeiro">
              <ArrowLeft />
              Financeiro
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <FileOutput className="text-muted-foreground size-5" />
            <h1 className="text-2xl font-semibold tracking-tight">Remessas bancárias</h1>
          </div>
          <p className="text-muted-foreground mt-1 text-xs">
            As ordens &quot;A pagar&quot; viram um arquivo CNAB 240 para o internet banking; o retorno do banco marca cada uma paga ou rejeitada.
          </p>
        </div>
        {podeEscrever && disponivel && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link href="/painel/financeiro/remessas/contas">
                <Landmark />
                Contas bancárias
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/painel/financeiro/remessas/nova">
                <Plus />
                Nova remessa
              </Link>
            </Button>
          </div>
        )}
      </div>

      {!disponivel ? (
        <Alert>
          {/* Falta supabase/financeiro-remessas.sql. */}
          <AlertDescription>As remessas ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.</AlertDescription>
        </Alert>
      ) : contasAtivas.length === 0 ? (
        <Alert>
          <AlertDescription>
            Cadastre a conta bancária de onde a entidade paga em <Link href="/painel/financeiro/remessas/contas?nova=1" className="underline underline-offset-4">Contas bancárias</Link> para gerar a primeira remessa.
          </AlertDescription>
        </Alert>
      ) : null}

      {disponivel && todas.length > 0 && (
        <FiltrosLista
          base={BASE}
          busca={busca}
          placeholder="Número, arquivo ou conta"
          selects={[
            { nome: "situacao", valor: situacao, rotulo: "Situação", todos: "Todas as situações", opcoes: Object.entries(ROTULO).map(([valor, rotulo]) => ({ valor, rotulo })) },
            ...(contasDasRemessas.length > 1
              ? [{ nome: "conta", valor: conta, rotulo: "Conta", todos: "Todas as contas", opcoes: contasDasRemessas }]
              : []),
          ]}
          mostrando={remessas.length}
          total={todas.length}
          rotuloTotal="remessas"
        />
      )}

      {disponivel && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Remessas</CardTitle>
            <CardDescription className="text-xs">Mais recentes primeiro. Abra uma remessa para baixar o arquivo, marcar como enviada ou importar o retorno.</CardDescription>
          </CardHeader>
          <CardContent>
            {remessas.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                {todas.length ? "Nenhuma remessa com esses filtros." : "Nenhuma remessa gerada ainda."}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Nº</TableHead>
                    <TableHead>Conta</TableHead>
                    <TableHead>Arquivo</TableHead>
                    <TableHead className="text-right">Itens</TableHead>
                    <TableHead className="text-right">Valor</TableHead>
                    <TableHead>Gerada em</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {remessas.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="tabular-nums">{r.numero}</TableCell>
                      <TableCell>{r.contaApelido}</TableCell>
                      <TableCell>
                        <Link href={`/painel/financeiro/remessas/${r.id}`} className="font-medium underline-offset-4 hover:underline">
                          {r.arquivoNome}
                        </Link>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.totalItens}</TableCell>
                      <TableCell className="text-right tabular-nums">{formatarMoeda(r.totalValor)}</TableCell>
                      <TableCell className="text-muted-foreground">{formatarDataHora(r.geradaEm)}</TableCell>
                      <TableCell>
                        <Badge variant={VARIANTE[r.situacao]}>{ROTULO[r.situacao]}</Badge>
                        {r.retornoResumo && (
                          <span className="text-muted-foreground block text-xs">
                            {r.retornoResumo.pagos} paga(s) · {r.retornoResumo.rejeitados} rejeitada(s)
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </>
  )
}
