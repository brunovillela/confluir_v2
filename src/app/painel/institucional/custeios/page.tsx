import type { Metadata } from "next"
import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile"
import Link from "next/link"
import { ArrowLeft, Download, HandCoins, Plus, Tags } from "lucide-react"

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
import { requirePermissao } from "@/lib/auth"
import {
  ROTULOS_SITUACAO_CUSTEIO,
  veTodosOsCusteios,
  ROTULO_TIPO_BENEFICIARIO,
  SITUACOES_CUSTEIO,
} from "@/lib/custeio-constantes"
import { listarCusteios, listarFinalidades, resumoCusteios } from "@/lib/db/custeio"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"

import { SituacaoCusteioBadge } from "./custeio-badges"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Input } from "@/components/ui/input"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Custeio institucional — Confluir" }

type Params = {
  busca?: string
  situacao?: string
  finalidade?: string
  salvo?: string
}

export default async function CusteiosPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const sessao = await requirePermissao("custeio_institucional", [
    "custeio_institucional_edicao",
    "custeio_institucional_autorizacao",
    "custeio_institucional_todos",
  ])
  const podeEditar = podeAcessar(
    sessao.permissoes,
    "custeio_institucional_edicao"
  )

  // Sem "ver os lançamentos de todos", só os custeios que a pessoa cadastrou.
  const soMeus = veTodosOsCusteios(sessao.permissoes) ? undefined : String(sessao.usuario.id)

  const brutos = await searchParams
  const situacao = (SITUACOES_CUSTEIO as readonly string[]).includes(
    brutos.situacao ?? ""
  )
    ? brutos.situacao!
    : "todas"
  const busca = (brutos.busca ?? "").trim()
  const finalidadeId = (brutos.finalidade ?? "").trim()

  const [resumo, finalidades, custeios] = await Promise.all([
    resumoCusteios(soMeus),
    listarFinalidades(true),
    listarCusteios({ busca, situacao, finalidadeId: finalidadeId || undefined, criadoPorId: soMeus }),
  ])

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/institucional">
            <ArrowLeft />
            Institucional
          </Link>
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CabecalhoPagina titulo="Custeio institucional">
            {soMeus
              ? "Os custeios que você cadastrou — autorizados aqui e pagos pelo Financeiro"
              : "Custeios da entidade a diretores, filiados e convidados — autorizados aqui e pagos pelo Financeiro"}
          </CabecalhoPagina>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href="/painel/institucional/custeios/finalidades">
                <Tags />
                Finalidades
              </Link>
            </Button>
            <Button variant="outline" asChild>
              <a
                href={`/painel/institucional/custeios/exportar?${new URLSearchParams(
                  { busca, situacao, finalidade: finalidadeId }
                ).toString()}`}
              >
                <Download />
                CSV
              </a>
            </Button>
            {podeEditar && (
              <Button asChild>
                <Link href="/painel/institucional/custeios/novo">
                  <Plus />
                  Novo custeio
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {brutos.salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Custeio salvo.</AlertDescription>
        </Alert>
      )}

      <div className={GRADE_INDICADORES}>
        <TileIndicador rotulo="Aguardando autorização" valor={resumo.aguardando} />
        <TileIndicador rotulo="Autorizados" valor={resumo.autorizados} />
        <TileIndicador rotulo="Concluídos" valor={resumo.concluidos} />
        <TileIndicador rotulo="Total" valor={resumo.total} />
      </div>

      <form
        action="/painel/institucional/custeios"
        className="flex flex-wrap gap-2"
      >
        <Input
          type="search"
          name="busca"
          defaultValue={busca}
          placeholder="Código, beneficiário ou descrição"
          className="max-w-52 truncate w-64 max-w-full"
        />
        <SelectNativo name="situacao" defaultValue={situacao} className="w-auto max-w-52 truncate">
          <option value="todas">Todas as situações</option>
          {SITUACOES_CUSTEIO.map((s) => (
            <option key={s} value={s}>
              {ROTULOS_SITUACAO_CUSTEIO[s]}
            </option>
          ))}
        </SelectNativo>
        <SelectNativo name="finalidade" defaultValue={finalidadeId} className="w-auto max-w-52 truncate">
          <option value="">Todas as finalidades</option>
          {finalidades.map((f) => (
            <option key={f.id} value={f.id}>
              {f.nome}
            </option>
          ))}
        </SelectNativo>
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
      </form>

      <Card>
        <CardContent>
          {custeios.length === 0 ? (
            <EstadoVazio>
              <HandCoins className="mx-auto mb-2 size-5" />
              Nenhum custeio encontrado com estes filtros.
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Beneficiário</TableHead>
                  <TableHead>Finalidade</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Cadência</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {custeios.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>
                      <Link
                        href={`/painel/institucional/custeios/${c.id}`}
                        className="text-primary font-medium whitespace-nowrap tabular-nums hover:underline"
                      >
                        {c.codigo ?? "(sem código)"}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-56">
                      <span className="line-clamp-2">
                        <NomeFiliado id={c.tipo_beneficiario === "filiado" ? c.filiacao_id : null} nome={c.beneficiario_nome} abre={podeAbrirCadastro(sessao.permissoes)} />
                      </span>
                      <span className="text-muted-foreground block text-xs">
                        {ROTULO_TIPO_BENEFICIARIO[c.tipo_beneficiario] ??
                          c.tipo_beneficiario}
                      </span>
                    </TableCell>
                    <TableCell className="max-w-48">
                      <span className="line-clamp-2 text-sm">
                        {c.finalidade_nome ?? "—"}
                      </span>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {formatarMoeda(c.valor_parcela)}
                      {c.cadencia === "recorrente" && c.num_parcelas > 1 && (
                        <span className="text-muted-foreground block text-xs">
                          × {c.num_parcelas}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-xs">
                      {c.cadencia === "recorrente" ? "Recorrente" : "Pontual"}
                      {c.primeiro_vencimento && (
                        <span className="text-muted-foreground block">
                          {formatarData(c.primeiro_vencimento)}
                        </span>
                      )}
                    </TableCell>
                    <TableCell>
                      <SituacaoCusteioBadge situacao={c.situacao} />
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
