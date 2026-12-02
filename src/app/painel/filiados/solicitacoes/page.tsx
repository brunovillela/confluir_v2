import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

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
import { Paginacao } from "@/components/paginacao"
import { requirePermissao } from "@/lib/auth"
import {
  contarForaDoPrazo,
  enderecoDaFichaPublica,
  fichasParadas,
  listarSolicitacoes,
  prazoAvaliacao,
  ROTULO_SITUACAO_SOLICITACAO,
  SITUACOES_FILA_FILTRO,
  type SituacaoSolicitacao,
} from "@/lib/db/filiacao-publica"
import { assinaturaDaFicha } from "@/lib/db/filiacao-assinatura"
import { formatarData } from "@/lib/formato"
import { mascaraCpf } from "@/lib/mascaras"

import { AssinaturaFichaForm } from "./assinatura-form"
import { EnderecoFicha } from "./endereco-ficha"
import { FichasParadas } from "./paradas"
import { PrazoForm } from "./prazo-form"
import { DIAS_PARADA, diasDesde, esperaDaAvaliacao } from "@/lib/ficha-filiacao"

export const metadata: Metadata = {
  title: "Fichas de filiação — Confluir",
}

const VARIANTE: Record<SituacaoSolicitacao, "secondary" | "outline"> = {
  aguardando_verificacao: "outline",
  em_preenchimento: "outline",
  aguardando_assinatura: "outline",
  nao_avaliada: "secondary",
  aprovada: "secondary",
  reprovada: "outline",
  desistente: "outline",
}

export default async function SolicitacoesFiliacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ situacao?: string; busca?: string; pagina?: string }>
}) {
  await requirePermissao("filiacao_gestao")

  const brutos = await searchParams
  const situacao = (
    SITUACOES_FILA_FILTRO as readonly string[]
  ).includes(brutos.situacao ?? "")
    ? (brutos.situacao as SituacaoSolicitacao)
    : "todas"
  const busca = (brutos.busca ?? "").trim()
  const pagina = Math.max(1, Number(brutos.pagina) || 1)

  const prazo = await prazoAvaliacao()
  const [lista, endereco, paradas, foraDoPrazo, assinatura] = await Promise.all([
    listarSolicitacoes({ situacao, busca, pagina }),
    enderecoDaFichaPublica(),
    fichasParadas(),
    contarForaDoPrazo(prazo),
    assinaturaDaFicha(),
  ])
  const atrasadas = paradas.filter((p) => diasDesde(p.desde) >= DIAS_PARADA).length
  const aqui = "/painel/filiados/solicitacoes"

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/filiados">
            <ArrowLeft />
            Filiados
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight">
          Fichas de filiação
        </h1>
        <p className="text-muted-foreground mt-1 text-xs">
          Solicitações vindas da ficha pública. {lista.pendentes} aguardando
          avaliação{paradas.length > 0 && <>, {paradas.length} pararam no meio</>}.
        </p>
      </div>

      {foraDoPrazo > 0 && (
        <Alert variant="warning">
          <AlertDescription>
            <span>
              {foraDoPrazo === 1 ? "1 ficha passou" : `${foraDoPrazo} fichas passaram`} do prazo de {prazo}{" "}
              {prazo === 1 ? "dia" : "dias"} para avaliar.{" "}
              <Link href={`${aqui}?situacao=nao_avaliada`} className="font-medium underline underline-offset-4">
                Ver as mais antigas
              </Link>
            </span>
          </AlertDescription>
        </Alert>
      )}

      {paradas.length > 0 && (
        <Card id="paradas" className="scroll-mt-20">
          <CardHeader>
            <CardTitle className="text-base">
              Pararam no meio
              <span className="text-muted-foreground ml-2 text-sm font-normal">
                {paradas.length}
                {atrasadas > 0 && ` · ${atrasadas} há ${DIAS_PARADA} dias ou mais`}
              </span>
            </CardTitle>
            <CardDescription>
              Quem começou a ficha e não enviou a ficha assinada. Um contato costuma resolver: chame no WhatsApp, reenvie
              o link ou registre o que foi conversado. Registrar o contato tira a ficha dos avisos por {DIAS_PARADA} dias.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <FichasParadas paradas={paradas} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ficha de filiação online</CardTitle>
          <CardDescription>
            O endereço para divulgar: quem preenche não precisa de login, e a ficha chega aqui para avaliar.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <EnderecoFicha endereco={endereco} />
          {assinatura && <AssinaturaFichaForm valor={assinatura} />}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Fila de avaliação</CardTitle>
          <CardDescription>
            {lista.total.toLocaleString("pt-BR")}
            {situacao !== "todas" && (
              <> · {ROTULO_SITUACAO_SOLICITACAO[situacao]}</>
            )}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {prazo !== null && <PrazoForm dias={prazo} />}
          <form className="mb-4 flex flex-wrap items-center gap-2" action={aqui}>
            <input
              type="search"
              name="busca"
              defaultValue={busca}
              placeholder="Nome, CPF ou matrícula"
              className="border-input bg-background h-9 w-64 max-w-full rounded-md border px-3 text-sm shadow-xs outline-none"
            />
            <select
              name="situacao"
              defaultValue={situacao}
              className="border-input bg-background h-9 rounded-md border px-3 text-sm shadow-xs outline-none [color-scheme:light] dark:[color-scheme:dark]"
            >
              <option value="todas">Todas as situações</option>
              {SITUACOES_FILA_FILTRO.map((s) => (
                <option key={s} value={s}>
                  {ROTULO_SITUACAO_SOLICITACAO[s]}
                </option>
              ))}
            </select>
            <Button type="submit" variant="outline" size="sm">
              Filtrar
            </Button>
          </form>

          {lista.linhas.length === 0 ? (
            <p className="text-muted-foreground py-8 text-center text-sm">
              Nenhuma ficha com esses filtros.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-16">Prot.</TableHead>
                    <TableHead>Nome</TableHead>
                    <TableHead>CPF</TableHead>
                    <TableHead>Empregador</TableHead>
                    <TableHead>Enviada</TableHead>
                    <TableHead>Situação</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lista.linhas.map((o) => (
                    <TableRow key={o.id}>
                      <TableCell className="text-muted-foreground tabular-nums">
                        {o.protocolo ?? "—"}
                      </TableCell>
                      <TableCell className="max-w-64">
                        <Link
                          href={`${aqui}/${o.id}`}
                          className="text-primary line-clamp-1 hover:underline"
                        >
                          {o.nome ?? "(sem nome)"}
                        </Link>
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {o.cpf ? mascaraCpf(o.cpf) : "—"}
                      </TableCell>
                      <TableCell className="max-w-40">
                        <span className="line-clamp-1">
                          {o.empregadorNome ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell className="text-muted-foreground whitespace-nowrap">
                        {formatarData(o.created_at)}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={VARIANTE[o.situacao]}
                          className="whitespace-nowrap"
                        >
                          {ROTULO_SITUACAO_SOLICITACAO[o.situacao]}
                        </Badge>
                        {o.situacao === "nao_avaliada" &&
                          (() => {
                            const e = esperaDaAvaliacao(o.updated_at ?? o.created_at, prazo)
                            return (
                              <span className={e.fora ? "text-destructive block text-xs" : "text-muted-foreground block text-xs"}>
                                {e.texto}
                                {e.fora && " · fora do prazo"}
                              </span>
                            )
                          })()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <div className="mt-4">
            <Paginacao
              total={lista.total}
              pagina={lista.pagina}
              totalPaginas={lista.totalPaginas}
              porPagina={50}
              padrao={50}
            />
          </div>
        </CardContent>
      </Card>
    </>
  )
}
