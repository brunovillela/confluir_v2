import type { Metadata } from "next"
import Link from "next/link"
import { notFound } from "next/navigation"
import { AlertTriangle, ArrowLeft, FileText, List, Merge, Pencil, Plus } from "lucide-react"

import { VoltarLista } from "@/components/voltar-lista"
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
import { SituacaoBadge } from "@/app/painel/financeiro/situacao-badge"
import { requirePermissao } from "@/lib/auth"
import {
  buscarFornecedor,
  comprovanteAutomatico,
  incorporadosPor,
  listarContatos,
  mescladoEm,
  type ContratoFornecedor,
} from "@/lib/db/fornecedores"
import {
  podeEditarFornecedores,
  podeVerBancarioFornecedores,
  podeVerFinanceiroFornecedores,
} from "@/lib/fornecedores-acesso"
import {
  ehProblema,
  indicadoresDoFornecedor,
  problemasDoCadastro,
} from "@/lib/db/fornecedores-indicadores"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { formatarData, formatarMoeda } from "@/lib/formato"
import { formatarNitPis } from "@/lib/cpf"
import { mascaraTelefone } from "@/lib/mascaras"
import { comprasViaMarketplace } from "@/lib/db/compras-marketplace"
import { cancelamentosDoFornecedor } from "@/lib/db/compras-cancelamento"
import { formatarCnpjCpf } from "@/lib/mascaras"
import { lerPaginacao, paginar } from "@/lib/paginacao"
import { ContasOutrosCadastros } from "@/components/contas-outros-cadastros"
import { PedirDadosBancarios } from "@/components/pedir-dados-bancarios"
import { pedidoPendente } from "@/lib/db/pedidos-dados-bancarios"

import { consultarCnpjFornecedor } from "../actions"
import {
  BotaoAcaoFornecedor,
  ComprovanteAutomaticoSwitch,
  ContaForm,
  EnderecoForm,
  ContatoForm,
  FornecedorForm,
} from "../fornecedor-forms"
import { EstadoVazio } from "@/components/estado-vazio"

export const metadata: Metadata = { title: "Fornecedor — Confluir" }

function linhaEndereco(campos: (string | null)[]): string {
  return campos.filter((v) => v && v.trim()).join(", ")
}

function normalizarArquivo(caminho: string | null): string | null {
  if (!caminho) return null
  return caminho.startsWith("//") ? `https:${caminho}` : caminho
}

function ListaContratos({ contratos }: { contratos: ContratoFornecedor[] }) {
  return (
    <ul className="grid gap-2">
      {contratos.map((c) => (
        <li
          key={c.id}
          className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm"
        >
          <div className="min-w-0">
            <p className="font-medium">
              <Link
                href={`/painel/compras/contratos/${c.id}`}
                className="text-primary tabular-nums hover:underline"
              >
                {c.codigo ?? "(sem código)"}
              </Link>
              {c.objeto && (
                <span className="text-muted-foreground font-normal">
                  {" "}
                  — {c.objeto}
                </span>
              )}
            </p>
            <p className="text-muted-foreground mt-0.5 text-xs">
              Vigência {formatarData(c.vigencia_inicio)} –{" "}
              {c.vigencia_termino ? formatarData(c.vigencia_termino) : "sem termo"}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {c.vigente ? (
              <Badge variant="success">Vigente</Badge>
            ) : (
              <Badge variant="outline">Encerrado</Badge>
            )}
            {normalizarArquivo(c.arquivo_contrato) && (
              <Button variant="ghost" size="sm" asChild>
                <a
                  href={normalizarArquivo(c.arquivo_contrato)!}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FileText />
                  Contrato
                </a>
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

export default async function FornecedorPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{
    salvo?: string
    editar?: string
    endereco?: string
    conta?: string
    contato?: string
    pagina?: string
    porPagina?: string
    mesclado?: string
    pendentes?: string
    ordens_movidas?: string
  }>
}) {
  const sessao = await requirePermissao("aquisicoes_fornecedores", [
    "aquisicoes_fornecedores_edicao",
    "aquisicoes_compras_edicao",
  ])
  const podeEditar = podeEditarFornecedores(sessao.permissoes)
  const verFinanceiro = podeVerFinanceiroFornecedores(sessao.permissoes)
  const verBancario = podeVerBancarioFornecedores(sessao.permissoes)
  const { id } = await params
  const brutos = await searchParams

  const detalhe = await buscarFornecedor(id)
  if (!detalhe) notFound()
  const { fornecedor: f, enderecos, contas, ordens } = detalhe
  const contasAtivas = contas.filter((c) => !c.arquivada_em)
  const contasArquivadas = contas.filter((c) => c.arquivada_em)
  const [incorporados, destinoMescla, viaMarketplace, contatos, pedidoBancario, enviaComprovante, cancelamentos] = await Promise.all([
    incorporadosPor(f.id),
    mescladoEm(f.id),
    comprasViaMarketplace(f.id, f.marketplace),
    listarContatos(f.id),
    pedidoPendente({ tipo: "fornecedor", id: f.id }),
    comprovanteAutomatico(f.id),
    cancelamentosDoFornecedor(f.id).catch(() => []),
  ])
  const saldoCredito = cancelamentos.reduce((s, c) => s + c.saldo, 0)
  const devolucoesAbertas = cancelamentos.filter((c) => c.situacao === "Devolução a receber").length

  const editando = brutos.editar === "1" && podeEditar
  // Formulários de endereço e conta só abrem para quem edita.
  const enderecoParam = podeEditar ? (brutos.endereco ?? "") : ""
  const contaParam = podeEditar ? (brutos.conta ?? "") : ""
  const contatoParam = podeEditar ? (brutos.contato ?? "") : ""
  const aqui = `/painel/compras/fornecedores/${f.id}`

  const paginacao = lerPaginacao(brutos, 10)
  const pagOrdens = paginar(ordens, paginacao)

  // Outros cadastros ATIVOS com o mesmo CPF/CNPJ (com ou sem máscara).
  const digitosDoc = (f.cnpj_cpf ?? "").replace(/\D/g, "")
  let duplicados = 0
  if (digitosDoc) {
    const admin = await createAdminClient()
    const { count } = await admin
      .from("empresa")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", await tenantAtual())
      .in("cnpj_cpf", [...new Set([digitosDoc, f.cnpj_cpf!, formatarCnpjCpf(digitosDoc)])])
      .neq("id", f.id)
      .not("inativa", "is", true)
    duplicados = count ?? 0
  }
  const problemas = problemasDoCadastro(f, {
    temPagamento: contasAtivas.some((c) => c.pix?.trim() || c.conta?.trim()),
    temEndereco: enderecos === null ? null : enderecos.length > 0,
    duplicadoCom: f.inativa ? 0 : duplicados,
  })
  const ind = indicadoresDoFornecedor(ordens)
  const todosIndicadores = [
    { titulo: "Pago em 12 meses", valor: formatarMoeda(ind.pago12m), detalhe: `${formatarMoeda(ind.pagoEsteAno)} neste ano` },
    { titulo: "Pago no total", valor: formatarMoeda(ind.pagoTotal), detalhe: `${ind.pagas.toLocaleString("pt-BR")} ordem(ns) paga(s) de ${ind.ordens.toLocaleString("pt-BR")}` },
    { titulo: "Ticket médio", valor: ind.ticketMedio === null ? "—" : formatarMoeda(ind.ticketMedio), detalhe: "por ordem paga" },
    { titulo: "Em aberto", valor: formatarMoeda(ind.emAberto), detalhe: "ordens ainda não pagas" },
    { titulo: "Última ordem", valor: ind.ultimaOrdem ? formatarData(ind.ultimaOrdem) : "—", detalhe: ind.ultimoPagamento ? `último pagamento em ${formatarData(ind.ultimoPagamento)}` : "sem pagamento registrado" },
    { titulo: "Contratos vigentes", valor: detalhe.contratosVigentes.length.toLocaleString("pt-BR"), detalhe: `${detalhe.contratosTerminados.length.toLocaleString("pt-BR")} encerrado(s)`, publico: true },
  ]
  // Valores e ordens só para quem tem permissão do Financeiro.
  const indicadores = verFinanceiro ? todosIndicadores : todosIndicadores.filter((i) => "publico" in i)
  const duplicadoDoc = problemas.some((p) => p.codigo === "documento_duplicado")

  return (
    <>
      <div>
        <div className="-ml-2 mb-3 flex flex-wrap gap-1">
          <Button variant="ghost" size="sm" asChild>
            <Link href="/painel/compras/fornecedores">
              <ArrowLeft />
              Fornecedores
            </Link>
          </Button>
          <VoltarLista
            chave="fornecedores"
            base="/painel/compras/fornecedores/lista"
            rotulo="Lista"
            alternativas={[{ base: "/painel/compras/fornecedores/duplicados", rotulo: "Duplicados" }]}
            icone={<List />}
            className=""
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{f.nome}</h1>
            <Badge variant="outline">
              {f.pessoa_juridica ? "Pessoa jurídica" : "Pessoa física"}
            </Badge>
            {f.fornecedor_bloqueado && (
              <Badge variant="warning">Bloqueado para fornecimento</Badge>
            )}
            {f.marketplace && <Badge variant="info">Marketplace</Badge>}
            {f.inativa && <Badge variant="outline">Inativo</Badge>}
          </div>
          {podeEditar && (
          <div className="flex flex-wrap gap-2">
            {!f.inativa && !destinoMescla && (
              <Button asChild variant="outline" size="sm">
                <Link href={`/painel/compras/fornecedores/${f.id}/mesclar`}>
                  <Merge />
                  Mesclar com outro cadastro
                </Link>
              </Button>
            )}
            <BotaoAcaoFornecedor
              acao="inativar"
              campos={{ fornecedor_id: f.id, inativa: f.inativa ? "0" : "1" }}
              confirmacao={
                f.inativa
                  ? "Reativar este fornecedor?"
                  : "Inativar este fornecedor? Ele sai das buscas de cotação e compra."
              }
            >
              {f.inativa ? "Reativar" : "Inativar"}
            </BotaoAcaoFornecedor>
            <BotaoAcaoFornecedor
              acao="excluirFornecedor"
              campos={{ fornecedor_id: f.id }}
              confirmacao="Excluir este fornecedor? Só é possível sem registros vinculados."
              variant="destructive"
            >
              Excluir
            </BotaoAcaoFornecedor>
          </div>
          )}
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          {f.cnpj_cpf ? formatarCnpjCpf(f.cnpj_cpf) : "CNPJ/CPF não informado"}
          {f.created_at && <> · cadastrado em {formatarData(f.created_at)}</>}
        </p>
      </div>

      {brutos.salvo === "1" && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            Alteração salva.
            {Number(brutos.ordens_movidas) > 0 &&
              ` A conta excluída era duplicada: ${brutos.ordens_movidas} ordem(ns) de pagamento que a usavam passaram para a outra conta com a mesma chave Pix ou a mesma agência e conta.`}
          </AlertDescription>
        </Alert>
      )}

      {brutos.mesclado !== undefined && (
        <Alert className="border-success/40 text-success-fg">
          <AlertDescription>
            <p>
              Cadastros mesclados neste. Registros transferidos: {brutos.mesclado}. Os
              cadastros incorporados ficaram inativos, apontando para este.
            </p>
            {brutos.pendentes && (
              <p className="text-warning-fg mt-1">
                Ficaram no cadastro incorporado, porque este já tinha registro igual:{" "}
                {brutos.pendentes.split(",").join(", ")}.
              </p>
            )}
          </AlertDescription>
        </Alert>
      )}

      {destinoMescla && (
        <Alert variant="warning">
          <AlertDescription>
            Este cadastro foi incorporado a{" "}
            <Link href={`/painel/compras/fornecedores/${destinoMescla.id}`} className="font-medium underline">
              {destinoMescla.nome}
            </Link>
            . Ordens, contratos e demais registros estão lá.
          </AlertDescription>
        </Alert>
      )}

      {problemas.length > 0 && (
        <Alert variant={problemas.some((p) => p.gravidade === "alta") ? "destructive" : problemas.some(ehProblema) ? "warning" : "default"}>
          <AlertTriangle />
          <AlertDescription>
            <p className="font-medium">
              {!problemas.some(ehProblema)
                ? "Cadastro incompleto"
                : problemas.length === 1 ? "Há um problema no cadastro" : `Há ${problemas.length} problemas no cadastro`}
              {problemas.some((p) => p.codigo === "sem_documento" || p.codigo === "documento_invalido") &&
                " — o CPF/CNPJ pode travar novas ordens de pagamento"}
            </p>
            <ul className="mt-1 list-disc pl-4">
              {problemas.map((p) => (
                <li key={p.codigo}>
                  <span className="font-medium">{p.rotulo}:</span> {p.detalhe}
                </li>
              ))}
            </ul>
            {podeEditar && (
              <div className="mt-2 flex flex-wrap gap-4">
                {!editando && (
                  <Link href={`${aqui}?editar=1`} className="font-medium underline">
                    Corrigir o cadastro
                  </Link>
                )}
                {duplicadoDoc && (
                  <Link
                    href={`/painel/compras/fornecedores/duplicados?doc=${digitosDoc}`}
                    className="font-medium underline"
                  >
                    Mesclar os cadastros com este CPF/CNPJ
                  </Link>
                )}
                {problemas.some((p) => p.codigo === "sem_documento" || p.codigo === "documento_invalido") && (
                  <Link href={`/painel/compras/fornecedores/${f.id}/mesclar`} className="font-medium underline">
                    É duplicado de outro cadastro? Mesclar
                  </Link>
                )}
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {!verFinanceiro && (
        <p className="text-muted-foreground text-xs">
          Valores pagos, em aberto e as ordens de pagamento deste fornecedor ficam visíveis
          para quem tem permissão do Financeiro.
        </p>
      )}
      <div className={verFinanceiro ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6" : "grid gap-3 sm:grid-cols-2 lg:grid-cols-3"}>
        {indicadores.map((i) => (
          <Card key={i.titulo} className="gap-1 py-4">
            <CardHeader className="px-4">
              <CardDescription className="text-xs">{i.titulo}</CardDescription>
              <CardTitle className="text-lg tabular-nums">{i.valor}</CardTitle>
            </CardHeader>
            <CardContent className="px-4">
              <p className="text-muted-foreground text-xs">{i.detalhe}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Dados básicos</CardTitle>
            {podeEditar && !editando && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`${aqui}?editar=1`}>
                  <Pencil />
                  Editar
                </Link>
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {editando ? (
            <FornecedorForm
              fornecedor={f}
              aoCancelarHref={aqui}
              consultarCnpj={consultarCnpjFornecedor}
            />
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <dt className="text-muted-foreground text-xs">Nome fantasia</dt>
                <dd className="mt-0.5 text-sm">{f.nome_fantasia ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">Razão social</dt>
                <dd className="mt-0.5 text-sm">{f.nome_razao ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground text-xs">CNPJ/CPF</dt>
                <dd className="mt-0.5 text-sm tabular-nums">
                  {f.cnpj_cpf ? formatarCnpjCpf(f.cnpj_cpf) : "—"}
                </dd>
              </div>
              {!f.pessoa_juridica && (
                <div>
                  <dt className="text-muted-foreground text-xs">NIT/PIS</dt>
                  <dd className="mt-0.5 text-sm tabular-nums">{f.nit_pis ? formatarNitPis(f.nit_pis) : "—"}</dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground text-xs">Situação</dt>
                <dd className="mt-0.5 text-sm">
                  {f.inativa
                    ? `Inativo${f.inativa_data ? ` desde ${formatarData(f.inativa_data)}` : ""}`
                    : f.fornecedor_bloqueado
                      ? "Ativo, bloqueado para fornecimento"
                      : "Ativo"}
                </dd>
              </div>
            </dl>
          )}
        </CardContent>
      </Card>

      <Card id="contatos" className="scroll-mt-20">
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">Contatos</CardTitle>
              <CardDescription>
                Quem atende no fornecedor — telefone e e-mail. A ordem de compra e os comprovantes de pagamento só
                vão a quem está marcado para recebê-los.
              </CardDescription>
            </div>
            {podeEditar && contatos !== null && contatoParam !== "novo" && (
              <Button variant="outline" size="sm" asChild>
                <Link href={`${aqui}?contato=novo`}>
                  <Plus />
                  Adicionar
                </Link>
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent className="grid gap-3">
          {podeEditar && contatos !== null && (
            <ComprovanteAutomaticoSwitch
              fornecedorId={f.id}
              ligado={enviaComprovante}
              semContato={!contatos.some((c) => c.recebeComprovante && c.email)}
            />
          )}
          {contatos === null ? (
            <Alert variant="warning">
              <AlertDescription>
                {/* Falta supabase/fornecedores-contatos.sql. */}
                Os contatos do fornecedor ainda não estão ativados nesta instalação. Avise o suporte do Confluir.
              </AlertDescription>
            </Alert>
          ) : contatos.length === 0 && contatoParam !== "novo" ? (
            <p className="text-muted-foreground text-sm">Nenhum contato cadastrado.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {contatos.map((c) =>
                contatoParam === c.id ? (
                  <div key={c.id} className="md:col-span-2">
                    <ContatoForm fornecedorId={f.id} contato={c} aoCancelarHref={aqui} />
                  </div>
                ) : (
                  <div
                    key={c.id}
                    className="border-border flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {c.nome}
                        {c.principal && (
                          <Badge variant="info" className="ml-2 align-middle">
                            Principal
                          </Badge>
                        )}
                        {c.recebeOrdemCompra && c.email && (
                          <Badge variant="secondary" className="ml-2 align-middle">
                            Recebe ordem de compra
                          </Badge>
                        )}
                        {c.recebeComprovante && c.email && (
                          <Badge variant="secondary" className="ml-2 align-middle">
                            Recebe comprovantes
                          </Badge>
                        )}
                      </p>
                      {c.cargo && <p className="text-muted-foreground text-xs">{c.cargo}</p>}
                      {c.telefone && (
                        <p>
                          <a href={`tel:${c.telefone.replace(/\D/g, "")}`} className="hover:underline">
                            {mascaraTelefone(c.telefone)}
                          </a>
                        </p>
                      )}
                      {c.email && (
                        <p className="break-all">
                          <a href={`mailto:${c.email}`} className="text-primary hover:underline">
                            {c.email}
                          </a>
                        </p>
                      )}
                      {c.observacao && <p className="text-muted-foreground text-xs">{c.observacao}</p>}
                    </div>
                    {podeEditar && (
                      <div className="flex gap-1">
                        <Button variant="ghost" size="sm" asChild>
                          <Link href={`${aqui}?contato=${c.id}`}>Editar</Link>
                        </Button>
                        <BotaoAcaoFornecedor
                          acao="excluirContato"
                          campos={{ fornecedor_id: f.id, contato_id: c.id }}
                          confirmacao="Excluir este contato?"
                          variant="ghost"
                        >
                          Excluir
                        </BotaoAcaoFornecedor>
                      </div>
                    )}
                  </div>
                )
              )}
            </div>
          )}
          {contatos !== null && contatoParam === "novo" && <ContatoForm fornecedorId={f.id} aoCancelarHref={aqui} />}
        </CardContent>
      </Card>

      <div className={verBancario ? "grid gap-6 lg:grid-cols-2" : "grid gap-6"}>
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Endereços</CardTitle>
              {podeEditar && enderecos !== null && enderecoParam !== "novo" && (
                <Button variant="outline" size="sm" asChild>
                  <Link href={`${aqui}?endereco=novo`}>
                    <Plus />
                    Adicionar
                  </Link>
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {enderecos === null ? (
              <Alert variant="warning">
                <AlertDescription>
                  {/* Falta supabase/fornecedores.sql. */}
                  Os endereços do fornecedor ainda não estão ativados nesta instalação. Avise o suporte do Confluir.
                </AlertDescription>
              </Alert>
            ) : enderecos.length === 0 && enderecoParam !== "novo" ? (
              <p className="text-muted-foreground text-sm">
                Nenhum endereço cadastrado.
              </p>
            ) : (
              enderecos.map((e) =>
                enderecoParam === e.id ? (
                  <EnderecoForm
                    key={e.id}
                    fornecedorId={f.id}
                    endereco={e}
                    aoCancelarHref={aqui}
                  />
                ) : (
                  <div
                    key={e.id}
                    className="border-border flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm"
                  >
                    <div className="min-w-0">
                      {e.nome_endereco && (
                        <p className="font-medium">{e.nome_endereco}</p>
                      )}
                      <p>
                        {linhaEndereco([e.logradouro, e.numero, e.complemento]) ||
                          "—"}
                      </p>
                      <p className="text-muted-foreground text-xs">
                        {linhaEndereco([e.bairro, e.cidade, e.estado])}
                        {e.cep && ` · CEP ${e.cep}`}
                      </p>
                    </div>
                    {podeEditar && (
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" asChild>
                        <Link href={`${aqui}?endereco=${e.id}`}>Editar</Link>
                      </Button>
                      <BotaoAcaoFornecedor
                        acao="excluirEndereco"
                        campos={{ fornecedor_id: f.id, endereco_id: e.id }}
                        confirmacao="Excluir este endereço?"
                        variant="ghost"
                      >
                        Excluir
                      </BotaoAcaoFornecedor>
                    </div>
                    )}
                  </div>
                )
              )
            )}
            {enderecos !== null && enderecoParam === "novo" && (
              <EnderecoForm fornecedorId={f.id} aoCancelarHref={aqui} />
            )}
          </CardContent>
        </Card>

        {verBancario && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">Dados bancários</CardTitle>
              {podeEditar && contaParam !== "novo" && (
                <div className="flex flex-wrap items-start gap-2">
                  <PedirDadosBancarios
                    dono={{ tipo: "fornecedor", id: f.id }}
                    emailSugerido={contatos?.find((c) => c.email)?.email ?? null}
                    telefoneSugerido={contatos?.find((c) => c.telefone)?.telefone ?? null}
                    pendente={pedidoBancario}
                  />
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`${aqui}?conta=novo`}>
                      <Plus />
                      Adicionar
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-3">
            {contasAtivas.length === 0 && contaParam !== "novo" && (
              <p className="text-muted-foreground text-sm">
                {contasArquivadas.length ? "Nenhuma conta em uso." : "Nenhuma conta cadastrada."}
              </p>
            )}
            {contasAtivas.map((c) =>
              contaParam === c.id ? (
                <ContaForm
                  key={c.id}
                  fornecedorId={f.id}
                  documentoPadrao={f.cnpj_cpf}
                  conta={c}
                  aoCancelarHref={aqui}
                />
              ) : (
                <div
                  key={c.id}
                  className="border-border flex flex-wrap items-start justify-between gap-2 rounded-lg border p-3 text-sm"
                >
                  <div className="min-w-0">
                    <p className="font-medium">
                      {c.banco ?? (c.pix ? "Pix" : "(sem banco)")}
                      {c.tipo_conta && (
                        <span className="text-muted-foreground font-normal">
                          {" "}
                          · {c.tipo_conta}
                        </span>
                      )}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      {[
                        c.agencia && `ag. ${c.agencia}`,
                        c.conta && `conta ${c.conta}`,
                        c.pix && `Pix${c.pix_tipo ? ` (${c.pix_tipo})` : ""} ${c.pix}`,
                        c.favorecido && `favorecido ${c.favorecido}`,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </p>
                  </div>
                  {podeEditar && (
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`${aqui}?conta=${c.id}`}>Editar</Link>
                    </Button>
                    <BotaoAcaoFornecedor
                      acao="arquivarConta"
                      campos={{ fornecedor_id: f.id, conta_id: c.id }}
                      confirmacao="Arquivar esta conta? Ela sai das escolhas de pagamento; as ordens que já a usam continuam com ela."
                      variant="ghost"
                    >
                      Arquivar
                    </BotaoAcaoFornecedor>
                    <BotaoAcaoFornecedor
                      acao="excluirConta"
                      campos={{ fornecedor_id: f.id, conta_id: c.id }}
                      confirmacao="Excluir esta conta?"
                      variant="ghost"
                    >
                      Excluir
                    </BotaoAcaoFornecedor>
                  </div>
                  )}
                </div>
              )
            )}
            {contaParam === "novo" && (
              <ContaForm fornecedorId={f.id} documentoPadrao={f.cnpj_cpf} aoCancelarHref={aqui} />
            )}
            {contasArquivadas.length > 0 && (
              <details className="group">
                <summary className="text-muted-foreground hover:text-foreground cursor-pointer text-xs">
                  Contas arquivadas ({contasArquivadas.length}) — fora das escolhas de pagamento
                </summary>
                <div className="mt-2 grid gap-2">
                  {contasArquivadas.map((c) => (
                    <div
                      key={c.id}
                      className="border-border text-muted-foreground flex flex-wrap items-start justify-between gap-2 rounded-lg border border-dashed p-3 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium">
                          {c.banco ?? (c.pix ? "Pix" : "(sem banco)")}
                          {c.arquivada_em && (
                            <span className="font-normal"> · arquivada em {formatarData(c.arquivada_em)}</span>
                          )}
                        </p>
                        <p className="text-xs">
                          {[
                            c.agencia && `ag. ${c.agencia}`,
                            c.conta && `conta ${c.conta}`,
                            c.pix && `Pix${c.pix_tipo ? ` (${c.pix_tipo})` : ""} ${c.pix}`,
                            c.favorecido && `favorecido ${c.favorecido}`,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </p>
                      </div>
                      {podeEditar && (
                        <div className="flex gap-1">
                          <BotaoAcaoFornecedor
                            acao="arquivarConta"
                            campos={{ fornecedor_id: f.id, conta_id: c.id, arquivar: "nao" }}
                            variant="ghost"
                          >
                            Desarquivar
                          </BotaoAcaoFornecedor>
                          <BotaoAcaoFornecedor
                            acao="excluirConta"
                            campos={{ fornecedor_id: f.id, conta_id: c.id }}
                            confirmacao="Excluir esta conta?"
                            variant="ghost"
                          >
                            Excluir
                          </BotaoAcaoFornecedor>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </details>
            )}
            <ContasOutrosCadastros tipo="fornecedor" id={f.id} />
          </CardContent>
        </Card>
        )}
      </div>

      {incorporados.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Cadastros incorporados</CardTitle>
            <CardDescription>
              Duplicados mesclados neste — os registros deles foram transferidos para cá
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-1 text-sm">
              {incorporados.map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-2">
                  <Link href={`/painel/compras/fornecedores/${i.id}`} className="hover:underline">
                    {i.nome}
                    {i.cnpj_cpf && (
                      <span className="text-muted-foreground tabular-nums"> · {formatarCnpjCpf(i.cnpj_cpf)}</span>
                    )}
                  </Link>
                  <span className="text-muted-foreground text-xs">
                    {i.mesclado_em ? `mesclado em ${formatarData(i.mesclado_em.slice(0, 10))}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contratos</CardTitle>
          <CardDescription>
            {detalhe.contratosVigentes.length} vigente(s) ·{" "}
            {detalhe.contratosTerminados.length} encerrado(s)
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {detalhe.contratosVigentes.length === 0 &&
          detalhe.contratosTerminados.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nenhum contrato com este fornecedor.
            </p>
          ) : (
            <>
              {detalhe.contratosVigentes.length > 0 && (
                <ListaContratos contratos={detalhe.contratosVigentes} />
              )}
              {detalhe.contratosTerminados.length > 0 && (
                <details>
                  <summary className="text-muted-foreground cursor-pointer text-sm">
                    Encerrados ({detalhe.contratosTerminados.length})
                  </summary>
                  <div className="mt-3">
                    <ListaContratos contratos={detalhe.contratosTerminados} />
                  </div>
                </details>
              )}
            </>
          )}
        </CardContent>
      </Card>

      {cancelamentos.length > 0 && (
        <Card id="creditos">
          <CardHeader>
            <CardTitle className="text-base">Créditos e devoluções</CardTitle>
            <CardDescription className="text-xs">
              Compras com este fornecedor canceladas pelo vendedor.
              {saldoCredito > 0.005 ? ` Crédito em aberto: ${formatarMoeda(saldoCredito)} — abatido sozinho na próxima compra.` : ""}
              {devolucoesAbertas > 0 ? ` ${devolucoesAbertas} devolução(ões) a receber.` : ""}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {cancelamentos.map((c) => (
                <li key={c.fornecimentoId} className="grid gap-1 py-2.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="min-w-0">
                      <Link href={`/painel/compras/${c.processoId}`} className="text-primary font-medium hover:underline">
                        {c.codigo ?? "(sem código)"}
                      </Link>
                      <span className="text-muted-foreground text-xs">
                        {c.produto ? ` · ${c.produto}` : ""}
                        {c.data ? ` · cancelada em ${formatarData(c.data)}` : ""}
                        {c.validade ? ` · válido até ${formatarData(c.validade)}` : ""}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{formatarMoeda(c.valor)}</span>
                      <Badge
                        variant={
                          c.situacao === "Crédito em aberto"
                            ? "info"
                            : c.situacao === "Devolução a receber" || c.situacao === "Crédito vencido"
                              ? "warning"
                              : "outline"
                        }
                      >
                        {c.situacao}
                        {c.situacao === "Crédito em aberto" && c.valor !== null && c.saldo < c.valor - 0.005
                          ? ` · saldo ${formatarMoeda(c.saldo)}`
                          : ""}
                      </Badge>
                    </span>
                  </div>
                  {c.usos.length > 0 && (
                    <ul className="text-muted-foreground grid gap-0.5 pl-3 text-xs">
                      {c.usos.map((u, i) => (
                        <li key={i} className={u.desfeito ? "line-through" : undefined}>
                          {formatarMoeda(u.valor)} abatido em {formatarData(u.data)} na compra{" "}
                          {u.processoId ? (
                            <Link href={`/painel/compras/${u.processoId}`} className="text-primary hover:underline">
                              {u.codigo ?? "(sem código)"}
                            </Link>
                          ) : (
                            "—"
                          )}
                          {u.ordemCodigo ? ` (ordem ${u.ordemCodigo})` : ""}
                          {u.desfeito ? " — desfeito (ordem cancelada)" : ""}
                        </li>
                      ))}
                    </ul>
                  )}
                  {c.devolucaoObs && <p className="text-muted-foreground pl-3 text-xs">{c.devolucaoObs}</p>}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {viaMarketplace.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {f.marketplace ? "Compras feitas neste marketplace" : "Vendas através de marketplaces"}
            </CardTitle>
            <CardDescription>
              {f.marketplace
                ? "A plataforma recebeu o pagamento; o vendedor de cada compra emite a nota."
                : "Compras pagas a uma plataforma em que este fornecedor foi o vendedor (emitente da nota)."}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-border grid divide-y text-sm">
              {viaMarketplace.map((c) => (
                <li key={`${c.processoId}-${c.dataCompra}-${c.valor}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <span className="min-w-0">
                    <Link href={`/painel/compras/${c.processoId}`} className="text-primary font-medium tabular-nums hover:underline">
                      {c.codigo ?? "(sem código)"}
                    </Link>{" "}
                    <span className="text-muted-foreground">{c.produto ?? ""}</span>
                    <span className="text-muted-foreground block text-xs">
                      {f.marketplace ? `Vendedor: ${c.outro ?? "a identificar"}` : `Através de ${c.outro ?? "marketplace"}`}
                      {c.dataCompra ? ` · ${formatarData(c.dataCompra)}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {c.notaAReceber && <Badge variant="warning">Nota a receber</Badge>}
                    <span className="tabular-nums">{formatarMoeda(c.valor)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      {verFinanceiro && (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Ordens de pagamento</CardTitle>
          <CardDescription>
            Ordens em que este fornecedor é o favorecido. As migradas do Bubble
            vieram sem esse vínculo — aparecem as geradas pelo Confluir.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pagOrdens.total === 0 ? (
            <EstadoVazio className="py-4">
              Nenhuma ordem vinculada a este fornecedor.
            </EstadoVazio>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Descrição / compra</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Vencimento</TableHead>
                  <TableHead>Situação</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {pagOrdens.linhas.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell>
                      <Link
                        href={`/painel/financeiro/ordens/${o.id}`}
                        className="text-primary whitespace-nowrap tabular-nums hover:underline"
                      >
                        {o.codigo ?? "(sem código)"}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {o.tipo ?? "—"}
                    </TableCell>
                    <TableCell className="max-w-96 min-w-64">
                      {o.processo_compra_id ? (
                        <Link
                          href={`/painel/compras/${o.processo_compra_id}`}
                          className="text-primary line-clamp-2 hover:underline"
                          title={[o.processoCodigo, o.processoProduto].filter(Boolean).join(" — ")}
                        >
                          <span className="tabular-nums">
                            {o.processoCodigo ?? "(processo)"}
                          </span>
                          {o.processoProduto && (
                            <span className="text-foreground">
                              {" "}
                              — {o.processoProduto}
                            </span>
                          )}
                        </Link>
                      ) : (
                        <span className="line-clamp-2" title={o.descricao ?? undefined}>{o.descricao ?? "—"}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap tabular-nums">
                      {formatarMoeda(o.valor_pago ?? o.valor_inicial_cobranca)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {o.data_pagamento
                        ? `paga em ${formatarData(o.data_pagamento)}`
                        : formatarData(o.vencimento)}
                    </TableCell>
                    <TableCell>
                      <SituacaoBadge situacao={o.situacao} vencimento={o.vencimento} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          <div className="mt-4">
            <Paginacao
              total={pagOrdens.total}
              pagina={pagOrdens.pagina}
              totalPaginas={pagOrdens.totalPaginas}
              porPagina={paginacao.porPagina}
              padrao={10}
            />
          </div>
        </CardContent>
      </Card>
      )}
    </>
  )
}
