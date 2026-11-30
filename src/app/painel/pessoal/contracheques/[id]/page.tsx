import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft, ExternalLink, FileUp, Pencil } from "lucide-react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { RotuloTrilha } from "@/components/layout/trilha-rotulos"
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
import { LiberacaoEmMassa, MarcarLinha, MarcarTodos } from "@/components/liberacao-em-massa"
import { Paginacao } from "@/components/paginacao"
import { requirePermissao } from "@/lib/auth"
import {
  buscarRemessaContracheques,
  contrachequesDaRemessa,
  funcionariosParaSelecao,
  listarRemessasContracheques,
  naturezaRemessaContracheques,
  urlArquivoPessoal,
} from "@/lib/db/pessoal"
import {
  dadosBancariosDosFuncionarios,
  obterConfigContracheques,
  ordensDosContracheques,
} from "@/lib/db/contracheques-ordens"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { podeAcessar } from "@/lib/permissoes"
import { lerPaginacao, paginar } from "@/lib/paginacao"
import { recorteDaLista, urlNaLista } from "@/lib/lista-estado"
import { LembrarLista } from "@/components/voltar-lista"

import { RemessaContrachequesForm } from "../remessa-form"
import { excluirRemessaContracheques, liberacaoEmMassaContracheques, transferirContracheque } from "../actions"
import { ExcluirRemessaVazia, TransferirParaRemessa } from "@/components/pessoal/remessa-acoes"
import { AcoesContracheque, NovoContrachequeForm } from "./contracheque-itens"

export const metadata: Metadata = { title: "Remessa de contracheques — Confluir" }

export default async function RemessaContrachequesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    salvo?: string
    editar?: string
    /** Nome da remessa para onde um contracheque foi transferido. */
    transferido?: string
    pagina?: string
    porPagina?: string
  }>
}) {
  const sessao = await requirePermissao("pessoal_gestao", ["pessoal_contracheque"])
  const gestao = podeAcessar(sessao.permissoes, "pessoal_gestao")
  const veOrdens = podeAcessar(sessao.permissoes, "financeiro_pagamento", ["financeiro_leitura"])

  const { id } = await params
  const paramsBusca = await searchParams
  const { salvo, editar } = paramsBusca
  const [remessa, itens, funcionarios, config] = await Promise.all([
    buscarRemessaContracheques(id),
    contrachequesDaRemessa(id),
    funcionariosParaSelecao({ comDesligadosRecentes: true }),
    obterConfigContracheques(),
  ])
  if (!remessa) notFound()
  const ordens = await ordensDosContracheques(
    itens.map((i) => i.ordem_pagamento_id).filter((v): v is string => Boolean(v))
  )
  const totalLiquido = itens.reduce((s, i) => s + (Number(i.valor_liquido) || 0), 0)

  // Página concorrida (cabeçalho + formulário): 10 itens por página.
  const paginacao = lerPaginacao(paramsBusca, 10)
  const paginaAtual = paginar(itens, paginacao)

  const urls = new Map<string, string | null>()
  for (const i of paginaAtual.linhas) {
    urls.set(i.id, await urlArquivoPessoal(i.arquivo))
  }

  // Funcionários ainda sem contracheque nesta remessa.
  const jaTem = new Set(itens.map((i) => i.funcionario_id))
  const disponiveis = funcionarios.filter((f) => !jaTem.has(f.usuarioId))
  const contas = await dadosBancariosDosFuncionarios(disponiveis.map((f) => f.usuarioId))

  // Remessa finalizada: sem inclusão, edição ou exclusão de contracheques.
  const bloqueada = remessa.finalizada === true
  // Transferir: só entre remessas abertas (esta e o destino).
  const destinos = bloqueada
    ? []
    : (await listarRemessasContracheques())
        .filter((r) => r.id !== id && r.finalizada !== true)
        .map((r) => ({ id: r.id, nome: r.nome_remessa ?? "(sem nome)" }))

  return (
    <>
      <RotuloTrilha valores={{ [id]: remessa.nome_remessa ?? "Remessa" }} />
      {/* O voltar do contracheque reabre a remessa na mesma página da lista. */}
      <LembrarLista chave={`contracheques-remessa:${id}`} url={urlNaLista(`/painel/pessoal/contracheques/${id}`, recorteDaLista(paramsBusca))} />
      <div>
        <Button variant="ghost" size="sm" asChild className="-ml-2 mb-3">
          <Link href="/painel/pessoal/contracheques">
            <ArrowLeft />
            Remessas de contracheques
          </Link>
        </Button>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight">
                {remessa.nome_remessa ?? "(sem nome)"}
              </h1>
              <Badge variant="outline" className="text-muted-foreground">
                {naturezaRemessaContracheques(remessa)}
              </Badge>
              {remessa.finalizada === true ? (
                <Badge variant="outline" className="text-muted-foreground">
                  Finalizada
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="border-success/40 text-success-fg"
                >
                  Aberta
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground mt-1 text-xs">
              {itens.length} contracheque{itens.length === 1 ? "" : "s"}
              {totalLiquido > 0 && ` · ${formatarMoeda(totalLiquido)} líquido`}
              {remessa.data_pagamento && ` · pagamento em ${formatarData(remessa.data_pagamento)}`}
              {remessa.liberada_automaticamente_em
                ? ` · liberada automaticamente em ${formatarData(remessa.liberada_automaticamente_em)}`
                : remessa.liberar_em && ` · liberação automática em ${formatarData(remessa.liberar_em)}`}{" "}
              · criada
              em {formatarData(remessa.created_at)}
            </p>
          </div>
          {editar !== "1" && (
            <div className="flex flex-wrap gap-2">
              {!bloqueada && (
                <Button variant="outline" asChild>
                  <Link href={`/painel/pessoal/contracheques/${id}/importar`}>
                    <FileUp />
                    Importar folha
                  </Link>
                </Button>
              )}
              <Button variant="outline" asChild>
                <Link href={`/painel/pessoal/contracheques/${id}?editar=1`}>
                  <Pencil />
                  Editar remessa
                </Link>
              </Button>
              {itens.length === 0 && <ExcluirRemessaVazia acao={excluirRemessaContracheques} id={id} />}
            </div>
          )}
        </div>
      </div>

      {salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>Remessa salva com sucesso.</AlertDescription>
        </Alert>
      )}

      {editar === "1" ? (
        <RemessaContrachequesForm remessa={remessa} comDataPagamento={config.disponivel} />
      ) : (
        <>
          <Card id="registros" className="scroll-mt-20">
            <CardHeader>
              <CardTitle className="text-base">Contracheques da remessa</CardTitle>
              <CardDescription>
                Contracheques liberados ficam visíveis ao funcionário.
                {config.gerarOrdem
                  ? " Cada contracheque registrado gera uma ordem de pagamento em favor do funcionário, com o PDF como comprovante da despesa."
                  : ""}
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              {/* Junto da lista: a tela volta aqui (âncora), não ao topo. */}
              {paramsBusca.transferido && (
                <Alert className="border-success/40 text-success-fg">
                  <AlertDescription>Contracheque transferido para {paramsBusca.transferido}.</AlertDescription>
                </Alert>
              )}
              {!bloqueada && itens.length > 0 && (
                <LiberacaoEmMassa
                  formId="massa-contracheques"
                  acao={liberacaoEmMassaContracheques}
                  remessaId={id}
                  bloqueados={itens.filter((i) => i.liberado !== true).length}
                  liberados={itens.filter((i) => i.liberado === true).length}
                  rotulo="contracheque(s)"
                />
              )}
              <div className="overflow-hidden rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      {!bloqueada && (
                        <TableHead className="w-8">
                          <MarcarTodos formId="massa-contracheques" />
                        </TableHead>
                      )}
                      <TableHead>Funcionário</TableHead>
                      <TableHead>Arquivo</TableHead>
                      <TableHead className="text-right">Líquido</TableHead>
                      <TableHead>Ordem de pagamento</TableHead>
                      <TableHead>Situação</TableHead>
                      <TableHead className="text-right">Ações</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paginaAtual.total === 0 && (
                      <TableRow>
                        <TableCell
                          colSpan={bloqueada ? 6 : 7}
                          className="text-muted-foreground h-20 text-center text-sm"
                        >
                          Nenhum contracheque nesta remessa.
                        </TableCell>
                      </TableRow>
                    )}
                    {paginaAtual.linhas.map((i) => (
                      <TableRow key={i.id} id={`registro-${i.id}`} className="scroll-mt-20">
                        {!bloqueada && (
                          <TableCell>
                            <MarcarLinha formId="massa-contracheques" id={i.id} rotulo={i.funcionarioNome ?? "contracheque"} />
                          </TableCell>
                        )}
                        <TableCell className="max-w-64 truncate font-medium">
                          {i.funcionario_id ? (
                            <Link
                              href={`/painel/pessoal/contracheques/funcionario/${i.funcionario_id}/${i.id}?de=remessa`}
                              className="hover:underline"
                            >
                              {i.funcionarioNome ?? "(sem nome)"}
                            </Link>
                          ) : (
                            (i.funcionarioNome ?? "(sem funcionário)")
                          )}
                        </TableCell>
                        <TableCell>
                          {urls.get(i.id) ? (
                            <a
                              href={urls.get(i.id)!}
                              target="_blank"
                              rel="noreferrer"
                              className="text-foreground inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                            >
                              Abrir <ExternalLink className="size-3" />
                            </a>
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right whitespace-nowrap tabular-nums">
                          {i.valor_liquido != null ? formatarMoeda(Number(i.valor_liquido)) : "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {i.ordem_pagamento_id ? (
                            veOrdens ? (
                              <Link
                                href={`/painel/financeiro/ordens/${i.ordem_pagamento_id}`}
                                className="inline-flex items-center gap-1 text-xs underline-offset-4 hover:underline"
                              >
                                {ordens.get(i.ordem_pagamento_id)?.codigo ?? "Abrir"}
                                <Badge variant="outline" className="text-muted-foreground">
                                  {ordens.get(i.ordem_pagamento_id)?.situacao ?? "—"}
                                </Badge>
                              </Link>
                            ) : (
                              <Badge variant="outline" className="text-muted-foreground">
                                {ordens.get(i.ordem_pagamento_id)?.situacao ?? "gerada"}
                              </Badge>
                            )
                          ) : (
                            <span className="text-muted-foreground text-xs">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          {i.liberado === true ? (
                            <Badge
                              variant="outline"
                              className="border-success/40 text-success-fg"
                            >
                              Liberado
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              Bloqueado
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          {bloqueada ? (
                            <span className="text-muted-foreground block text-right text-xs">
                              —
                            </span>
                          ) : (
                            <AcoesContracheque
                              id={i.id}
                              remessaId={id}
                              liberado={i.liberado === true}
                              podeGerarOrdem={
                                config.disponivel && !i.ordem_pagamento_id && Boolean(i.arquivo) && !/^(https?:)?\/\//.test(i.arquivo ?? "")
                              }
                              valorLiquido={i.valor_liquido != null ? Number(i.valor_liquido) : null}
                            />
                          )}
                          {!bloqueada && destinos.length > 0 && (
                            <div className="mt-1 flex justify-end">
                              <TransferirParaRemessa
                                acao={transferirContracheque}
                                id={i.id}
                                remessaId={id}
                                destinos={destinos}
                                funcionario={i.funcionarioNome}
                                aviso="O PDF, o líquido, a liberação e a ordem de pagamento vão junto."
                              />
                            </div>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <Paginacao
                total={paginaAtual.total}
                pagina={paginaAtual.pagina}
                totalPaginas={paginaAtual.totalPaginas}
                porPagina={paginacao.porPagina}
                padrao={10}
              />

              {bloqueada ? (
                <Alert>
                  <AlertDescription>
                    Remessa finalizada — inclusão, edição e exclusão de
                    contracheques estão bloqueadas. Para mexer nos itens, reabra
                    a remessa em “Editar remessa”.
                  </AlertDescription>
                </Alert>
              ) : (
                <div className="border-t pt-4">
                  <p className="mb-2 text-sm font-medium">
                    Adicionar contracheque
                  </p>
                  {config.disponivel && !config.gerarOrdem && gestao && (
                    <p className="text-muted-foreground mb-2 text-xs">
                      A geração de ordens de pagamento está desligada —{" "}
                      <Link href="/painel/pessoal/contracheques/configuracao" className="underline underline-offset-4">
                        ligue na configuração
                      </Link>
                      .
                    </p>
                  )}
                  {config.gerarOrdem && !config.centroCustoId && (
                    <Alert variant="warning" className="mb-3">
                      <AlertDescription>
                        Antes de registrar, defina o centro de custo da folha em{" "}
                        <Link href="/painel/pessoal/contracheques/configuracao" className="underline underline-offset-4">
                          Contracheques → Configuração
                        </Link>{" "}
                        — cada contracheque gera uma ordem de pagamento com ele.
                      </AlertDescription>
                    </Alert>
                  )}
                  {config.gerarOrdem && !remessa.data_pagamento && (
                    <p className="text-warning-fg mb-2 text-xs">
                      A remessa não tem data de pagamento: as ordens sairão sem vencimento. Informe em
                      “Editar remessa”.
                    </p>
                  )}
                  <NovoContrachequeForm
                    remessaId={id}
                    funcionarios={disponiveis.map((f) => {
                      const c = contas.get(f.usuarioId)
                      return { ...f, semConta: !c || (!c.conta && !c.pix) }
                    })}
                    pedirValor={config.disponivel}
                    gerarOrdem={config.gerarOrdem}
                  />
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </>
  )
}
