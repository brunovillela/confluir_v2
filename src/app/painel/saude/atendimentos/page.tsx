import type { Metadata } from "next"
import Link from "next/link"
import { ClipboardList, Lock, Plus, TriangleAlert } from "lucide-react"

import { PessoaNome } from "@/components/pessoa-nome"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Paginacao } from "@/components/paginacao"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { listarAtendimentos, listarTiposAtendimento } from "@/lib/db/atendimentos"
import { formatarData } from "@/lib/formato"
import { lerPaginacao, paginar } from "@/lib/paginacao"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Input } from "@/components/ui/input"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Atendimentos — Confluir" }

export default async function AtendimentosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>
}) {
  const sessao = await requirePermissao("saude_atendimento", ["saude_gestao"])

  const p = await searchParams
  const busca = (p.busca ?? "").trim()
  const tipoId = p.tipo ?? ""

  const [{ linhas, disponivel }, { tipos }] = await Promise.all([
    listarAtendimentos({ busca, tipoId: tipoId || undefined }),
    listarTiposAtendimento(),
  ])

  const pag = lerPaginacao(p, 30)
  const { linhas: pagina, ...info } = paginar(linhas, pag)

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CabecalhoPagina titulo="Atendimentos">
          Registro de atendimentos do serviço de saúde
        </CabecalhoPagina>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/painel/saude/atendimentos/novo">
              <Plus />
              Novo atendimento
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/painel/saude">Voltar ao módulo</Link>
          </Button>
        </div>
      </div>

      {!disponivel && (
        <Alert variant="warning">
          <TriangleAlert />
          <AlertDescription>
            {/* Falta aplicar supabase/saude-atendimentos.sql. */}
            Os atendimentos de saúde ainda não estão ativados nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      <Alert>
        <Lock />
        <AlertDescription>
          Esta lista mostra apenas metadados. A busca cobre assistido, tipo,
          profissional e observação aberta — <strong>nunca o relatório
          clínico</strong>, que fica fora da pesquisa para não revelar conteúdo
          por dedução.
        </AlertDescription>
      </Alert>

      <form
        className="flex flex-wrap items-center gap-2"
        action="/painel/saude/atendimentos"
      >
        <Input
          type="search"
          name="busca"
          defaultValue={busca}
          placeholder="Assistido, profissional ou observação"
          className="w-72 max-w-full"
        />
        <SelectNativo name="tipo" defaultValue={tipoId} className="w-auto">
          <option value="">Todos os tipos</option>
          {tipos.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </SelectNativo>
        <Button type="submit" variant="outline" size="sm">
          Filtrar
        </Button>
        {(busca || tipoId) && (
          <Button variant="ghost" size="sm" asChild>
            <Link href="/painel/saude/atendimentos">Limpar</Link>
          </Button>
        )}
      </form>

      <Card>
        <CardContent>
          {pagina.length === 0 ? (
            <EstadoVazio>
              <ClipboardList className="mx-auto mb-2 size-5" />
              Nenhum atendimento encontrado.
            </EstadoVazio>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Data</TableHead>
                    <TableHead>Assistido</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Profissional</TableHead>
                    <TableHead>Observação aberta</TableHead>
                    <TableHead className="w-28">Relatório</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pagina.map((a) => (
                    <TableRow key={a.id}>
                      <TableCell className="whitespace-nowrap">
                        <Link
                          href={`/painel/saude/atendimentos/${a.id}`}
                          className="text-primary hover:underline"
                        >
                          {formatarData(a.data_atendimento)}
                        </Link>
                      </TableCell>
                      <TableCell className="font-medium">
                        <NomeFiliado id={a.assistidoFiliadoId} nome={a.assistidoNome} abre={podeAbrirCadastro(sessao.permissoes)} />
                        {!a.assistidoFiliadoId && (
                          <span className="text-muted-foreground ml-1 text-xs">
                            (não filiado)
                          </span>
                        )}
                      </TableCell>
                      <TableCell>{a.tipoNome ?? "—"}</TableCell>
                      <TableCell>{a.profissionalNome ? <PessoaNome nome={a.profissionalNome} fotoUrl={a.profissionalFotoUrl} /> : "—"}</TableCell>
                      <TableCell className="max-w-md">
                        <span className="line-clamp-1">
                          {a.observacao_aberta ?? "—"}
                        </span>
                      </TableCell>
                      <TableCell>
                        {a.temRelatorio ? (
                          <Badge variant="outline">
                            <Lock className="size-3" />
                            Há relatório
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground text-xs">
                            —
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <Paginacao {...info} porPagina={pag.porPagina} padrao={30} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  )
}
