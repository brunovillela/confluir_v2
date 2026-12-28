import type { Metadata } from "next"
import Link from "next/link"
import { ehDispensa } from "@/lib/compras-cotacao-direta"
import { notFound, redirect } from "next/navigation"
import { Barcode, CopyPlus, FileText, Pencil, Receipt } from "lucide-react"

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
import { Separator } from "@/components/ui/separator"
import { AquisicaoBadge, SituacaoProcessoBadge } from "@/components/compras"
import { SituacaoBadge } from "@/app/painel/financeiro/situacao-badge"
import { VoltarLista } from "@/components/voltar-lista"
import { requirePermissao } from "@/lib/auth"
import { AvaliacaoOrdemForm } from "../avaliacoes/avaliacao-ordem-form"
import {
  alcadaDoUsuario,
  buscarProcesso,
  empresasPorId,
  FORNECIMENTO_LEGADO,
  listarFornecedores,
  fornecedoresQueCotaram,
  pedeJustificativaPropostaUnica,
  regraPropostaUnica,
  urlArquivoCompras,
  type Fornecimento,
  type OrdemDoProcesso,
} from "@/lib/db/compras"
import { formatarData, formatarDataHora, formatarMoeda } from "@/lib/formato"
import { compraNoEscopo, escopoComprasDoUsuario } from "@/lib/db/compras-acesso"
import { compraDoRpa, rpasDosFornecimentos } from "@/lib/db/compras-rpa"
import { custosDosRpas } from "@/lib/db/rpa-retencoes"
import { rpasComLinkPendente } from "@/lib/db/rpa-assinatura"
import { situacaoOrdensCompra } from "@/lib/db/ordem-compra"
import { comprovantesDasOrdens, type ComprovanteDaOrdem } from "@/lib/db/comprovante-fornecedor"
import { urlArquivoOrdem } from "@/lib/db/ordens-extrato"
import { valorDaCompraFrenteAsOrdens } from "@/lib/db/compras-ajustes"
import { edicaoDaCompra } from "@/lib/db/compras-edicao"
import { listarCartoes, nomeCartao } from "@/lib/db/compras-pagamento"
import { contasAbertasParaCompras } from "@/lib/db/caixa"
import { podeAcessar } from "@/lib/permissoes"

import {
  BotaoAcaoProcesso,
  CancelarProcessoBotao,
  GerarOrdemForm,
  PropostaNovaForm,
  RecebimentoForm,
  RegistrarCompraForm,
} from "./processo-forms"
import { NotaFiscalIcone, NovoCodigoPix } from "./ajustes-pagamento"
import { CotacaoRapidaForm } from "./cotacao-rapida"
import { OrdemDevolvida } from "./ordem-devolvida"
import { ValorSuspeito } from "./valor-suspeito"
import { OrdemCompraAcoes } from "./ordem-compra"
import { CustoDoRpa } from "./custo-rpa"
import { ComprovanteAcoes } from "./comprovante-envio"
import { LinhaDoTempoProcesso, type EtapaProcesso } from "./linha-do-tempo"
import { AnexarNotaMarketplace, VincularVendedor } from "./marketplace-nota"
import { DesfazerCancelamentoCompra, MarcarCreditoUsado, RegistrarCancelamentoCompra } from "./cancelamento-compra"
import { CancelarLancamentoBotao } from "./cancelar-lancamento"
import { analisarCancelamentoLancamento, resumoDasOrdens } from "@/lib/db/compras-cancelar-lancamento"
import { creditoAbatidoNasOrdens, creditosDoFornecedor } from "@/lib/db/compras-cancelamento"
import { hojeSP } from "@/lib/db/comum"
import { AnexarRpaAssinadoBotao } from "../rpa/rpa-forms"

export const metadata: Metadata = {
  title: "Processo de aquisição — Confluir",
}

function Campo({
  rotulo,
  children,
  colSpan,
}: {
  rotulo: string
  children: React.ReactNode
  colSpan?: boolean
}) {
  return (
    <div className={colSpan ? "sm:col-span-2 lg:col-span-3" : undefined}>
      <dt className="text-muted-foreground text-xs">{rotulo}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  )
}

// Sem pagamento a fazer: código Pix novo não se aplica (espelha SITUACOES_ENCERRADAS).
const ORDEM_ENCERRADA = ["Paga", "Cancelada", "Estornado"]

/** Dias desde a data (AAAA-MM-DD), pelo calendário de São Paulo. */
function diasDesde(data: string): number {
  const hoje = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date())
  return Math.max(0, Math.round((Date.parse(`${hoje}T12:00:00`) - Date.parse(`${data.slice(0, 10)}T12:00:00`)) / 864e5))
}

function LinhaOrdem({
  ordem,
  processoId,
  podeAjustar,
  comprovante,
  alcada = 0,
}: {
  ordem: OrdemDoProcesso & { notaUrl?: string | null; boletoUrl?: string | null }
  processoId: string
  podeAjustar: boolean
  /**
   * Alçada de quem vê (26/11/2026): com "Avaliações de ordens" e alçada, a
   * ordem Em autorização ganha Aprovar/Devolver aqui mesmo — antes só na tela
   * de Avaliações. Acima da alçada, diz até quanto a pessoa aprova.
   */
  alcada?: number
  /** Comprovante anexado à ordem paga: link e envio ao fornecedor. */
  comprovante?: ComprovanteDaOrdem
}) {
  const pixTrocavel =
    ordem.forma_pagamento === "Pix (QR Code)" && !ORDEM_ENCERRADA.includes(String(ordem.situacao))
  // Três linhas: código/situação/valor, descrição (quebra, sem estourar a
  // largura) e os detalhes com os links e os ajustes em ícone.
  return (
    <div className="grid min-w-0 gap-1">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <Link
            href={`/painel/financeiro/ordens/${ordem.id}`}
            className="text-primary text-sm font-medium whitespace-nowrap tabular-nums hover:underline"
          >
            {ordem.codigo ?? "(sem código)"}
          </Link>
          <SituacaoBadge situacao={ordem.situacao} vencimento={ordem.vencimento} />
        </div>
        <span className="text-sm font-medium whitespace-nowrap tabular-nums">
          {formatarMoeda(ordem.valor_pago ?? ordem.valor_inicial_cobranca)}
        </span>
      </div>
      <p className="text-muted-foreground line-clamp-2 text-sm break-words" title={ordem.descricao ?? undefined}>
        {ordem.descricao ?? "—"}
      </p>
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {ordem.vencimento && <span className="whitespace-nowrap">vence {formatarData(ordem.vencimento)}</span>}
        {ordem.forma_pagamento && (
          <span>
            {ordem.forma_pagamento}
            {ordem.pixCodigoFinal ? ` …${ordem.pixCodigoFinal}` : ""}
          </span>
        )}
        {ordem.autorizado && (
          <span className="text-success-fg">
            Aprovada{ordem.autorizadorNome ? ` por ${ordem.autorizadorNome}` : ""}
            {ordem.autorizacao_data ? ` em ${formatarData(ordem.autorizacao_data)}` : ""}
          </span>
        )}
        <a
          href={`/painel/compras/${processoId}/ordens/${ordem.id}/extrato?simples=1`}
          target="_blank"
          rel="noreferrer"
          title="Sem as verificações e a auditoria automática"
          className="text-primary inline-flex items-center gap-1 whitespace-nowrap hover:underline"
        >
          <FileText className="size-3.5" />
          Extrato simplificado
        </a>
        {ordem.boletoUrl && (
          <a
            href={ordem.boletoUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 whitespace-nowrap hover:underline"
          >
            <Barcode className="size-3.5" />
            Ver boleto
          </a>
        )}
        {ordem.notaUrl && (
          <a
            href={ordem.notaUrl}
            target="_blank"
            rel="noreferrer"
            className="text-primary inline-flex items-center gap-1 whitespace-nowrap hover:underline"
          >
            <Receipt className="size-3.5" />
            Ver nota
          </a>
        )}
        {podeAjustar && (
          <span className="inline-flex items-center gap-0.5">
            {pixTrocavel && (
              <NovoCodigoPix processoId={processoId} ordemId={ordem.id} finalAtual={ordem.pixCodigoFinal ?? null} />
            )}
            <NotaFiscalIcone processoId={processoId} alvo="pagamento" id={ordem.id} temNota={!!ordem.notaFiscal} />
          </span>
        )}
      </div>
      {alcada > 0 && ordem.situacao === "Em autorização" && (
        <div className="border-warning/40 bg-warning/5 mt-1 grid gap-1.5 rounded-lg border p-2">
          {(ordem.valor_inicial_cobranca ?? 0) > 0 && (ordem.valor_inicial_cobranca ?? 0) <= alcada ? (
            <>
              <p className="text-xs font-medium">Aprovação do pagamento — dentro da sua alçada</p>
              <AvaliacaoOrdemForm
                ordemId={ordem.id}
                valorTexto={formatarMoeda(ordem.valor_inicial_cobranca)}
                voltarPara={`/painel/compras/${processoId}`}
              />
            </>
          ) : (
            <p className="text-muted-foreground text-xs">
              {(ordem.valor_inicial_cobranca ?? 0) > 0
                ? `Acima da sua alçada de aprovação (até ${formatarMoeda(alcada)}): quem tem alçada maior aprova em Avaliações de ordens.`
                : "Ordem sem valor definido — corrija o valor no Financeiro antes de aprovar."}
            </p>
          )}
        </div>
      )}
      {comprovante && (
        <ComprovanteAcoes
          processoId={processoId}
          ordemId={ordem.id}
          url={comprovante.url}
          fornecedorId={comprovante.fornecedorId}
          destinatarios={comprovante.destinatarios}
          enviado={comprovante.enviado}
          podeEnviar={podeAjustar}
        />
      )}
    </div>
  )
}

export default async function ProcessoCompraPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ criado?: string; salvo?: string; editada?: string; reenviada?: string; valor_corrigido?: string }>
}) {
  const sessao = await requirePermissao("aquisicoes_compras", [
    "aquisicoes_compras_edicao",
    "aquisicoes_comprador",
    "aquisicoes_avaliacoes",
    "aquisicoes_recebimentos",
  ])
  const { id } = await params
  const { criado, salvo, editada, reenviada, valor_corrigido } = await searchParams

  const processo = await buscarProcesso(id)
  if (!processo) notFound()
  // Quem aprova pagamentos (alçada) vê a compra que tem ordem esperando a
  // aprovação — vinha de Avaliações de ordens e caía fora do escopo.
  const alcada = podeAcessar(sessao.permissoes, "aquisicoes_avaliacoes") ? alcadaDoUsuario(sessao.permissoes) : 0
  const temOrdemEmAutorizacao = [
    ...(processo.fornecimentos ?? []).flatMap((f) => f.pagamentos ?? []),
    ...(processo.ordensAvulsas ?? []),
  ].some((o) => o.situacao === "Em autorização")
  // O comprador (setor central) vê tudo; os demais, só os seus departamentos.
  if (!podeAcessar(sessao.permissoes, "aquisicoes_comprador") && !(alcada > 0 && temOrdemEmAutorizacao)) {
    const escopo = await escopoComprasDoUsuario(sessao.usuario.id)
    if (
      !compraNoEscopo(escopo, {
        departamentoId: processo.departamento_id,
        solicitanteId: processo.solicitante_id,
      })
    ) {
      redirect("/painel/compras?fora=1")
    }
  }

  // O comprador (setor central) opera qualquer processo, como em requireOperacao.
  const podeOperar = podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", ["aquisicoes_comprador"])
  const podeReceber = podeAcessar(sessao.permissoes, "aquisicoes_recebimentos", [
    "aquisicoes_compras_edicao",
  ])
  // Desde a virada (01/10) o processo migrado do Bubble é operável como os demais.
  const operavel = podeOperar && !processo.cancelado
  // Cancelar (com motivo): o solicitante, o comprador ou quem opera (14/11).
  const podeCancelar =
    !processo.cancelado &&
    !processo.comprado &&
    (podeOperar ||
      podeAcessar(sessao.permissoes, "aquisicoes_comprador") ||
      (!!processo.solicitante_id && processo.solicitante_id === sessao.usuario.id))
  // Pix expirado e nota que chega depois: quem opera a compra ajusta, mesmo
  // com o processo já comprado (a ordem pode estar até paga, no caso da nota).
  const podeAjustar =
    podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", [
      "aquisicoes_comprador",
      "aquisicoes_compra_direta",
    ])

  // Cancelar lançamento (10/12/2026): compra lançada por engano. A do setor de
  // Aquisição (28/12) não se cancela só com a permissão de aquisição direta.
  const lancamento =
    (processo.aquisicao_direta === true || (processo.aquisicao_direta === false && !processo.legado)) &&
    processo.comprado &&
    !processo.cancelado &&
    (podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", ["aquisicoes_comprador", "financeiro_pagamento"]) ||
      (processo.aquisicao_direta === true && podeAjustar))
      ? await analisarCancelamentoLancamento(processo.id)
      : null

  // Valor fora da escala das ordens (vírgula no lugar errado, 23/11/2026).
  const valorConta = processo.comprado && !processo.cancelado ? await valorDaCompraFrenteAsOrdens(processo.id) : null

  // Antes da autorização a compra é de quem a registrou: edita tudo (15/10).
  const podeEditar =
    podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", ["aquisicoes_compra_direta", "aquisicoes_comprador"]) &&
    (await edicaoDaCompra(processo)).pode

  const fornecedores =
    operavel && !processo.comprado ? await listarFornecedores() : []
  // Cotação rápida (16/11): Via Aquisição, sem proposta registrada ainda.
  const podeCotacaoRapida =
    operavel && !processo.comprado && processo.aquisicao_direta === false && processo.propostas.length === 0
  const regraUnica = operavel && !processo.comprado ? await regraPropostaUnica() : { ativa: false, limite: 0 }
  // Processo migrado comprado sem fornecimento (o Bubble não tinha o
  // desdobramento): a tela monta um a partir do processo, com as ordens que já
  // o pagam; no primeiro pagamento, nota ou recebimento ele é gravado de
  // verdade (materializarFornecimentoLegado).
  const montarLegado =
    processo.fornecimentos !== null &&
    processo.fornecimentos.length === 0 &&
    processo.comprado &&
    !processo.cancelado &&
    Boolean(processo.compra_fornecedor_id)
  const fornecedorLegado = montarLegado
    ? (await empresasPorId([processo.compra_fornecedor_id!])).get(processo.compra_fornecedor_id!)
    : undefined
  const fornecimentosBase: Fornecimento[] = montarLegado
    ? [
        {
          id: FORNECIMENTO_LEGADO,
          proposta_id: null,
          fornecedor_id: processo.compra_fornecedor_id,
          fornecedorNome: fornecedorLegado?.nome ?? null,
          marketplace: fornecedorLegado?.marketplace ?? false,
          nota_a_receber: false,
          vendedor_id: null,
          vendedorNome: null,
          valor: processo.compra_valor,
          forma_pagamento:
            [...processo.ordensAvulsas].reverse().find((o) => o.forma_pagamento)?.forma_pagamento ?? null,
          previsao_entrega: null,
          comprador_id: null,
          compradorNome: processo.compradoPorNome,
          data_compra: processo.compra_data,
          nota_fiscal_url: null,
          ordem_pagamento_id: processo.ordensAvulsas[0]?.id ?? null,
          ordem: processo.ordensAvulsas[0] ?? null,
          pagamentos: processo.ordensAvulsas,
          recebido: processo.recebido,
          recebimento_data: processo.recebimento_data,
          recebidoPorNome: processo.recebidoPorNome,
          recebimento_de_acordo: processo.recebimento_de_acordo,
          recebimento_observacao: processo.recebimento_observacao,
          cancelamento: null,
        },
      ]
    : (processo.fornecimentos ?? [])
  const ordensAvulsas = montarLegado ? [] : processo.ordensAvulsas

  // Compra em marketplace: quem pode ser o vendedor (fornecedores que não são plataforma).
  const vendedoresPossiveis =
    podeAjustar && fornecimentosBase.some((f) => f.marketplace)
      ? (await listarFornecedores())
          .filter((x) => !x.marketplace)
          .map((x) => ({ id: x.id, nome: x.nome, cnpj_cpf: x.cnpj_cpf, razao: x.nome_razao, bloqueado: x.bloqueado }))
      : []

  // Forma de cada pagamento: cartão da entidade e caixa (Dinheiro).
  const lancaPagamento = operavel && fornecimentosBase.length > 0
  const [cartoesBrutos, caixas] = lancaPagamento
    ? await Promise.all([listarCartoes(), contasAbertasParaCompras()])
    : [{ disponivel: false, cartoes: [] }, []]
  const cartoes = cartoesBrutos.cartoes
    .filter((c) => c.ativo)
    .map((c) => ({ id: c.id, nome: nomeCartao(c) }))

  const propostasComUrl = await Promise.all(
    processo.propostas.map(async (p) => ({
      ...p,
      arquivoUrl: await urlArquivoCompras(p.proposta_arquivo_url),
    }))
  )
  // Nota e boleto de cada pagamento (vários por fornecimento). Sem nota
  // própria, a ordem mostra a nota da compra (17/11/2026: os dois links ficam
  // na área do pagamento).
  const notasDasOrdens = new Map(
    await Promise.all(
      fornecimentosBase.flatMap((f) =>
        f.pagamentos.map(
          async (o) => [o.id, await urlArquivoCompras(o.notaFiscal ?? f.nota_fiscal_url ?? null)] as const
        )
      )
    )
  )
  const boletosDasOrdens = new Map(
    await Promise.all(
      [...fornecimentosBase.flatMap((f) => f.pagamentos), ...processo.ordensAvulsas]
        .filter((o) => !!o.boleto)
        .map(async (o) => [o.id, await urlArquivoOrdem(o.boleto)] as const)
    )
  )
  const fornecimentosComUrl = await Promise.all(
    fornecimentosBase.map(async (f) => ({
      ...f,
      notaUrl: await urlArquivoCompras(f.nota_fiscal_url),
      cancelamentoUrl: await urlArquivoCompras(f.cancelamento?.comprovanteUrl ?? null),
      ordem: f.ordem
        ? { ...f.ordem, notaUrl: await urlArquivoCompras(f.ordem.notaFiscal ?? null) }
        : null,
    }))
  )
  // Crédito de compras canceladas: o já abatido conta como lançado; o em
  // aberto com o fornecedor pode ser abatido no próximo pagamento.
  const abatidoPorFornecimento = new Map(
    await Promise.all(
      fornecimentosBase.map(
        async (f) =>
          [
            f.id,
            await creditoAbatidoNasOrdens(f.pagamentos.filter((o) => o.situacao !== "Cancelada").map((o) => o.id)),
          ] as const
      )
    )
  )
  const creditoPorFornecedor = new Map(
    operavel
      ? await Promise.all(
          [...new Set(fornecimentosBase.map((f) => f.fornecedor_id).filter((v): v is string => !!v))].map(
            async (id) => [id, (await creditosDoFornecedor(id)).reduce((s, c) => s + c.saldo, 0)] as const
          )
        )
      : []
  )
  // Compra de serviço: o RPA paga o fornecimento de autônomo (pessoa física).
  // Os sem ordem mostram "Emitir RPA" quando o prestador permite; os pagos
  // por RPA, o link do recibo.
  const servico = processo.e_produto === false && !montarLegado
  const rpaPorFornecimento = servico
    ? await rpasDosFornecimentos(fornecimentosComUrl.map((f) => f.id))
    : new Map<string, { id: string; numero: number | null; assinado: boolean; cancelado: boolean }>()
  // RPA emitido e ainda sem o recibo assinado: a compra recebe o anexo aqui.
  const rpasALinkar = [...rpaPorFornecimento.values()].filter((r) => !r.assinado).map((r) => r.id)
  // Composição do custo de cada RPA (líquido + retenções + INSS patronal).
  const custoRpa = rpaPorFornecimento.size ? await custosDosRpas([...rpaPorFornecimento.keys()]) : new Map()
  const rpaComLink = await rpasComLinkPendente(rpasALinkar)
  const situacaoOc = await situacaoOrdensCompra(fornecimentosComUrl.map((f) => f.id))
  const emitirRpa = new Set<string>()
  if (servico && podeAjustar && !processo.cancelado) {
    for (const f of fornecimentosComUrl) {
      // Com ordem, só a que espera o documento fiscal (compra paga por RPA).
      if (f.ordem && f.ordem.situacao !== "Aguardando documento fiscal") continue
      const c = await compraDoRpa(f.id)
      if (c && !c.impedimento) emitirRpa.add(f.id)
    }
  }
  // Comprovante de pagamento de cada ordem (link e envio ao fornecedor).
  const comprovantes = await comprovantesDasOrdens(processo.id, [
    ...fornecimentosBase.flatMap((f) => f.pagamentos.map((o) => o.id)),
    ...ordensAvulsas.map((o) => o.id),
  ])
  const avulsasComUrl = await Promise.all(
    ordensAvulsas.map(async (o) => ({
      ...o,
      notaUrl: await urlArquivoCompras(o.notaFiscal ?? null),
      boletoUrl: boletosDasOrdens.get(o.id) ?? null,
    }))
  )

  // Linha do tempo: da solicitação ao recebimento, somando os fornecimentos.
  const ordensVivas = [...fornecimentosComUrl.flatMap((f) => f.pagamentos), ...ordensAvulsas].filter(
    (o) => o.situacao !== "Cancelada" && o.situacao !== "Estornado"
  )
  const contar = (n: number, total: number, rotulo: string) => (total > 1 ? `${n} de ${total} ${rotulo}` : null)
  // Devolvidas pelo avaliador: o motivo no topo, com as saídas (16/11/2026).
  const devolvidas = ordensVivas.filter((o) => o.situacao === "Aguardando informações")
  const comDocumento = fornecimentosComUrl.filter(
    (f) => !!f.nota_fiscal_url || !!rpaPorFornecimento.get(f.id)?.assinado || f.pagamentos.some((o) => !!o.notaFiscal)
  ).length
  const autorizadas = ordensVivas.filter((o) => o.autorizado || o.situacao === "Paga").length
  const pagas = ordensVivas.filter((o) => o.situacao === "Paga").length
  const recebidos = fornecimentosComUrl.filter((f) => f.recebido).length
  const comComprovante = ordensVivas.filter((o) => comprovantes.has(o.id))
  const comprovantesEnviados = comComprovante.filter((o) => comprovantes.get(o.id)?.enviado).length
  const etapas: EtapaProcesso[] = [
    { titulo: "Solicitação", feita: true, detalhe: formatarData(processo.created_at) },
    ...(processo.aquisicao_direta === true
      ? []
      : [
          {
            titulo: "Cotação",
            feita: processo.comprado || !!processo.cotacao_termino,
            detalhe: processo.em_cotacao ? "aberta" : processo.cotacao_termino ? formatarData(processo.cotacao_termino) : null,
          },
        ]),
    { titulo: "Compra", feita: processo.comprado, detalhe: processo.compra_data ? formatarData(processo.compra_data) : null },
    {
      titulo: "Documento fiscal",
      feita: fornecimentosComUrl.length > 0 && comDocumento === fornecimentosComUrl.length,
      detalhe:
        contar(comDocumento, fornecimentosComUrl.length, "fornecimentos") ??
        (rpaPorFornecimento.size ? ([...rpaPorFornecimento.values()].every((r) => r.assinado) ? "RPA assinado" : "RPA a assinar") : null),
    },
    {
      titulo: "Autorização",
      feita: ordensVivas.length > 0 && autorizadas === ordensVivas.length,
      detalhe: contar(autorizadas, ordensVivas.length, "ordens"),
    },
    {
      titulo: "Pagamento",
      feita: ordensVivas.length > 0 && pagas === ordensVivas.length,
      detalhe: contar(pagas, ordensVivas.length, "ordens"),
    },
    ...(comComprovante.length
      ? [
          {
            titulo: "Comprovante enviado",
            feita: comprovantesEnviados === comComprovante.length,
            detalhe: contar(comprovantesEnviados, comComprovante.length, "comprovantes"),
          },
        ]
      : []),
    {
      titulo: "Recebimento",
      feita: fornecimentosComUrl.length > 0 ? recebidos === fornecimentosComUrl.length : processo.recebido,
      detalhe: contar(recebidos, fornecimentosComUrl.length, "fornecimentos"),
    },
  ]

  const escolhidas = processo.propostas.filter((p) => p.escolhida)
  const totalEscolhidas = escolhidas.reduce(
    (s, p) => s + (p.valor_proposta ?? 0),
    0
  )

  return (
    <>
      <div>
        <VoltarLista
          chave="compras-lista"
          base="/painel/compras/processos"
          rotulo="Processos de compra"
          alternativas={[
            { base: "/painel/compras/minhas", rotulo: "Minhas solicitações" },
            { base: "/painel/compras/comprador", rotulo: "Área do comprador" },
            { base: "/painel/compras/recebimentos", rotulo: "Recebimentos" },
            { base: "/painel/compras/notas-a-receber", rotulo: "Notas a receber" },
          ]}
          padrao={{ href: "/painel/compras", rotulo: "Aquisição" }}
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight tabular-nums">
              Processo {processo.codigo ?? "(sem código)"}
            </h1>
            <SituacaoProcessoBadge situacao={processo.situacao} />
            <AquisicaoBadge direta={processo.aquisicao_direta} />
            {processo.legado && <Badge variant="outline">Migrado do Bubble</Badge>}
          </div>
          <div className="flex flex-wrap gap-2">
            {podeEditar && (
              <Button asChild variant="outline">
                <Link href={`/painel/compras/${processo.id}/editar`}>
                  <Pencil />
                  Editar compra
                </Link>
              </Button>
            )}
            {/* Repetir compra (17/11/2026): a nova abre com o que se repete. */}
            {podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", ["aquisicoes_compra_direta"]) &&
              !processo.legado && (
                <Button asChild variant="outline">
                  <Link href={`/painel/compras/nova?repetir=${processo.id}`}>
                    <CopyPlus />
                    Repetir compra
                  </Link>
                </Button>
              )}
            {podeCancelar && <CancelarProcessoBotao processoId={processo.id} />}
            {lancamento && (
              <CancelarLancamentoBotao
                processoId={processo.id}
                bloqueio={lancamento.bloqueio}
                ordens={resumoDasOrdens(lancamento.ordens)}
                avisos={lancamento.avisos}
              />
            )}
          </div>
        </div>
        <p className="text-muted-foreground mt-1 text-xs">
          Registrado em {formatarDataHora(processo.created_at)}
        </p>
      </div>

      {valorConta?.motivo && (
        <ValorSuspeito
          processoId={processo.id}
          valorCompra={valorConta.valorCompra}
          valorOrdens={valorConta.valorOrdens}
          motivo={valorConta.motivo}
          podeCorrigir={podeAjustar}
        />
      )}
      {valor_corrigido === "1" && !valorConta?.motivo && (
        <Alert variant="success">
          <AlertDescription>
            Valor da compra corrigido para o das ordens. Os indicadores de Aquisição já contam o valor novo.
          </AlertDescription>
        </Alert>
      )}
      {reenviada === "1" && (
        <Alert variant="success">
          <AlertDescription>Ordem reenviada para autorização, com a sua resposta.</AlertDescription>
        </Alert>
      )}
      {devolvidas.map((o) => (
        <OrdemDevolvida
          key={o.id}
          processoId={processo.id}
          ordemId={o.id}
          codigo={o.codigo}
          motivo={o.devolucaoMotivo ?? null}
          devolvidaPor={o.autorizadorNome}
          devolvidaEm={o.autorizacao_data ? formatarData(o.autorizacao_data) : null}
          podeEditar={podeEditar}
          podeReenviar={podeAjustar}
        />
      ))}
      {processo.cancelado && (
        <Alert variant="destructive">
          <AlertDescription>
            <span>
              Solicitação cancelada
              {processo.cancelado_quando ? ` em ${formatarData(processo.cancelado_quando)}` : ""}
              {processo.canceladoPorNome ? ` por ${processo.canceladoPorNome}` : ""}.
              {processo.cancelado_motivo ? (
                <>
                  {" "}
                  Motivo: <strong>{processo.cancelado_motivo}</strong>
                </>
              ) : null}
            </span>
          </AlertDescription>
        </Alert>
      )}
      {criado === "1" && (
        <Alert variant="success">
          <AlertDescription>Processo registrado.</AlertDescription>
        </Alert>
      )}
      {editada === "1" && (
        <Alert variant="success">
          <AlertDescription>
            Compra editada. A auditoria analisou de novo e os alertas da ordem foram atualizados.
          </AlertDescription>
        </Alert>
      )}
      {salvo === "1" && (
        <Alert variant="success">
          <AlertDescription>Alteração salva.</AlertDescription>
        </Alert>
      )}

      <LinhaDoTempoProcesso etapas={etapas} cancelado={processo.cancelado} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Solicitação</CardTitle>
        </CardHeader>
        <CardContent>
          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Campo rotulo="Produto ou serviço" colSpan>
              <span className="whitespace-pre-wrap">
                {processo.produto ?? (
                  <span className="text-muted-foreground">
                    (veio do sistema anterior sem descrição)
                  </span>
                )}
              </span>
            </Campo>
            <Campo rotulo="Tipo">
              {processo.e_produto === null
                ? "—"
                : processo.e_produto
                  ? "Bem / produto"
                  : "Prestação de serviço"}
            </Campo>
            <Campo rotulo="Departamento solicitante">
              {processo.departamentoNome ?? "—"}
            </Campo>
            <Campo rotulo="Centro de custo">
              {processo.centroCustoNome ?? "—"}
            </Campo>
            <Campo rotulo="Vinculado a projeto">
              {processo.projetoNome ?? "Não há"}
            </Campo>
            {processo.contrato_id && (
              <Campo rotulo="No âmbito do contrato">
                <Link href={`/painel/compras/contratos/${processo.contrato_id}`} className="text-primary hover:underline">
                  {processo.contratoNome ?? "(contrato)"}
                </Link>
              </Campo>
            )}
            {processo.entrega_no_ato ? (
              <Campo rotulo="Entrega">No ato da compra</Campo>
            ) : (
              <>
                <Campo rotulo="Limite para receber">
                  {formatarData(processo.data_limite)}
                </Campo>
                <Campo rotulo="Local para receber">
                  {processo.local_entrega ?? "Não informado"}
                </Campo>
              </>
            )}
            {ehDispensa(processo.proposta_unica_justificativa) && (
              <Campo rotulo="Cotação dispensada" colSpan>
                <span className="whitespace-pre-wrap">
                  {processo.proposta_unica_justificativa!.replace(/^Dispensa de cotação — /, "")}
                </span>
              </Campo>
            )}
            {processo.observacao && (
              <Campo rotulo="Observações" colSpan>
                <span className="whitespace-pre-wrap">{processo.observacao}</span>
              </Campo>
            )}
          </dl>
        </CardContent>
      </Card>

      {(processo.aquisicao_direta !== true ||
        processo.propostas.length > 0) && (
        <Card>
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Cotação</CardTitle>
                <CardDescription>
                  {processo.aquisicao_direta === true
                    ? "Orçamentos de outros fornecedores, registrados com a aquisição direta"
                    : processo.em_cotacao
                    ? `Aberta${processo.cotacaoResponsavelNome ? ` — responsável ${processo.cotacaoResponsavelNome}` : ""}${processo.cotacao_inicio ? `, desde ${formatarData(processo.cotacao_inicio)}` : ""}`
                    : processo.cotacao_termino
                      ? `Encerrada em ${formatarData(processo.cotacao_termino)}${processo.cotacaoResponsavelNome ? ` — responsável ${processo.cotacaoResponsavelNome}` : ""}`
                      : "Ainda não iniciada"}
                </CardDescription>
              </div>
              {operavel && !processo.comprado && (
                <div className="flex gap-2">
                  {!processo.em_cotacao && !processo.cotacao_termino && (
                    <BotaoAcaoProcesso
                      acao="iniciarCotacao"
                      campos={{ processo_id: processo.id }}
                      variant="default"
                    >
                      Iniciar cotação
                    </BotaoAcaoProcesso>
                  )}
                  {processo.em_cotacao && (
                    <BotaoAcaoProcesso
                      acao="encerrarCotacao"
                      campos={{ processo_id: processo.id }}
                      confirmacao="Encerrar a cotação com as propostas escolhidas?"
                      variant="default"
                    >
                      Encerrar cotação
                    </BotaoAcaoProcesso>
                  )}
                  {!processo.em_cotacao && processo.cotacao_termino && (
                    <BotaoAcaoProcesso
                      acao="reabrirCotacao"
                      campos={{ processo_id: processo.id }}
                      confirmacao="Reabrir a cotação deste processo?"
                    >
                      Reabrir
                    </BotaoAcaoProcesso>
                  )}
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="grid gap-4">
            {propostasComUrl.length === 0 ? (
              <p className="text-muted-foreground text-sm">
                Nenhuma proposta registrada.
              </p>
            ) : (
              <ul className="grid gap-2">
                {propostasComUrl.map((p) => (
                  <li
                    key={p.id}
                    className={`flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm ${p.escolhida ? "border-success/40 bg-success/10" : "border-border"}`}
                  >
                    <div className="min-w-0">
                      <p className="font-medium">
                        {p.fornecedorNome ?? "(fornecedor não informado)"}
                        {p.fornecedorBloqueado && (
                          <Badge variant="warning" className="ml-2">
                            Fornecedor bloqueado
                          </Badge>
                        )}
                      </p>
                      <p className="text-muted-foreground mt-0.5 flex flex-wrap gap-x-3 text-xs">
                        <span className="tabular-nums">
                          {formatarMoeda(p.valor_proposta)}
                        </span>
                        {p.forma_pagamento && <span>{p.forma_pagamento}</span>}
                        <span>
                          {p.previsao_entrega
                            ? `entrega prevista ${formatarData(p.previsao_entrega)}`
                            : "previsão de entrega não informada"}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {p.arquivoUrl && (
                        <Button variant="ghost" size="sm" asChild>
                          <a
                            href={p.arquivoUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <FileText />
                            PDF
                          </a>
                        </Button>
                      )}
                      {p.escolhida ? (
                        <>
                          <Badge variant="success">Escolhida</Badge>
                          {operavel && !processo.comprado && (
                            <BotaoAcaoProcesso
                              acao="escolherProposta"
                              campos={{
                                processo_id: processo.id,
                                proposta_id: p.id,
                                escolher: "0",
                              }}
                              variant="ghost"
                            >
                              Desfazer
                            </BotaoAcaoProcesso>
                          )}
                        </>
                      ) : (
                        operavel &&
                        !processo.comprado && (
                          <>
                            <BotaoAcaoProcesso
                              acao="escolherProposta"
                              campos={{
                                processo_id: processo.id,
                                proposta_id: p.id,
                                escolher: "1",
                              }}
                            >
                              Escolher
                            </BotaoAcaoProcesso>
                            <BotaoAcaoProcesso
                              acao="removerProposta"
                              campos={{
                                processo_id: processo.id,
                                proposta_id: p.id,
                              }}
                              confirmacao="Remover esta proposta?"
                              variant="ghost"
                            >
                              Remover
                            </BotaoAcaoProcesso>
                          </>
                        )
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {podeCotacaoRapida && (
              <>
                <Separator />
                <CotacaoRapidaForm processoId={processo.id} fornecedores={fornecedores} regra={regraUnica} />
              </>
            )}

            {operavel && processo.em_cotacao && (
              <>
                <Separator />
                <PropostaNovaForm
                  processoId={processo.id}
                  fornecedores={fornecedores}
                />
              </>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Compra</CardTitle>
          {processo.comprado ? (
            <CardDescription>
              Comprado
              {processo.compradoPorNome ? ` por ${processo.compradoPorNome}` : ""}
              {processo.compra_data
                ? ` em ${formatarData(processo.compra_data)}`
                : ""}{" "}
              · total {formatarMoeda(processo.compra_valor)}
            </CardDescription>
          ) : (
            <CardDescription>
              {escolhidas.length > 0
                ? `${escolhidas.length} proposta(s) escolhida(s) · total ${formatarMoeda(totalEscolhidas)}`
                : "Aguardando cotação e escolha de propostas"}
            </CardDescription>
          )}
        </CardHeader>
        <CardContent className="grid min-w-0 gap-4 [&>*]:min-w-0">
          {!processo.comprado &&
            operavel &&
            escolhidas.length > 0 &&
            !processo.em_cotacao && (
              <RegistrarCompraForm
                processoId={processo.id}
                resumo={`Serão criados ${escolhidas.length} fornecimento(s), total ${formatarMoeda(totalEscolhidas)}.`}
                justificativaAcimaDe={
                  processo.aquisicao_direta === false &&
                  pedeJustificativaPropostaUnica(regraUnica, fornecedoresQueCotaram(processo.propostas), totalEscolhidas)
                    ? regraUnica.limite
                    : null
                }
              />
            )}

          {fornecimentosComUrl.length === 0 &&
            processo.fornecimentos !== null &&
            processo.comprado && (
              <p className="text-muted-foreground text-sm">
                {processo.legado && !processo.compra_fornecedor_id
                  ? "Processo migrado do Bubble sem o fornecedor da compra — sem ele não há onde lançar pagamentos."
                  : "Nenhum fornecimento registrado."}
              </p>
            )}
          {processo.fornecimentos === null && (
            <Alert variant="warning">
              <AlertDescription>
                {/* Falta supabase/compras.sql. */}
                Os desdobramentos de fornecimento ainda não estão ativados nesta instalação. Avise o suporte do Confluir.
              </AlertDescription>
            </Alert>
          )}

          {/* Cada fornecimento em duas colunas: à esquerda o que foi comprado (e
              recebido), à direita como se paga (RPA e ordens). O custo do RPA,
              quando há, fecha o bloco na largura toda. */}
          {fornecimentosComUrl.map((f, i) => {
            const rpa = rpaPorFornecimento.get(f.id)
            const custo = processo.cancelado ? undefined : custoRpa.get(f.id)
            // Vários pagamentos por fornecimento: o que falta lançar em ordens.
            const lancado =
              f.pagamentos
                .filter((o) => o.situacao !== "Cancelada")
                .reduce((s, o) => s + (o.valor_inicial_cobranca ?? 0), 0) + (abatidoPorFornecimento.get(f.id) ?? 0)
            const restante = f.valor === null ? null : Math.round((f.valor - lancado) * 100) / 100
            const falta = restante === null || restante > 0.005
            const excedeu = restante !== null && restante < -0.005
            return (
              <section key={f.id} className="border-border min-w-0 overflow-hidden rounded-md border">
                <header className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                  <p className="min-w-0 text-sm font-medium">
                    <span className="text-muted-foreground font-normal">Fornecimento {i + 1} · </span>
                    {f.marketplace ? (
                      <>
                        {f.vendedorNome ?? <span className="text-muted-foreground">vendedor a identificar</span>}
                        <span className="text-muted-foreground font-normal">, comprado através de </span>
                        {f.fornecedorNome}
                      </>
                    ) : (
                      (f.fornecedorNome ?? "(sem fornecedor)")
                    )}
                    {f.marketplace && (
                      <Badge variant="info" className="ml-2 align-middle">
                        Marketplace
                      </Badge>
                    )}
                  </p>
                  <div className="flex items-center gap-2">
                    <span className="text-base font-semibold tabular-nums">{formatarMoeda(f.valor)}</span>
                    {f.cancelamento && !f.cancelamento.parcial ? (
                      <Badge variant="warning">Cancelada pelo vendedor</Badge>
                    ) : f.recebido ? (
                      <Badge variant="success">Recebido</Badge>
                    ) : (
                      <Badge variant="info">A receber</Badge>
                    )}
                  </div>
                </header>

                <div className="divide-border grid min-w-0 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                  {/* Esquerda: a compra e o recebimento. */}
                  <div className="grid min-w-0 content-start gap-3 p-4">
                    <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Compra e entrega</p>
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
                      {f.forma_pagamento && <Campo rotulo="Forma combinada">{f.forma_pagamento}</Campo>}
                      {f.data_compra && <Campo rotulo="Comprado em">{formatarData(f.data_compra)}</Campo>}
                      {f.compradorNome && <Campo rotulo="Comprador">{f.compradorNome}</Campo>}
                      {f.previsao_entrega && (
                        <Campo rotulo="Entrega prevista">{formatarData(f.previsao_entrega)}</Campo>
                      )}
                      {(f.notaUrl || (podeAjustar && !f.nota_a_receber) || (rpa && !f.notaUrl)) && (
                        <Campo rotulo="Documento fiscal">
                          <span className="inline-flex flex-wrap items-center gap-x-2">
                            {f.notaUrl ? (
                              <a href={f.notaUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                                Nota fiscal
                              </a>
                            ) : rpa ? (
                              <Link href={`/painel/compras/rpa/${rpa.id}`} className="text-primary hover:underline">
                                RPA nº {rpa.numero ?? "—"}
                              </Link>
                            ) : (
                              <span className="text-muted-foreground">Sem nota anexada</span>
                            )}
                            {podeAjustar && !f.nota_a_receber && (
                              <NotaFiscalIcone
                                processoId={processo.id}
                                alvo="compra"
                                id={f.id}
                                temNota={!!f.nota_fiscal_url}
                              />
                            )}
                            {podeAjustar && f.marketplace && !f.nota_a_receber && !processo.cancelado && (
                              <VincularVendedor
                                processoId={processo.id}
                                fornecimentoId={f.id}
                                fornecedores={vendedoresPossiveis}
                                vendedorAtual={f.vendedor_id}
                              />
                            )}
                          </span>
                        </Campo>
                      )}
                    </dl>
                    {f.nota_a_receber && !processo.cancelado && (
                      <div className="border-warning/40 bg-warning/5 flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
                        <span>
                          <strong>Nota fiscal a receber</strong>
                          {f.data_compra
                            ? diasDesde(f.data_compra) === 0
                              ? " desde hoje"
                              : ` há ${diasDesde(f.data_compra)} dia(s)`
                            : ""}{" "}
                          — a compra foi feita em {f.fornecedorNome}, e a nota vem do vendedor. A ordem segue
                          normalmente; anexe a nota quando ela chegar.
                        </span>
                        {podeAjustar && (
                          <span className="flex flex-wrap gap-2">
                          {!f.cancelamento && (
                          <RegistrarCancelamentoCompra
                            processoId={processo.id}
                            fornecimentoId={f.id}
                            valor={f.valor}
                            hoje={hojeSP()}
                          />
                          )}
                          <AnexarNotaMarketplace
                            processoId={processo.id}
                            fornecimentoId={f.id}
                            marketplace={{ id: f.fornecedor_id, nome: f.fornecedorNome ?? "marketplace" }}
                            fornecedores={vendedoresPossiveis}
                            vendedorAtual={f.vendedor_id}
                          />
                          </span>
                        )}
                      </div>
                    )}
                    {f.cancelamento ? (
                      <div className="border-warning/40 bg-warning/5 grid gap-1 rounded-lg border p-3 text-sm">
                        <p>
                          <strong>{f.cancelamento.parcial ? "Parte da compra cancelada pelo vendedor" : "Compra cancelada pelo vendedor"}</strong>
                          {f.cancelamento.data ? ` em ${formatarData(f.cancelamento.data)}` : ""} —{" "}
                          {f.cancelamento.parcial && f.cancelamento.valor !== null ? `${formatarMoeda(f.cancelamento.valor)} cancelados; ` : ""}
                          {f.cancelamento.parcial &&
                          [f.cancelamento.creditoUsadoObs, f.cancelamento.devolucaoRecebidaObs].some((o) => o?.includes("Abatido na ordem"))
                            ? "descontados da ordem ainda não paga"
                            : f.cancelamento.desfecho === "credito"
                              ? "virou crédito para compras futuras"
                              : "o dinheiro foi devolvido"}
                          {!f.cancelamento.parcial && f.cancelamento.valor !== null ? ` (${formatarMoeda(f.cancelamento.valor)})` : ""}.
                          {f.cancelamento.parcial && " O restante da compra segue normalmente."}
                        </p>
                        {f.cancelamento.obs && <p className="text-muted-foreground text-xs">{f.cancelamento.obs}</p>}
                        <p className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                          {f.cancelamento.registradoPorNome && <span>Registrado por {f.cancelamento.registradoPorNome}</span>}
                          {f.cancelamentoUrl && (
                            <a href={f.cancelamentoUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                              Comprovante do cancelamento
                            </a>
                          )}
                          {f.cancelamento.desfecho === "credito" &&
                            (f.cancelamento.creditoUsadoEm ? (
                              <span>
                                Crédito usado em {formatarData(f.cancelamento.creditoUsadoEm.slice(0, 10))}
                                {f.cancelamento.creditoUsadoObs ? ` — ${f.cancelamento.creditoUsadoObs}` : ""}
                              </span>
                            ) : (
                              <>
                                <Badge variant="info">Crédito em aberto</Badge>
                                {f.cancelamento.creditoValidade && (
                                  <span>válido até {formatarData(f.cancelamento.creditoValidade)}</span>
                                )}
                                {podeAjustar && <MarcarCreditoUsado processoId={processo.id} fornecimentoId={f.id} />}
                              </>
                            ))}
                          {f.cancelamento.desfecho === "devolucao" &&
                            (f.cancelamento.devolucaoRecebidaEm ? (
                              <span>
                                Devolução recebida em {formatarData(f.cancelamento.devolucaoRecebidaEm.slice(0, 10))}
                                {f.cancelamento.devolucaoRecebidaObs ? ` — ${f.cancelamento.devolucaoRecebidaObs}` : ""}
                              </span>
                            ) : (
                              <Badge variant="warning">Devolução a receber (Financeiro › Conciliação)</Badge>
                            ))}
                          {podeAjustar && <DesfazerCancelamentoCompra processoId={processo.id} fornecimentoId={f.id} />}
                        </p>
                      </div>
                    ) : (
                      podeAjustar &&
                      processo.comprado &&
                      !processo.cancelado &&
                      !f.nota_a_receber && (
                        <div className="flex justify-start">
                          <RegistrarCancelamentoCompra
                            processoId={processo.id}
                            fornecimentoId={f.id}
                            valor={f.valor}
                            hoje={hojeSP()}
                          />
                        </div>
                      )
                    )}
                    {/* Ordem de compra ao fornecedor (o fornecimento montado do legado ainda não existe no
                        banco; no marketplace o pedido é feito na própria plataforma). */}
                    {f.id !== FORNECIMENTO_LEGADO && !f.marketplace && !processo.cancelado && (
                      <OrdemCompraAcoes
                        processoId={processo.id}
                        fornecimentoId={f.id}
                        fornecedorId={f.fornecedor_id ?? null}
                        destinatarios={situacaoOc.get(f.id)?.destinatarios ?? []}
                        enviada={
                          situacaoOc.get(f.id)?.enviadaEm
                            ? { em: situacaoOc.get(f.id)!.enviadaEm!, para: situacaoOc.get(f.id)!.enviadaPara }
                            : null
                        }
                        podeEnviar={podeAjustar}
                      />
                    )}
                    {f.recebido ? (
                      <p className="text-muted-foreground text-sm">
                        Recebido
                        {f.recebidoPorNome ? ` por ${f.recebidoPorNome}` : ""}
                        {f.recebimento_data ? ` em ${formatarData(f.recebimento_data)}` : ""}
                        {f.recebimento_de_acordo === true && ", fornecimento considerado adequado à solicitação"}
                        {f.recebimento_de_acordo === false && ", com ressalvas no fornecimento"}
                        {f.recebimento_observacao && <> · Observação: {f.recebimento_observacao}</>}
                      </p>
                    ) : (
                      podeReceber &&
                      !(f.cancelamento && !f.cancelamento.parcial) && (
                        <>
                          <Separator />
                          <RecebimentoForm processoId={processo.id} fornecimentoId={f.id} />
                        </>
                      )
                    )}
                  </div>

                  {/* Direita: o pagamento — o RPA (documento fiscal do autônomo) e as ordens. */}
                  <div className="bg-muted/30 @container grid min-w-0 content-start gap-3 p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Pagamento</p>
                      {f.pagamentos.length > 0 && f.valor !== null && !excedeu && (
                        <p className="text-muted-foreground text-xs">
                          {formatarMoeda(lancado)} de {formatarMoeda(f.valor)}
                          {falta && restante !== null ? ` — falta lançar ${formatarMoeda(restante)}` : " — valor todo lançado"}
                        </p>
                      )}
                    </div>

                    {rpa && (
                      <div className="bg-background grid gap-2 rounded-lg border p-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 font-medium">
                            <FileText className="text-muted-foreground size-4" />
                            <Link href={`/painel/compras/rpa/${rpa.id}`} className="text-primary hover:underline">
                              RPA nº {rpa.numero ?? "—"}
                            </Link>
                          </span>
                          {rpa.cancelado ? (
                            <Badge variant="secondary">Cancelado</Badge>
                          ) : rpa.assinado ? (
                            <Badge variant="success">Assinado</Badge>
                          ) : (
                            <Badge variant="warning">Aguardando assinatura</Badge>
                          )}
                        </div>
                        {custo?.cancelado ? (
                          <p className="text-muted-foreground text-xs">
                            Ordem {custo.ordemSituacao === "Estornado" ? "estornada" : "cancelada"}: os impostos deste
                            RPA são desconsiderados.
                          </p>
                        ) : custo && (
                          <p className="text-muted-foreground text-xs tabular-nums">
                            Líquido ao prestador {formatarMoeda(custo.liquido)} · bruto {formatarMoeda(custo.bruto)} ·
                            custo total {formatarMoeda(custo.custoTotal)}
                          </p>
                        )}
                        {!rpa.assinado && !rpa.cancelado && podeAjustar && !processo.cancelado && (
                          <div className="grid gap-2">
                            <p className="text-muted-foreground text-xs">
                              Falta o recibo assinado pelo prestador. Anexe o assinado no papel ou pelo gov.br, ou
                              envie o link por e-mail na{" "}
                              <Link href={`/painel/compras/rpa/${rpa.id}`} className="text-primary hover:underline">
                                página do RPA
                              </Link>
                              .{rpaComLink.has(rpa.id) ? " Há um link enviado aguardando a assinatura." : ""}
                            </p>
                            <div>
                              <AnexarRpaAssinadoBotao id={rpa.id} numero={rpa.numero} linkPendente={rpaComLink.has(rpa.id)} />
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {emitirRpa.has(f.id) && (
                      <div className="bg-background grid gap-2 rounded-lg border p-3 text-sm">
                        <p className="text-muted-foreground">
                          {f.ordem ? (
                            <>
                              Prestador autônomo: emita o <strong>RPA</strong>, que é o documento fiscal desta
                              compra. A forma de pagamento já está na ordem; ela segue para autorização quando o
                              prestador assinar o recibo.
                            </>
                          ) : (
                            <>
                              Prestador autônomo: pague por <strong>RPA</strong> — os dados vêm desta compra, falta
                              só o pagamento. O valor da compra passa a ser o líquido do recibo.
                            </>
                          )}
                        </p>
                        <div>
                          <Button asChild size="sm">
                            <Link href={`/painel/compras/rpa/novo?fornecimento=${f.id}`}>
                              <FileText />
                              Emitir RPA
                            </Link>
                          </Button>
                        </div>
                      </div>
                    )}

                    {f.pagamentos.length > 0 && (
                      <div className="divide-border grid min-w-0 divide-y">
                        {f.pagamentos.map((o) => (
                          <div key={o.id} className="py-2 first:pt-0 last:pb-0">
                            <LinhaOrdem
                              ordem={{
                                ...o,
                                notaUrl: notasDasOrdens.get(o.id) ?? null,
                                boletoUrl: boletosDasOrdens.get(o.id) ?? null,
                              }}
                              processoId={processo.id}
                              podeAjustar={podeAjustar}
                              comprovante={comprovantes.get(o.id)}
                              alcada={alcada}
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    {excedeu && f.valor !== null && (
                      <Alert variant="warning">
                        <AlertDescription>
                          As cobranças somam <strong>{formatarMoeda(lancado)}</strong>, acima do valor da compra (
                          {formatarMoeda(f.valor)}) em <strong>{formatarMoeda(-restante!)}</strong>. As ordens levam o
                          apontamento na auditoria.
                        </AlertDescription>
                      </Alert>
                    )}
                    {operavel ? (
                      <GerarOrdemForm
                        processoId={processo.id}
                        fornecimentoId={f.id}
                        valorRestante={falta ? restante : null}
                        novo={f.pagamentos.length > 0}
                        fornecedorId={f.fornecedor_id ?? ""}
                        formaPadrao={f.forma_pagamento}
                        cartoes={cartoes}
                        caixas={caixas}
                        creditoDisponivel={creditoPorFornecedor.get(f.fornecedor_id ?? "") ?? 0}
                      />
                    ) : f.pagamentos.length === 0 ? (
                      <p className="text-muted-foreground text-sm">Ordem de pagamento ainda não gerada.</p>
                    ) : null}
                  </div>
                </div>

                {custo && (
                  <div className="border-t p-4">
                    <CustoDoRpa custo={custo} />
                  </div>
                )}
              </section>
            )
          })}

          {avulsasComUrl.length > 0 && (
            <div className="grid gap-2">
              <p className="text-muted-foreground text-xs font-medium uppercase">
                Cobranças do processo
              </p>
              {avulsasComUrl.map((o) => (
                <LinhaOrdem
                  key={o.id}
                  ordem={o}
                  processoId={processo.id}
                  podeAjustar={podeAjustar}
                  comprovante={comprovantes.get(o.id)}
                  alcada={alcada}
                />
              ))}
            </div>
          )}

          {processo.legado && processo.recebido && !montarLegado && fornecimentosComUrl.length === 0 && (
            <p className="text-muted-foreground text-sm">
              Recebimento (legado): {formatarData(processo.recebimento_data)}
            </p>
          )}
        </CardContent>
      </Card>
    </>
  )
}
