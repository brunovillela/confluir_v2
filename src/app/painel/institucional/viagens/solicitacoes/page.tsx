import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, ChevronLeft, ChevronRight, MessageSquareWarning, Plane, ReceiptText } from "lucide-react"

import { AvatarPessoa } from "@/components/pessoa-nome"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { ViagemForm } from "@/components/viagem-form"
import { ResumoItensViagem, SituacaoViagemBadge } from "@/components/viagens"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
import { requirePermissao } from "@/lib/auth"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"
import {
  filtrarViagens,
  listarViagens,
  obterConfigViagens,
  opcoesDoFormViagem,
  pedidoEmCimaDaHora,
  pessoasParaViagem,
} from "@/lib/db/viagens"
import { formatarData } from "@/lib/formato"
import {
  consultaDoFiltroViagens,
  lerFiltroViagens,
  ROTULO_BENEFICIARIO,
  VIAGENS_POR_PAGINA,
  type FiltroViagens,
} from "@/lib/viagens-constantes"
import { viagensComAlteracaoAberta } from "@/lib/db/viagens-alteracoes"
import { LembrarLista } from "@/components/voltar-lista"

import { lancarViagem } from "../actions"
import { FiltrosViagens } from "./filtros"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Solicitações de viagem — Confluir" }

/**
 * Gestão das viagens: tudo o que foi pedido, e o lançamento em nome de
 * diretor sem conta, funcionário ou convidado de evento.
 */
export default async function ViagensPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  await requirePermissao("viagens_gestao")
  const params = await searchParams
  const filtro = lerFiltroViagens(params)
  const [{ disponivel, viagens: todas }, opcoes, pessoas, config, comAlteracao] = await Promise.all([
    listarViagens(),
    opcoesDoFormViagem(),
    pessoasParaViagem(),
    obterConfigViagens().catch(() => null),
    viagensComAlteracaoAberta(),
  ])

  const filtradas = filtrarViagens(todas, filtro, comAlteracao)
  const paginas = Math.max(1, Math.ceil(filtradas.length / VIAGENS_POR_PAGINA))
  const pagina = Math.min(filtro.pagina ?? 1, paginas)
  const viagens = filtradas.slice((pagina - 1) * VIAGENS_POR_PAGINA, pagina * VIAGENS_POR_PAGINA)
  const fotos = await fotosDosUsuarios(viagens.map((v) => v.beneficiarioUsuarioId))
  const consulta = consultaDoFiltroViagens(filtro)
  const urlDa = (f: FiltroViagens, p?: number) => {
    const q = consultaDoFiltroViagens(f)
    if (p && p > 1) q.set("pagina", String(p))
    const t = q.toString()
    return `/painel/institucional/viagens/solicitacoes${t ? `?${t}` : ""}`
  }
  const urlAtual = urlDa(filtro, pagina)
  const pedidosAbertos = todas.filter((v) => comAlteracao.has(v.id)).length
  const aFaturar = todas
    .filter((v) => v.situacao !== "recusada")
    .flatMap((v) => v.itens)
    .filter((i) => i.reservado && !i.faturaId).length
  const filtrando = consulta.toString() !== "" && !(consulta.size === 1 && filtro.ordem)
  const abertas = todas.filter(
    (v) => v.situacao === "solicitada" || v.situacao === "em_atendimento"
  ).length

  return (
    <>
      <RotuloTrilha valores={{ solicitacoes: "Solicitações" }} />
      <LembrarLista chave="viagens-solicitacoes" url={urlAtual} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-2">
            <Link href="/painel/institucional/viagens">
              <ArrowLeft />
              Passagens e hospedagens
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight">Solicitações</h1>
          <p className="text-muted-foreground mt-1 text-xs">
            Viagens de diretores, funcionários e convidados que o sindicato contrata e paga.
          </p>
        </div>
        {disponivel && (
          <Button asChild variant="outline">
            <Link href="/painel/institucional/viagens/faturas">
              <ReceiptText />
              Faturas
              {aFaturar > 0 && (
                <Badge variant="secondary" className="ml-1">
                  {aFaturar} a faturar
                </Badge>
              )}
            </Link>
          </Button>
        )}
      </div>

      {!disponivel && (
        <Alert>
          <AlertDescription>
            {/* Falta rodar supabase/viagens.sql. */}
            As viagens ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      {disponivel && (
        <ViagemForm
          acao={lancarViagem}
          rotulo="Lançar viagem"
          departamentos={opcoes.departamentos}
          projetos={opcoes.projetos}
          departamentoPadrao={null}
          orientacoes={config?.orientacoes ?? null}
          antecedenciaDias={config?.antecedenciaDias ?? null}
          eventos={opcoes.eventos}
          pessoas={pessoas}
        />
      )}

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Solicitações</CardTitle>
            <Plane className="text-muted-foreground size-4" />
          </div>
          <CardDescription>
            {filtrando ? `${filtradas.length} de ${todas.length} no filtro` : `${todas.length} no total`} ·{" "}
            {abertas} aguardando atendimento
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {todas.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <Button asChild size="sm" variant={filtro.situacao === "abertas" && !filtro.alteracao ? "default" : "outline"}>
                <Link href={urlDa({ situacao: "abertas", ordem: "viagem" })}>
                  Aguardando atendimento
                  <Badge variant="secondary" className="ml-1">{abertas}</Badge>
                </Link>
              </Button>
              <Button asChild size="sm" variant={filtro.alteracao ? "default" : "outline"}>
                <Link href={urlDa({ alteracao: true })}>
                  <MessageSquareWarning />
                  Pedidos de quem viaja
                  <Badge variant="secondary" className="ml-1">{pedidosAbertos}</Badge>
                </Link>
              </Button>
              <Button asChild size="sm" variant={!filtrando ? "default" : "outline"}>
                <Link href="/painel/institucional/viagens/solicitacoes">Todas</Link>
              </Button>
            </div>
          )}
          {todas.length > 0 && <FiltrosViagens filtro={filtro} viagens={todas} />}
          {viagens.length === 0 ? (
            <EstadoVazio>
              {filtrando ? "Nenhuma viagem neste filtro." : "Nenhuma viagem pedida ainda."}
            </EstadoVazio>
          ) : (
            <div className="overflow-x-auto">
              <Table cartoesNoCelular>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-14">Nº</TableHead>
                    <TableHead>Quem viaja</TableHead>
                    <TableHead>Itens</TableHead>
                    <TableHead className="hidden lg:table-cell">Departamento</TableHead>
                    <TableHead className="hidden sm:table-cell">Viagem</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {viagens.map((v) => (
                    <TableRow key={v.id}>
                      <TableCell className="tabular-nums">
                        <Link href={`/painel/institucional/viagens/${v.id}`} className="text-primary hover:underline">
                          {v.numero ?? "—"}
                        </Link>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2.5">
                          {/* Convidado externo não tem acesso ao sistema: sem avatar. */}
                          {v.beneficiarioUsuarioId && (
                            <AvatarPessoa
                              nome={v.beneficiarioNome}
                              fotoUrl={fotos.get(v.beneficiarioUsuarioId)}
                              size="default"
                            />
                          )}
                          <div className="min-w-0">
                            <Link href={`/painel/institucional/viagens/${v.id}`} className="hover:text-primary font-medium">
                              {v.beneficiarioNome}
                            </Link>
                            <span className="text-muted-foreground block text-xs">
                              {ROTULO_BENEFICIARIO[v.beneficiarioTipo]}
                            </span>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="min-w-60 text-sm whitespace-normal">
                        <ResumoItensViagem itens={v.itens} />
                      </TableCell>
                      <TableCell className="text-muted-foreground hidden lg:table-cell">
                        {v.departamentoNome ?? "—"}
                      </TableCell>
                      <TableCell className="hidden whitespace-nowrap sm:table-cell">
                        {v.inicio ? formatarData(v.inicio) : "—"}
                        <span className="text-muted-foreground block text-xs">
                          pedida {formatarData(v.createdAt)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <SituacaoViagemBadge situacao={v.situacao} />
                        {(v.situacao === "solicitada" || v.situacao === "em_atendimento") &&
                          pedidoEmCimaDaHora(v, config?.antecedenciaDias ?? null) && (
                            <span className="text-warning-fg mt-1 block text-xs">em cima da hora</span>
                          )}
                        {comAlteracao.has(v.id) && (
                          <span className="text-warning-fg mt-1 flex items-center gap-1 text-xs">
                            <MessageSquareWarning className="size-3" />
                            pedido de quem viaja
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          {paginas > 1 && (
            <div className="flex items-center justify-between gap-2 text-sm">
              <span className="text-muted-foreground">
                Página {pagina} de {paginas}
              </span>
              <div className="flex gap-2">
                {pagina > 1 && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={urlDa(filtro, pagina - 1)}>
                      <ChevronLeft />
                      Anterior
                    </Link>
                  </Button>
                )}
                {pagina < paginas && (
                  <Button asChild size="sm" variant="outline">
                    <Link href={urlDa(filtro, pagina + 1)}>
                      Próxima
                      <ChevronRight />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  )
}
