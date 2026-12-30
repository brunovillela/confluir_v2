import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleCheck,
  Download,
  FileSignature,
  Filter,
  X,
} from "lucide-react"

import { Paginacao } from "@/components/paginacao"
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
import { anosDasHomologacoes, listarHomologacoes, type FiltrosHomologacao } from "@/lib/db/juridico"
import { listarFontesPagadoras } from "@/lib/db/fontes"
import { formatarCnpjCpf, formatarData } from "@/lib/formato"
import { formatarCpf } from "@/lib/cpf"
import { lerPaginacao } from "@/lib/paginacao"
import {
  FILTROS_FILIACAO,
  filtroFiliacaoValido,
  lerDirecao,
  lerOrdem,
  MOTIVOS_RESCISAO,
  motivoValido,
  ORDENS,
  type Direcao,
  type Ordem,
} from "@/lib/juridico-constantes"

import { NovaHomologacaoForm } from "./homologacao-forms"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Input } from "@/components/ui/input"
import { EstadoVazio } from "@/components/estado-vazio"
import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"
import { contarPropostas } from "@/lib/db/juridico-homologacao"
import { FILTROS_SITUACAO, filtroSituacaoValido, rotuloResultado } from "@/lib/juridico-homologacao"

export const metadata: Metadata = { title: "Homologações — Confluir" }

const PADRAO_POR_PAGINA = 30

type Params = Record<string, string | undefined>

export default async function HomologacoesPage({
  searchParams,
}: {
  searchParams: Promise<Params>
}) {
  const sessao = await requirePermissao("juridico_geral", [
    "juridico_gestao",
    "juridico_homologacoes",
  ])

  const p = await searchParams
  const salvas = Number(p.salvas) > 0 ? Number(p.salvas) : 0
  const ordem = lerOrdem(p.ordem)
  const direcao = lerDirecao(p.dir)
  const { pagina, porPagina } = lerPaginacao(p, PADRAO_POR_PAGINA)

  const filiacaoBruta = p.filiacao ?? ""
  const filtros: FiltrosHomologacao = {
    busca: (p.busca ?? "").trim(),
    ano: /^\d{4}$/.test(p.ano ?? "") ? p.ano : "",
    motivo: motivoValido(p.motivo ?? "") ? p.motivo : "",
    filiacao: filtroFiliacaoValido(filiacaoBruta) ? filiacaoBruta : "todos",
    fonteId: p.fonte ?? "",
    situacao: filtroSituacaoValido(p.situacao ?? "") ? p.situacao : "",
  }

  // Busca, ordenação e paginação no banco: a lista não para em 1.000.
  const [{ linhas, total, totalPaginas, pagina: paginaAtual, disponivel }, fontes, anos, propostas] = await Promise.all([
    listarHomologacoes({ filtros, ordem, dir: direcao, pagina: { pagina, porPagina } }),
    listarFontesPagadoras(),
    anosDasHomologacoes(),
    contarPropostas(),
  ])
  const fonteSelecionada = fontes.find((f) => f.id === filtros.fonteId)

  const temFiltro =
    Boolean(filtros.busca || filtros.ano || filtros.motivo || filtros.fonteId || filtros.situacao) ||
    filtros.filiacao !== "todos"

  // Preserva filtros ao ordenar; ordem/dir/página são recalculados.
  const efemeros = ["ordem", "dir", "pagina", "salvas"]
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(p)) {
    if (v && !efemeros.includes(k)) qs.set(k, v)
  }
  const linkOrdem = (chave: Ordem) => {
    const q = new URLSearchParams(qs)
    q.set("ordem", chave)
    q.set("dir", ordem === chave && direcao === "desc" ? "asc" : "desc")
    return `/painel/juridico/homologacoes?${q}`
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
          <CabecalhoPagina titulo="Homologações">
            {total.toLocaleString("pt-BR")}{" "}
            {total === 1 ? "rescisão homologada" : "rescisões homologadas"}
            {temFiltro ? " com os filtros atuais" : ""}
          </CabecalhoPagina>
          <Button variant="outline" asChild>
            <Link href={`/painel/juridico/homologacoes/exportar?${qsExport}`}>
              <Download />
              Exportar CSV
            </Link>
          </Button>
        </div>
      </div>

      {salvas > 0 && (
        <Alert variant="success">
          <CircleCheck />
          <AlertDescription>Homologação salva com sucesso.</AlertDescription>
        </Alert>
      )}

      {!disponivel && (
        <Alert variant="warning">
          <AlertDescription>
            {/* Falta supabase/juridico.sql. */}
            As homologações ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.
          </AlertDescription>
        </Alert>
      )}

      {propostas > 0 && (
        <Alert>
          <AlertDescription>
            {propostas === 1 ? "Uma homologação de filiado espera" : `${propostas} homologações de filiados esperam`} decisão da Filiação sobre o vínculo com a empresa, que
            continua aberto.{" "}
            {sessao.permissoes.filiacao_gestao === true && (
              <Link href="/painel/filiados/homologacoes" className="font-medium underline">
                Ver as propostas
              </Link>
            )}
          </AlertDescription>
        </Alert>
      )}

      <GrupoColapsavel
        titulo="Nova homologação"
        descricao="Registre uma rescisão homologada — de filiado ou não-filiado"
      >
        <NovaHomologacaoForm
          buscaFiliadoEndpoint="/painel/juridico/homologacoes/busca-filiado"
          fontes={fontes.map((f) => ({
            id: f.id,
            rotulo: nomeFonte(f),
          }))}
        />
      </GrupoColapsavel>

      <Card>
        <CardContent>
          <form className="grid gap-3" action="/painel/juridico/homologacoes">
            {porPagina !== PADRAO_POR_PAGINA && (
              <input type="hidden" name="porPagina" value={porPagina} />
            )}
            <input type="hidden" name="ordem" value={ordem} />
            <input type="hidden" name="dir" value={direcao} />
            {/* Fonte só é escolhida via link do hub — preservada em hidden. */}
            {filtros.fonteId && (
              <input type="hidden" name="fonte" value={filtros.fonteId} />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="search"
                name="busca"
                defaultValue={filtros.busca}
                placeholder="Trabalhador, CPF, empregador ou motivo…"
                className="max-w-52 truncate w-80 max-w-full"
              />
              <SelectNativo name="ano" defaultValue={filtros.ano} className="w-auto max-w-52 truncate">
                <option value="">Todos os anos</option>
                {anos.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo
                name="motivo"
                defaultValue={filtros.motivo}
                className="w-auto max-w-52 truncate"
              >
                <option value="">Todos os motivos</option>
                {MOTIVOS_RESCISAO.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo
                name="filiacao"
                defaultValue={filtros.filiacao}
                className="w-auto max-w-52 truncate"
              >
                {FILTROS_FILIACAO.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.rotulo}
                  </option>
                ))}
              </SelectNativo>
              <SelectNativo name="situacao" defaultValue={filtros.situacao} className="w-auto max-w-52 truncate" aria-label="Situação">
                <option value="">Todas as situações</option>
                {FILTROS_SITUACAO.map((f) => (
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
                  <Link href="/painel/juridico/homologacoes">
                    <X />
                    Limpar
                  </Link>
                </Button>
              )}
            </div>

            {fonteSelecionada && (
              <p className="text-muted-foreground text-xs">
                Filtrando pelo empregador{" "}
                <strong>{nomeFonte(fonteSelecionada)}</strong>.{" "}
                <Link
                  href="/painel/juridico/homologacoes"
                  className="underline"
                >
                  Remover
                </Link>
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {linhas.length === 0 ? (
            <EstadoVazio>
              <FileSignature className="mx-auto mb-2 size-5" />
              Nenhuma homologação encontrada com estes filtros.
            </EstadoVazio>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <Coluna chave="data" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <Coluna chave="trabalhador" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <TableHead>CPF</TableHead>
                      <Coluna chave="empregador" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <Coluna chave="motivo" ordem={ordem} dir={direcao} href={linkOrdem} />
                      <TableHead>Vínculo</TableHead>
                      <TableHead>Resultado</TableHead>
                      <TableHead>Parecer</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {linhas.map((h) => (
                      <TableRow key={h.id}>
                        <TableCell className="whitespace-nowrap tabular-nums">
                          <Link
                            href={`/painel/juridico/homologacoes/${h.id}`}
                            className="text-primary font-medium hover:underline"
                          >
                            {formatarData(h.data)}
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-56">
                          <span className="line-clamp-1">
                            {h.trabalhador ? <NomeFiliado id={h.filiado_id} nome={h.trabalhador} abre={podeAbrirCadastro(sessao.permissoes)} /> : (
                              <span className="text-muted-foreground italic">
                                não informado
                              </span>
                            )}
                          </span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap font-mono text-xs">
                          {h.cpf ? formatarCpf(h.cpf) : "—"}
                        </TableCell>
                        <TableCell className="max-w-56">
                          <span className="line-clamp-1">
                            {h.empregador ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell className="max-w-52">
                          <span className="line-clamp-1 text-sm">
                            {h.motivo ?? "—"}
                          </span>
                        </TableCell>
                        <TableCell>
                          {h.filiado ? (
                            <Badge variant="secondary">Filiado</Badge>
                          ) : (
                            <Badge variant="outline">Não-filiado</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {h.resultado ? (
                            <Badge variant={h.resultado === "homologada" ? "secondary" : "outline"}>{rotuloResultado(h.resultado)}</Badge>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {h.parecer_url ? (
                            <Badge variant="secondary">Sim</Badge>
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

function nomeFonte(f: {
  nome_fantasia: string | null
  nome_razao: string | null
  cnpj_cpf: string | null
}): string {
  const nome = f.nome_fantasia ?? f.nome_razao ?? "(sem nome)"
  return f.cnpj_cpf ? `${nome} — ${formatarCnpjCpf(f.cnpj_cpf)}` : nome
}

function Coluna({
  chave,
  ordem,
  dir,
  href,
}: {
  chave: Ordem
  ordem: Ordem
  dir: Direcao
  href: (c: Ordem) => string
}) {
  const ativa = ordem === chave
  const rotulo = ORDENS.find((o) => o.valor === chave)?.rotulo ?? chave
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
