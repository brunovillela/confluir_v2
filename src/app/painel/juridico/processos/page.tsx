import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleCheck,
  Download,
  Filter,
  Gavel,
  X,
} from "lucide-react"

import { Paginacao } from "@/components/paginacao"
import { PessoaNome } from "@/components/pessoa-nome"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { listarFornecedores } from "@/lib/db/compras"
import { fotosDosUsuarios } from "@/lib/db/fotos-usuarios"
import { listarProcessos, type FiltrosProcesso } from "@/lib/db/juridico"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { resumoAcompanhamento } from "@/lib/db/juridico-acompanhamento"
import { listarUsuariosAtivos } from "@/lib/db/veiculos"
import { formatarData } from "@/lib/formato"
import { lerPaginacao } from "@/lib/paginacao"
import {
  FILTROS_ANDAMENTO,
  FILTROS_NATUREZA,
  filtroAndamentoValido,
  filtroNaturezaValido,
  lerDirecao,
  lerOrdemProcesso,
  ORDENS_PROCESSO,
  ROTULO_TIPO_EVENTO,
  STATUS_PROCESSO,
  statusProcessoValido,
  TIPOS_PROCESSO,
  tipoProcessoValido,
  type Direcao,
  type OrdemProcesso,
} from "@/lib/juridico-constantes"

import { NovoProcessoForm } from "./processo-forms"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Input } from "@/components/ui/input"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"

export const metadata: Metadata = { title: "Processos — Confluir" }

const PADRAO_POR_PAGINA = 30

type Params = Record<string, string | undefined>

export default async function ProcessosPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const sessao = await requirePermissao("juridico_geral", [
    "juridico_gestao",
    "juridico_homologacoes",
  ])

  const p = await searchParams
  const salvos = Number(p.salvos) > 0 ? Number(p.salvos) : 0
  const ordem = lerOrdemProcesso(p.ordem)
  const direcao = lerDirecao(p.dir)
  const { pagina, porPagina } = lerPaginacao(p, PADRAO_POR_PAGINA)

  const andamentoBruto = p.andamento ?? ""
  const naturezaBruta = p.natureza ?? ""
  const filtros: FiltrosProcesso = {
    busca: (p.busca ?? "").trim(),
    tipo: tipoProcessoValido(p.tipo ?? "") ? p.tipo : "",
    status: statusProcessoValido(p.status ?? "") ? p.status : "",
    andamento: filtroAndamentoValido(andamentoBruto) ? andamentoBruto : "todos",
    natureza: filtroNaturezaValido(naturezaBruta) ? naturezaBruta : "todas",
    filiadoId: p.filiado ?? "",
  }

  const [{ linhas, total, totalPaginas, pagina: paginaAtual, disponivel }, responsaveis, fornecedores, fontes, resumo] =
    await Promise.all([
      // Busca, ordenação e paginação no banco: a lista não para em 1.000.
      listarProcessos({ filtros, ordem, dir: direcao, pagina: { pagina, porPagina } }),
      listarUsuariosAtivos(),
      listarFornecedores(),
      listarFontesPagadoras(),
      resumoAcompanhamento(),
    ])
  const escritorios = fornecedores.map((f) => ({
    id: f.id,
    nome: f.nome,
    cnpj_cpf: f.cnpj_cpf,
    razao: f.nome_razao ?? null,
    bloqueado: f.bloqueado,
  }))

  const fotos = await fotosDosUsuarios(linhas.map((pr) => pr.responsavel_id))

  const temFiltro =
    Boolean(filtros.busca || filtros.tipo || filtros.status || filtros.filiadoId) ||
    filtros.andamento !== "todos" ||
    filtros.natureza !== "todas"

  const efemeros = ["ordem", "dir", "pagina", "salvos"]
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) {
    if (v && !efemeros.includes(k)) qs.set(k, v)
  }
  const linkOrdem = (chave: OrdemProcesso) => {
    const q = new URLSearchParams(qs)
    q.set("ordem", chave)
    q.set("dir", ordem === chave && direcao === "desc" ? "asc" : "desc")
    return `/painel/juridico/processos?${q}`
  }
  const qsExport = new URLSearchParams(qs)
  qsExport.set("ordem", ordem)
  qsExport.set("dir", direcao)

  return (
    <>
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-2">
          <Link href="/painel/juridico">
            <ArrowLeft />
            Jurídico
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CabecalhoPagina titulo="Processos">
            {total.toLocaleString("pt-BR")}{" "}
            {total === 1 ? "processo" : "processos"}
            {temFiltro ? " com os filtros atuais" : ""}
          </CabecalhoPagina>
          <Button variant="outline" asChild>
            <Link href={`/painel/juridico/processos/exportar?${qsExport}`}>
              <Download />
              Exportar CSV
            </Link>
          </Button>
        </div>
      </div>

      {salvos > 0 && (
        <Alert variant="success">
          <CircleCheck />
          <AlertDescription>Processo salvo com sucesso.</AlertDescription>
        </Alert>
      )}

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta supabase/juridico-processos.sql. */}
            Os processos ainda não estão ativados nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      <GrupoColapsavel
        titulo="Novo processo"
        descricao="Cadastre uma ação judicial acompanhada pelo sindicato"
      >
        <NovoProcessoForm
          buscaFiliadoEndpoint="/painel/juridico/processos/busca-filiado"
          responsaveis={responsaveis.map((u) => ({ id: u.id, nome: u.nome }))}
          escritorios={escritorios}
          empregadores={fontes.map((f) => ({ id: f.id, rotulo: f.nome_fantasia ?? f.nome_razao ?? "(sem nome)" }))}
        />
      </GrupoColapsavel>

      {resumo.compromissos.length + resumo.publicacoes.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardContent className="grid content-start gap-3">
              <p className="text-sm font-medium">Audiências e prazos (30 dias)</p>
              {resumo.compromissos.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhum em aberto.</p>
              ) : (
                <ul className="grid gap-2">
                  {resumo.compromissos.map((c) => (
                    <li key={c.id} className="text-sm">
                      <Link href={`/painel/juridico/processos/${c.processoId}`} className="font-medium hover:underline">
                        {c.titulo}
                      </Link>
                      <span className="text-muted-foreground block text-xs tabular-nums">
                        {ROTULO_TIPO_EVENTO[c.tipo]} · {formatarData(c.data)}
                        {c.hora && ` às ${c.hora.slice(0, 5)}`} · {c.numero}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="grid content-start gap-3">
              <p className="text-sm font-medium">Publicações dos últimos 7 dias</p>
              {resumo.publicacoes.length === 0 ? (
                <p className="text-muted-foreground text-sm">Nenhuma.</p>
              ) : (
                <ul className="grid gap-2">
                  {resumo.publicacoes.map((x) => (
                    <li key={x.id} className="text-sm">
                      <Link href={`/painel/juridico/processos/${x.processoId}`} className="font-medium hover:underline">
                        {x.tipo ?? "Comunicação do tribunal"}
                      </Link>
                      <span className="text-muted-foreground block text-xs tabular-nums">
                        {formatarData(x.data)} · {x.numero}
                        {x.orgao && ` · ${x.orgao}`}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Card>
        <CardContent>
          <form className="grid gap-3" action="/painel/juridico/processos">
            {porPagina !== PADRAO_POR_PAGINA && (
              <input type="hidden" name="porPagina" value={porPagina} />
            )}
            <input type="hidden" name="ordem" value={ordem} />
            <input type="hidden" name="dir" value={direcao} />
            {filtros.filiadoId && (
              <input type="hidden" name="filiado" value={filtros.filiadoId} />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                name="busca"
                defaultValue={filtros.busca}
                placeholder="Número, filiado, parte, responsável…"
                className="max-w-52 truncate w-80 max-w-full"
              />
              <SelectNativo name="tipo" defaultValue={filtros.tipo} className="w-auto max-w-52 truncate">
                <option value="">Todas as áreas</option>
                {TIPOS_PROCESSO.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo name="status" defaultValue={filtros.status} className="w-auto max-w-52 truncate">
                <option value="">Todos os status</option>
                {STATUS_PROCESSO.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo
                name="andamento"
                defaultValue={filtros.andamento}
                className="w-auto max-w-52 truncate"
              >
                {FILTROS_ANDAMENTO.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.rotulo}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo
                name="natureza"
                defaultValue={filtros.natureza}
                className="w-auto max-w-52 truncate"
              >
                {FILTROS_NATUREZA.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.rotulo}
                  </option>
                ))}
              </SelectNativo>

              <Button type="submit" variant="outline" size="sm">
                <Filter />
                Filtrar
              </Button>
              {temFiltro && (
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/painel/juridico/processos">
                    <X />
                    Limpar
                  </Link>
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {linhas.length === 0 ? (
            <EstadoVazio>
              <Gavel className="mx-auto mb-2 size-5" />
              Nenhum processo encontrado com estes filtros.
            </EstadoVazio>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Coluna chave="numero" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <Coluna chave="data" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <Coluna chave="tipo" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <TableHead>Natureza</TableHead>
                      <TableHead>Filiados</TableHead>
                      <TableHead>Responsável</TableHead>
                      <Coluna chave="status" ordem={ordem} dir={direcao} href={linkOrdem} />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linhas.map((pr) => (
                      <TableRow key={pr.id}>
                        <TableCell className="min-w-48 max-w-64">
                          <Link
                            href={`/painel/juridico/processos/${pr.id}`}
                            className="text-primary font-medium tabular-nums hover:underline"
                          >
                            <span className="line-clamp-1">
                              {pr.numero_processo ?? "(sem número)"}
                            </span>
                          </Link>
                          {pr.empregador && (
                            <span className="text-muted-foreground line-clamp-1 text-xs">{pr.empregador}</span>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          {formatarData(pr.data_abertura)}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm">
                          {pr.tipo ?? "—"}
                        </TableCell>
                        <TableCell>
                          <Badge variant={pr.coletivo ? "secondary" : "outline"}>
                            {pr.coletivo ? "Coletivo" : "Individual"}
                          </Badge>
                        </TableCell>
                        <TableCell className="min-w-28 max-w-56">
                          {pr.filiados.length === 0 ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <span className="line-clamp-1 text-sm">
                              <NomeFiliado id={pr.filiados[0].id} nome={pr.filiados[0].nome} vazio="(sem nome)" abre={podeAbrirCadastro(sessao.permissoes)} />
                              {pr.filiados.length > 1 && (
                                <span className="text-muted-foreground">
                                  {" "}
                                  +{pr.filiados.length - 1}
                                </span>
                              )}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="min-w-44 max-w-56">
                          {pr.responsavel ? (
                            <PessoaNome
                              nome={pr.responsavel}
                              fotoUrl={pr.responsavel_id ? fotos.get(pr.responsavel_id) : null}
                              className="text-sm"
                            />
                          ) : (
                            <span className="text-sm">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={pr.finalizado ? "outline" : "secondary"}
                          >
                            {pr.status_processo ??
                              (pr.finalizado ? "Finalizado" : "Em andamento")}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <Paginacao
                total={total}
                pagina={paginaAtual}
                totalPaginas={totalPaginas}
                porPagina={porPagina}
                padrao={PADRAO_POR_PAGINA}
              />
            </>
          )}
        </CardContent>
      </Card>
    </>
  )
}

function Coluna({
  chave,
  ordem,
  dir,
  href,
}: {
  chave: OrdemProcesso
  ordem: OrdemProcesso
  dir: Direcao
  href: (c: OrdemProcesso) => string
}) {
  const ativa = ordem === chave
  const rotulo = ORDENS_PROCESSO.find((o) => o.valor === chave)?.rotulo ?? chave
  return (
    <TableHead>
      <Link scroll={false}
        href={href(chave)}
        className="hover:text-foreground inline-flex items-center gap-1 whitespace-nowrap"
        aria-sort={ativa ? (dir === "asc" ? "ascending" : "descending") : "none"}
      >
        {rotulo}
        {ativa &&
          (dir === "asc" ? (
            <ArrowUp className="size-3.5" />
          ) : (
            <ArrowDown className="size-3.5" />
          ))}
      </Link>
    </TableHead>
  )
}
