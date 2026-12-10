import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Receipt } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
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
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { AvatarPessoa, PessoaNome } from "@/components/pessoa-nome"
import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"
import { listarCobrancasPendentes, listarInfracoes } from "@/lib/db/veiculos"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { podeDesfazerBaixaMulta, ROTULOS_FORMA_COBRANCA } from "@/lib/veiculos-constantes"
import { semAcento } from "@/lib/texto"
import { FiltrosLista } from "@/components/filtros-lista"

import { BaixaCobrancaForm, DesfazerBaixaForm } from "./baixa-form"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Cobranças de multas — Confluir" }

export default async function MultasPage({
  searchParams,
}: {
  searchParams: Promise<{ salvo?: string; busca?: string; forma?: string }>
}) {
  const sessao = await requirePermissao("financeiro_pagamento", [
    "financeiro_leitura",
  ])
  const podeEditar = podeAcessar(sessao.permissoes, "financeiro_pagamento")
  const sp = await searchParams
  const { salvo } = sp
  const busca = (sp.busca ?? "").trim()
  const forma = sp.forma ?? ""

  const [{ disponivel, cobrancas: todasPendentes }, todasBaixadas] = await Promise.all([
    listarCobrancasPendentes(),
    listarInfracoes({ cobranca: "baixada", limite: 100 }),
  ])
  // Filtros (29/11/2026): busca no condutor, placa, descrição e observação; forma da cobrança.
  const termo = semAcento(busca.toLowerCase())
  const casa = (c: (typeof todasPendentes)[number] | (typeof todasBaixadas)[number]) =>
    (!termo ||
      semAcento(
        [c.condutorNome, c.veiculoPlaca, c.descricao, "baixa_observacao" in c ? c.baixa_observacao : null].filter(Boolean).join(" ").toLowerCase()
      ).includes(termo)) &&
    (!forma || c.cobranca_forma === forma)
  const cobrancas = todasPendentes.filter(casa)
  const baixadas = todasBaixadas.filter(casa)
  const fotos = await fotosDosUsuarios([...cobrancas, ...baixadas].map((c) => c.condutor_id))
  const foto = (id: string | null) => (id ? (fotos.get(id) ?? null) : null)

  const totalPendente = todasPendentes.reduce(
    (s, c) => s + (c.cobranca_valor ?? c.custo ?? 0),
    0
  )

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/financeiro">
            <ArrowLeft />
            Financeiro
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Cobranças de multas
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Valores a receber dos condutores infratores — a baixa fica registrada
          em histórico imutável para a auditoria do Conselho Fiscal
        </p>
      </div>

      {salvo && (
        <Alert variant="success">
          <AlertDescription>Baixa registrada.</AlertDescription>
        </Alert>
      )}
      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta supabase/veiculos.sql. */}
            As cobranças ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent>
            <p className="text-muted-foreground text-xs">Cobranças pendentes</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {todasPendentes.length}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent>
            <p className="text-muted-foreground text-xs">Valor a receber</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums">
              {formatarMoeda(totalPendente)}
            </p>
          </CardContent>
        </Card>
      </div>

      {todasPendentes.length + todasBaixadas.length > 0 && (
        <FiltrosLista
          base="/painel/financeiro/multas"
          busca={busca}
          placeholder="Condutor, placa ou descrição"
          selects={[
            {
              nome: "forma",
              valor: forma,
              rotulo: "Forma da cobrança",
              todos: "Todas as formas",
              opcoes: Object.entries(ROTULOS_FORMA_COBRANCA).map(([valor, rotulo]) => ({ valor, rotulo })),
            },
          ]}
          mostrando={cobrancas.length + baixadas.length}
          total={todasPendentes.length + todasBaixadas.length}
          rotuloTotal="cobranças"
        />
      )}

      <Card>
        <CardContent>
          <p className="mb-3 text-sm font-medium">Pendentes de baixa</p>
          {cobrancas.length === 0 ? (
            <EstadoVazio>
              <Receipt className="mx-auto mb-2 size-5" />
              {todasPendentes.length ? "Nenhuma cobrança pendente com esses filtros." : "Nenhuma cobrança pendente."}
            </EstadoVazio>
          ) : (
            <div className="grid gap-4">
              {cobrancas.map((c) => (
                <div key={c.id} className="rounded-lg border p-4">
                  <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="flex items-center gap-2 font-medium">
                      <AvatarPessoa nome={c.condutorNome} fotoUrl={foto(c.condutor_id)} />
                      {c.condutorNome ?? "(condutor)"} —{" "}
                      {formatarMoeda(c.cobranca_valor ?? c.custo)} via{" "}
                      {c.cobranca_forma
                        ? ROTULOS_FORMA_COBRANCA[c.cobranca_forma]
                        : "forma não definida"}
                    </span>
                    <Link
                      href={`/painel/veiculos/infracoes/${c.id}`}
                      className="text-primary hover:underline"
                    >
                      Ver infração de {formatarData(c.infracao_data)}
                    </Link>
                  </div>
                  <p className="text-muted-foreground mb-3 text-sm">
                    {c.veiculoPlaca ?? ""} · {c.descricao ?? "—"}
                  </p>
                  <BaixaCobrancaForm
                    podeEditar={podeEditar}
                    infracaoId={c.id}
                    valorTexto={formatarMoeda(c.cobranca_valor ?? c.custo)}
                  />
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <GrupoColapsavel
        titulo="Histórico de baixas"
        descricao="Cobranças já recebidas — registro para o Conselho Fiscal"
        resumo={
          <span className="text-muted-foreground text-sm tabular-nums">
            {baixadas.length}
          </span>
        }
      >
        {baixadas.length === 0 ? (
          <p className="text-muted-foreground text-sm">
            {todasBaixadas.length ? "Nenhuma baixa com esses filtros." : "Nenhuma baixa registrada."}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Infração</TableHead>
                <TableHead>Condutor</TableHead>
                <TableHead className="text-right">Valor</TableHead>
                <TableHead>Baixa</TableHead>
                <TableHead>Registrada por</TableHead>
                <TableHead>Observação</TableHead>
                {podeEditar && <TableHead />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {baixadas.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link
                      href={`/painel/veiculos/infracoes/${c.id}`}
                      className="text-primary whitespace-nowrap hover:underline"
                    >
                      {formatarData(c.infracao_data)}
                      {c.veiculoPlaca ? ` · ${c.veiculoPlaca}` : ""}
                    </Link>
                  </TableCell>
                  <TableCell>{c.condutorNome ? <PessoaNome nome={c.condutorNome} fotoUrl={foto(c.condutor_id)} /> : "—"}</TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">
                    {formatarMoeda(c.cobranca_valor ?? c.custo)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {c.baixa_em
                      ? formatarDataHora(c.baixa_em)
                      : "(reembolso legado)"}
                  </TableCell>
                  <TableCell>{c.baixaPorNome ?? "—"}</TableCell>
                  <TableCell className="max-w-72">
                    <span className="line-clamp-2">
                      {c.baixa_observacao ?? "—"}
                    </span>
                  </TableCell>
                  {podeEditar && (
                    <TableCell>
                      {podeDesfazerBaixaMulta({ baixaEm: c.baixa_em, observacao: c.baixa_observacao }) && (
                        <DesfazerBaixaForm infracaoId={c.id} />
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </GrupoColapsavel>
    </>
  )
}
