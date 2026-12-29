import type { Metadata } from "next"
import Link from "next/link"
import { ArrowLeft, Download, Filter, Plus, Send, X } from "lucide-react"

import { CabecalhoPagina } from "@/components/cabecalho-pagina"
import { EstadoVazio } from "@/components/estado-vazio"
import { GRADE_INDICADORES, TileIndicador } from "@/components/graficos/tile"
import { GrupoColapsavel } from "@/components/grupo-colapsavel"
import { NomeFiliado, podeAbrirCadastro } from "@/components/nome-filiado"
import { Paginacao } from "@/components/paginacao"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { SelectNativo } from "@/components/ui/select-nativo"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { requirePermissao } from "@/lib/auth"
import { hojeSP } from "@/lib/db/comum"
import { listarEncaminhamentos, resumoEncaminhamentos } from "@/lib/db/juridico-encaminhamentos"
import { formatarData } from "@/lib/formato"
import { FILTROS_ENCAMINHAMENTO, filtroEncaminhamentoValido, rotuloDesfecho, rotuloTipoPessoa, situacaoExibida } from "@/lib/juridico-encaminhamento"
import { lerPaginacao } from "@/lib/paginacao"

export const metadata: Metadata = { title: "Encaminhamentos — Confluir" }

const PADRAO_POR_PAGINA = 30
const BASE = "/painel/juridico/encaminhamentos"

export default async function EncaminhamentosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sessao = await requirePermissao("juridico_geral", ["juridico_gestao", "juridico_homologacoes"])
  const p = await searchParams
  const { pagina, porPagina } = lerPaginacao(p, PADRAO_POR_PAGINA)
  const filtros = {
    busca: (p.busca ?? "").trim(),
    situacao: filtroEncaminhamentoValido(p.situacao ?? "") ? p.situacao : "",
    escritorioId: p.escritorio ?? "",
    empregadorId: p.empregador ?? "",
    filiadoId: p.filiado ?? "",
  }
  const [lista, resumo] = await Promise.all([listarEncaminhamentos(filtros, { pagina, porPagina }), resumoEncaminhamentos()])
  const hoje = hojeSP()
  const temFiltro = Object.values(filtros).some(Boolean)
  const abreCadastro = podeAbrirCadastro(sessao.permissoes)
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries({ busca: filtros.busca, situacao: filtros.situacao, escritorio: filtros.escritorioId, empregador: filtros.empregadorId, filiado: filtros.filiadoId })) {
    if (v) qs.set(k, v)
  }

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
          <CabecalhoPagina titulo="Encaminhamentos">Pessoas enviadas a escritórios de advocacia, da autorização ao resultado</CabecalhoPagina>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" asChild>
              <Link href={`${BASE}/exportar?${qs}`} prefetch={false}>
                <Download />
                Exportar CSV
              </Link>
            </Button>
            {lista.disponivel && (
              <Button asChild>
                <Link href={`${BASE}/novo`}>
                  <Plus />
                  Novo encaminhamento
                </Link>
              </Button>
            )}
          </div>
        </div>
      </div>

      {!lista.disponivel && (
        <Alert variant="warning">
          <AlertDescription>Os encaminhamentos ainda não estão ativados nesta instalação. Avise o suporte do Confluir.</AlertDescription>
        </Alert>
      )}

      {resumo && resumo.total > 0 && (
        <>
          <div className={GRADE_INDICADORES}>
            <TileIndicador rotulo="Falta autorização" valor={resumo.sem_autorizacao} href={`${BASE}?situacao=sem_autorizacao`} />
            <TileIndicador rotulo="Prontos para enviar" valor={resumo.a_enviar} href={`${BASE}?situacao=a_enviar`} />
            <TileIndicador rotulo="Com o escritório" valor={resumo.em_curso} />
            <TileIndicador rotulo="Retorno a cobrar" valor={resumo.sem_retorno} href={`${BASE}?situacao=sem_retorno`} />
          </div>
          {resumo.por_escritorio.length + resumo.por_empregador.length > 0 && (
            <GrupoColapsavel titulo="Por escritório e por empregador" descricao="Os dez com mais encaminhamentos">
              <div className="grid gap-6 lg:grid-cols-2">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Escritório</TableHead>
                        <TableHead className="text-right">Enviados</TableHead>
                        <TableHead className="text-right">Em aberto</TableHead>
                        <TableHead className="text-right">Concluídos</TableHead>
                        <TableHead className="text-right">Acordo ou êxito</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {resumo.por_escritorio.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell>
                            <Link href={`${BASE}?escritorio=${e.id}`} className="hover:underline">
                              {e.nome ?? "(sem nome)"}
                            </Link>
                          </TableCell>
                          {[e.total, e.abertos, e.concluidos, e.favoraveis].map((n, i) => (
                            <TableCell key={i} className="text-right tabular-nums">
                              {n}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Empregador</TableHead>
                        <TableHead className="text-right">Encaminhamentos</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {resumo.por_empregador.map((e) => (
                        <TableRow key={e.id}>
                          <TableCell>
                            <Link href={`${BASE}?empregador=${e.id}`} className="hover:underline">
                              {e.nome ?? "(sem nome)"}
                            </Link>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{e.total}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </GrupoColapsavel>
          )}
        </>
      )}

      <Card>
        <CardContent>
          <form action={BASE} className="flex flex-wrap items-center gap-2">
            {porPagina !== PADRAO_POR_PAGINA && <input type="hidden" name="porPagina" value={porPagina} />}
            {filtros.escritorioId && <input type="hidden" name="escritorio" value={filtros.escritorioId} />}
            {filtros.empregadorId && <input type="hidden" name="empregador" value={filtros.empregadorId} />}
            {filtros.filiadoId && <input type="hidden" name="filiado" value={filtros.filiadoId} />}
            <Input type="search" name="busca" aria-label="Buscar" defaultValue={filtros.busca} placeholder="Nome, CPF, assunto, escritório…" className="w-72 max-w-full" />
            <SelectNativo name="situacao" aria-label="Situação" defaultValue={filtros.situacao} className="w-auto max-w-52">
              <option value="">Todas as situações</option>
              {FILTROS_ENCAMINHAMENTO.map((f) => (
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
                <Link href={BASE}>
                  <X />
                  Limpar
                </Link>
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent>
          {lista.linhas.length === 0 ? (
            <EstadoVazio>
              <Send className="mx-auto mb-2 size-5" />
              {temFiltro ? "Nenhum encaminhamento com estes filtros." : "Nenhum encaminhamento registrado ainda."}
            </EstadoVazio>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Assunto</TableHead>
                      <TableHead>Pessoa</TableHead>
                      <TableHead>Escritório</TableHead>
                      <TableHead>Aberto em</TableHead>
                      <TableHead>Cobrar em</TableHead>
                      <TableHead>Situação</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lista.linhas.map((e) => {
                      const s = situacaoExibida(e, hoje)
                      return (
                        <TableRow key={e.id}>
                          <TableCell className="max-w-64 min-w-44">
                            <Link href={`${BASE}/${e.id}`} className="text-primary line-clamp-1 font-medium hover:underline">
                              {e.assunto}
                            </Link>
                            {e.empregador && <span className="text-muted-foreground line-clamp-1 text-xs">{e.empregador}</span>}
                          </TableCell>
                          <TableCell className="max-w-56 min-w-40">
                            <span className="line-clamp-1 text-sm">
                              {e.pessoa_tipo === "filiado" ? <NomeFiliado id={e.filiado_id} nome={e.nome} vazio="(sem nome)" abre={abreCadastro} /> : e.nome}
                            </span>
                            <span className="text-muted-foreground text-xs">{rotuloTipoPessoa(e.pessoa_tipo)}</span>
                          </TableCell>
                          <TableCell className="max-w-52 min-w-36">
                            <span className="line-clamp-1 text-sm">{e.escritorio ?? "A escolher"}</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap tabular-nums">{formatarData(e.created_at)}</TableCell>
                          <TableCell className="whitespace-nowrap tabular-nums">{e.cobrar_retorno_em ? formatarData(e.cobrar_retorno_em) : "—"}</TableCell>
                          <TableCell>
                            <Badge variant={s.tom}>{s.rotulo}</Badge>
                            {e.desfecho && <span className="text-muted-foreground block text-xs">{rotuloDesfecho(e.desfecho)}</span>}
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </div>
              <Paginacao total={lista.total} pagina={lista.pagina} totalPaginas={lista.totalPaginas} porPagina={porPagina} padrao={PADRAO_POR_PAGINA} />
            </>
          )}
        </CardContent>
      </Card>
    </>
  )
}
