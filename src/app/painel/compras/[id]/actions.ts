"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import type { EstadoComApontamentos } from "@/lib/auditoria-confirmacao"
import { lerConfirmacao } from "@/lib/db/ordens-verificacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { FILTROS_RECEBIMENTOS, FORMAS_PAGAMENTO_COMPRAS, type FormaPagamentoCompras } from "@/lib/compras-constantes"
import { lerPagamentoOrdemFutura } from "@/lib/db/compras-pagamento-form"
import {
  meiosPagamentoFornecedor,
  type ContaFornecedor,
  type PixFornecedor,
} from "@/lib/db/compras-pagamento"
import {
  adicionarProposta,
  buscarProcesso,
  cotacaoRapida,
  fornecedoresQueCotaram,
  pedeJustificativaPropostaUnica,
  regraPropostaUnica,
  salvarJustificativaPropostaUnica,
  type PropostaRapida,
  cancelarProcesso,
  definirEscolhaProposta,
  encerrarCotacao,
  FORNECIMENTO_LEGADO,
  gerarOrdemFornecimento,
  materializarFornecimentoLegado,
  hojeSP,
  iniciarCotacao,
  reabrirCotacao,
  registrarCompra,
  registrarRecebimento,
  removerProposta,
  subirComprovanteCompras,
  subirPdfCompras,
} from "@/lib/db/compras"
import { compraNoEscopo, escopoComprasDoUsuario } from "@/lib/db/compras-acesso"
import { trocarCodigoPix, trocarNotaDaCompra, trocarNotaDaOrdem, usarValorDasOrdens } from "@/lib/db/compras-ajustes"
import { receberNotaMarketplace, vincularVendedor } from "@/lib/db/compras-marketplace"
import { marcarCreditoUsado, registrarCancelamentoCompra } from "@/lib/db/compras-cancelamento"
import { enviarOrdemCompra } from "@/lib/db/ordem-compra"
import { enviarComprovanteAoFornecedor } from "@/lib/db/comprovante-fornecedor"
import { podeAcessar } from "@/lib/permissoes"
import { parseValorBR } from "@/lib/valores"

function revalidarProcesso(id: string) {
  revalidatePath(`/painel/compras/${id}`)
  revalidatePath("/painel/compras")
  revalidatePath("/painel/compras/recebimentos")
  revalidatePath("/painel/compras/avaliacoes")
}

/**
 * Processo migrado do Bubble sem fornecimento: a tela mostra um montado a
 * partir do processo (id "legado"); no primeiro uso ele é gravado de verdade.
 */
async function fornecimentoReal(processoId: string, id: string): Promise<{ id?: string; erro?: string }> {
  return id === FORNECIMENTO_LEGADO ? materializarFornecimentoLegado(processoId) : { id }
}

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

/**
 * Operar o processo (cotar, escolher, comprar, gerar ordem). O comprador é o
 * setor central e opera qualquer processo; quem opera por "editar" fica nos
 * departamentos que alcança em Aquisição.
 */
async function requireOperacao(formData: FormData) {
  const sessao = await requirePermissao("aquisicoes_compras_edicao", ["aquisicoes_comprador"])
  if (!podeAcessar(sessao.permissoes, "aquisicoes_comprador")) {
    await garantirEscopoDoProcesso(sessao.usuario.id, texto(formData, "processo_id"))
  }
  return sessao
}

async function garantirEscopoDoProcesso(usuarioId: string, processoId: string) {
  const escopo = await escopoComprasDoUsuario(usuarioId)
  if (escopo.todos || !processoId) return
  const processo = await buscarProcesso(processoId)
  if (
    processo &&
    !compraNoEscopo(escopo, { departamentoId: processo.departamento_id, solicitanteId: processo.solicitante_id })
  ) {
    redirect("/painel/compras?fora=1")
  }
}

/**
 * Cancelar a solicitação: o solicitante (quem registrou), o comprador ou
 * quem opera Aquisição nos departamentos que alcança — sempre com o motivo.
 */
export async function cancelarProcessoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("aquisicoes_compras", [
    "aquisicoes_compras_edicao",
    "aquisicoes_comprador",
    "aquisicoes_compra_direta",
  ])
  const id = texto(formData, "processo_id")
  if (!id) return { erro: "Processo inválido." }
  const processo = await buscarProcesso(id)
  if (!processo) return { erro: "Processo não encontrado." }
  const ehSolicitante = !!processo.solicitante_id && processo.solicitante_id === sessao.usuario.id
  const ehComprador = podeAcessar(sessao.permissoes, "aquisicoes_comprador")
  if (!ehSolicitante && !ehComprador) {
    if (!podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao")) {
      return { erro: "Só o solicitante, o comprador ou quem opera Aquisição pode cancelar." }
    }
    await garantirEscopoDoProcesso(sessao.usuario.id, id)
  }
  const { erro } = await cancelarProcesso(id, sessao.usuario.id, texto(formData, "motivo"))
  if (erro) return { erro }
  revalidarProcesso(id)
  redirect(`/painel/compras/${id}?salvo=1`)
}

export async function iniciarCotacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireOperacao(formData)
  const id = texto(formData, "processo_id")
  if (!id) return { erro: "Processo inválido." }
  const { erro } = await iniciarCotacao(id, sessao.usuario.id)
  if (erro) return { erro }
  revalidarProcesso(id)
  redirect(`/painel/compras/${id}?salvo=1`)
}

export async function encerrarCotacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireOperacao(formData)
  const id = texto(formData, "processo_id")
  if (!id) return { erro: "Processo inválido." }
  const { erro } = await encerrarCotacao(id)
  if (erro) return { erro }
  revalidarProcesso(id)
  redirect(`/painel/compras/${id}?salvo=1`)
}

export async function reabrirCotacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireOperacao(formData)
  const id = texto(formData, "processo_id")
  if (!id) return { erro: "Processo inválido." }
  const { erro } = await reabrirCotacao(id)
  if (erro) return { erro }
  revalidarProcesso(id)
  redirect(`/painel/compras/${id}?salvo=1`)
}

export async function adicionarPropostaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Processo inválido." }
  const fornecedorId = texto(formData, "fornecedor_id")
  if (!fornecedorId) return { erro: "Busque e selecione o fornecedor." }
  const valor = parseValorBR(texto(formData, "valor"))
  if (valor === null || valor < 0) return { erro: "Informe o valor da proposta." }
  const formaBruta = texto(formData, "forma_pagamento")
  const forma = (FORMAS_PAGAMENTO_COMPRAS as readonly string[]).includes(
    formaBruta
  )
    ? formaBruta
    : null

  let arquivoUrl: string | null = null
  const arquivo = formData.get("arquivo")
  if (arquivo instanceof File && arquivo.size > 0) {
    const { caminho, erro } = await subirPdfCompras(
      `propostas/${processoId}`,
      arquivo
    )
    if (erro) return { erro }
    arquivoUrl = caminho ?? null
  }

  const { erro } = await adicionarProposta({
    processo_id: processoId,
    fornecedor_id: fornecedorId,
    valor,
    forma_pagamento: forma,
    previsao_entrega: dataISO(texto(formData, "previsao_entrega")),
    arquivo_url: arquivoUrl,
  })
  if (erro) return { erro }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

export async function removerPropostaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  const propostaId = texto(formData, "proposta_id")
  if (!processoId || !propostaId) return { erro: "Proposta inválida." }
  const { erro } = await removerProposta(propostaId)
  if (erro) return { erro }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

export async function escolherPropostaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  const propostaId = texto(formData, "proposta_id")
  if (!processoId || !propostaId) return { erro: "Proposta inválida." }
  const escolher = texto(formData, "escolher") === "1"
  const { erro } = await definirEscolhaProposta(
    propostaId,
    escolher,
    sessao.usuario.id
  )
  if (erro) return { erro }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

/** Justificativa da proposta única, se a regra da auditoria pedir. */
async function lerJustificativa(
  formData: FormData,
  numPropostas: number,
  valorCompra: number
): Promise<{ justificativa: string | null; erro?: string }> {
  const regra = await regraPropostaUnica()
  if (!pedeJustificativaPropostaUnica(regra, numPropostas, valorCompra)) return { justificativa: null }
  const j = texto(formData, "justificativa_proposta_unica").replace(/\s+/g, " ")
  if (j.length < 10) {
    return {
      justificativa: null,
      erro: `Uma só proposta acima de ${regra.limite.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}: explique por que não houve outras (pelo menos 10 caracteres).`,
    }
  }
  return { justificativa: j.slice(0, 1000) }
}

export async function registrarCompraAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Processo inválido." }
  const dataCompra = dataISO(texto(formData, "data_compra"))
  if (!dataCompra) return { erro: "Informe a data da compra." }
  const processo = await buscarProcesso(processoId)
  if (!processo) return { erro: "Processo não encontrado." }
  if (processo.aquisicao_direta === false) {
    const total = processo.propostas.filter((p) => p.escolhida).reduce((s, p) => s + (p.valor_proposta ?? 0), 0)
    const j = await lerJustificativa(formData, fornecedoresQueCotaram(processo.propostas), total)
    if (j.erro) return { erro: j.erro }
    if (j.justificativa) {
      const r = await salvarJustificativaPropostaUnica(processoId, j.justificativa)
      if (r.erro) return { erro: r.erro }
    }
  }
  const { erro } = await registrarCompra(
    processoId,
    sessao.usuario.id,
    dataCompra
  )
  if (erro) return { erro }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

/**
 * Cotação rápida: as propostas já consultadas, a escolhida e a compra num
 * envio só. Linhas sem fornecedor e sem valor são ignoradas.
 */
export async function cotacaoRapidaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Processo inválido." }
  const dataCompra = dataISO(texto(formData, "data_compra"))
  if (!dataCompra) return { erro: "Informe a data da compra." }
  const escolhidaIdx = texto(formData, "escolhida")
  const linhas = Number(texto(formData, "linhas")) || 0

  const propostas: (PropostaRapida & { arquivo?: File })[] = []
  for (let i = 0; i < Math.min(linhas, 10); i++) {
    const fornecedorId = texto(formData, `fornecedor_id_${i}`)
    const valorTexto = texto(formData, `valor_${i}`)
    if (!fornecedorId && !valorTexto) continue
    if (!fornecedorId) return { erro: `Proposta ${i + 1}: escolha o fornecedor.` }
    const valor = parseValorBR(valorTexto)
    if (valor === null || valor <= 0) return { erro: `Proposta ${i + 1}: informe o valor.` }
    const formaBruta = texto(formData, `forma_pagamento_${i}`)
    const arquivo = formData.get(`arquivo_${i}`)
    propostas.push({
      fornecedor_id: fornecedorId,
      valor,
      forma_pagamento: (FORMAS_PAGAMENTO_COMPRAS as readonly string[]).includes(formaBruta) ? formaBruta : null,
      previsao_entrega: dataISO(texto(formData, `previsao_entrega_${i}`)),
      arquivo_url: null,
      escolhida: escolhidaIdx === String(i),
      arquivo: arquivo instanceof File && arquivo.size > 0 ? arquivo : undefined,
    })
  }
  if (propostas.length === 0) return { erro: "Registre ao menos uma proposta." }
  const escolhida = propostas.find((p) => p.escolhida)
  if (!escolhida) return { erro: "Marque qual proposta foi escolhida." }

  const j = await lerJustificativa(formData, fornecedoresQueCotaram(propostas), escolhida.valor)
  if (j.erro) return { erro: j.erro }

  const enviados: string[] = []
  for (const p of propostas) {
    if (!p.arquivo) continue
    const { caminho, erro } = await subirPdfCompras(`propostas/${processoId}`, p.arquivo)
    if (erro) {
      if (enviados.length) await (await createAdminClient()).storage.from("compras").remove(enviados)
      return { erro }
    }
    if (caminho) {
      enviados.push(caminho)
      p.arquivo_url = caminho
    }
  }
  const { erro } = await cotacaoRapida({
    processoId,
    usuarioId: sessao.usuario.id,
    dataCompra,
    propostas: propostas.map((p) => ({
      fornecedor_id: p.fornecedor_id,
      valor: p.valor,
      forma_pagamento: p.forma_pagamento,
      previsao_entrega: p.previsao_entrega,
      arquivo_url: p.arquivo_url,
      escolhida: p.escolhida,
    })),
    justificativa: j.justificativa,
  })
  if (erro) {
    if (enviados.length) await (await createAdminClient()).storage.from("compras").remove(enviados)
    return { erro }
  }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

/**
 * Ordem de compra devolvida pelo avaliador, sem nada a mudar na compra:
 * quem lançou (ou quem opera a compra) responde e reenvia para autorização.
 * Se precisar mudar algo, o caminho é Editar compra, que reenvia ao salvar.
 */
export async function reenviarOrdemDevolvidaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("aquisicoes_compras_edicao", [
    "aquisicoes_compra_direta",
    "aquisicoes_comprador",
  ])
  const processoId = texto(formData, "processo_id")
  const ordemId = texto(formData, "ordem_id")
  const resposta = texto(formData, "resposta").replace(/\s+/g, " ")
  if (!processoId || !ordemId) return { erro: "Ordem inválida." }
  if (resposta.length < 10) return { erro: "Responda ao avaliador (pelo menos 10 caracteres)." }
  if (!podeAcessar(sessao.permissoes, "aquisicoes_comprador")) {
    await garantirEscopoDoProcesso(sessao.usuario.id, processoId)
  }
  const processo = await buscarProcesso(processoId)
  const daCompra = [
    ...(processo?.fornecimentos ?? []).flatMap((f) => f.pagamentos ?? []),
    ...(processo?.ordensAvulsas ?? []),
  ].some((o) => o.id === ordemId)
  if (!daCompra) return { erro: "A ordem não é desta compra." }
  const { reenviarParaAutorizacao } = await import("@/lib/db/ordens-ciclo")
  const { erro } = await reenviarParaAutorizacao(ordemId, sessao.usuario.id, resposta.slice(0, 1000))
  if (erro) return { erro }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?reenviada=1`)
}

export async function gerarOrdemAction(
  _prev: EstadoComApontamentos,
  formData: FormData
): Promise<EstadoComApontamentos> {
  const sessao = await requireOperacao(formData)
  const processoId = texto(formData, "processo_id")
  const pedido = texto(formData, "fornecimento_id")
  if (!processoId || !pedido) return { erro: "Fornecimento inválido." }
  const { id: fornecimentoId, erro: erroLegado } = await fornecimentoReal(processoId, pedido)
  if (erroLegado || !fornecimentoId) return { erro: erroLegado ?? "Fornecimento inválido." }

  const fornecimento = (await buscarProcesso(processoId))?.fornecimentos?.find((f) => f.id === fornecimentoId)
  if (!fornecimento) return { erro: "Fornecimento não encontrado neste processo." }

  const valorTexto = texto(formData, "valor")
  const valor = valorTexto ? parseValorBR(valorTexto) : null
  if (valorTexto && (valor === null || valor <= 0)) return { erro: "Informe um valor de pagamento válido." }

  // Cada pagamento tem a sua forma e o "para onde" dela (chave Pix, boleto…).
  const forma = texto(formData, "forma_pagamento")
  if (!(FORMAS_PAGAMENTO_COMPRAS as readonly string[]).includes(forma)) {
    return { erro: "Escolha a forma de pagamento." }
  }
  if (!fornecimento.fornecedor_id) return { erro: "O fornecimento não tem fornecedor." }
  const pagamento = await lerPagamentoOrdemFutura(
    formData,
    forma as FormaPagamentoCompras,
    fornecimento.fornecedor_id
  )
  if (pagamento.erro || !pagamento.detalhe) return { erro: pagamento.erro ?? "Dados de pagamento inválidos." }
  if ((pagamento.boletos?.length ?? 0) > 1) return { erro: "Anexe um boleto só — um por pagamento." }

  let notaFiscal: string | null = null
  const arquivo = formData.get("nota_fiscal")
  if (arquivo instanceof File && arquivo.size > 0) {
    const { caminho, erro } = await subirPdfCompras(
      `notas/${processoId}`,
      arquivo
    )
    if (erro) return { erro }
    notaFiscal = caminho ?? null
  }
  const boleto = pagamento.boletos?.[0]
  if (boleto) {
    const { caminho, erro } = await subirComprovanteCompras(`boletos/${processoId}`, boleto)
    if (erro || !caminho) {
      if (notaFiscal) await (await createAdminClient()).storage.from("compras").remove([notaFiscal])
      return { erro: erro ?? "Falha ao subir o boleto." }
    }
    pagamento.detalhe.arquivo_boleto = caminho
  }

  const { erro, apontamentos } = await gerarOrdemFornecimento(
    fornecimentoId,
    {
      vencimento: dataISO(texto(formData, "vencimento")),
      nota_fiscal_url: notaFiscal,
      valor,
      forma_pagamento: forma,
      detalhe: pagamento.detalhe,
      observacao: texto(formData, "observacao").replace(/\s+/g, " ").slice(0, 200) || null,
      abater_credito: texto(formData, "abater_credito") === "1",
      usuarioId: sessao.usuario.id,
    },
    lerConfirmacao(formData)
  )
  if (apontamentos || erro) {
    // Nada foi gravado: os arquivos sobem de novo no reenvio.
    const enviados = [notaFiscal, pagamento.detalhe.arquivo_boleto].filter((c): c is string => !!c)
    if (enviados.length) await (await createAdminClient()).storage.from("compras").remove(enviados)
    if (apontamentos) return { apontamentos }
    return { erro }
  }
  revalidarProcesso(processoId)
  redirect(`/painel/compras/${processoId}?salvo=1`)
}

/** Chaves Pix e contas do fornecedor, para a forma de cada pagamento. */
export async function meiosDoFornecedorProcesso(
  fornecedorId: string
): Promise<{ pix: PixFornecedor[]; contas: ContaFornecedor[] }> {
  await requirePermissao("aquisicoes_compras_edicao", ["aquisicoes_comprador"])
  if (!fornecedorId) return { pix: [], contas: [] }
  return meiosPagamentoFornecedor(fornecedorId)
}

export async function registrarRecebimentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("aquisicoes_recebimentos", [
    "aquisicoes_compras_edicao",
  ])
  const processoId = texto(formData, "processo_id")
  await garantirEscopoDoProcesso(sessao.usuario.id, processoId)
  const pedido = texto(formData, "fornecimento_id")
  if (!pedido) return { erro: "Fornecimento inválido." }
  const { id: fornecimentoId, erro: erroLegado } = processoId
    ? await fornecimentoReal(processoId, pedido)
    : { id: pedido, erro: undefined }
  if (erroLegado || !fornecimentoId) return { erro: erroLegado ?? "Fornecimento inválido." }
  const data = dataISO(texto(formData, "data")) ?? hojeSP()

  const { erro } = await registrarRecebimento(fornecimentoId, {
    recebedor_id: sessao.usuario.id,
    data,
    de_acordo: texto(formData, "de_acordo") === "on",
    observacao: texto(formData, "observacao") || null,
  })
  if (erro) return { erro }
  if (processoId) {
    revalidarProcesso(processoId)
    redirect(`/painel/compras/${processoId}?salvo=1`)
  }
  revalidatePath("/painel/compras/recebimentos")
  // Volta ao recorte da lista — só os filtros conhecidos (nada de URL livre).
  const recorte = new URLSearchParams(texto(formData, "recorte"))
  const volta = new URLSearchParams()
  for (const chave of FILTROS_RECEBIMENTOS) {
    const v = recorte.get(chave)
    if (v) volta.set(chave, v.slice(0, 200))
  }
  volta.set("salvo", "1")
  redirect(`/painel/compras/recebimentos?${volta}`)
}

// ── Ajustes do pagamento (código Pix e notas fiscais) ───────────────────────

/**
 * Quem opera o processo e quem registra aquisição direta ajustam o pagamento
 * — dentro dos departamentos que alcançam (o comprador, em qualquer um).
 */
async function requireAjustePagamento(formData: FormData) {
  const sessao = await requirePermissao("aquisicoes_compras_edicao", [
    "aquisicoes_comprador",
    "aquisicoes_compra_direta",
  ])
  if (!podeAcessar(sessao.permissoes, "aquisicoes_comprador")) {
    await garantirEscopoDoProcesso(sessao.usuario.id, texto(formData, "processo_id"))
  }
  return sessao
}

/** Novo código Pix copia e cola (o anterior expirou). */
export async function trocarCodigoPixAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const ordemId = texto(formData, "ordem_id")
  if (!processoId || !ordemId) return { erro: "Ordem inválida." }
  const { erro } = await trocarCodigoPix(processoId, ordemId, texto(formData, "pix_codigo"), sessao.usuario.id)
  if (erro) return { erro }
  revalidarProcesso(processoId)
  revalidatePath(`/painel/financeiro/ordens/${ordemId}`)
  return { ok: "Código Pix atualizado." }
}

/** Inclui ou troca a nota fiscal da compra (fornecimento) ou do pagamento (ordem). */
export async function trocarNotaFiscalAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const alvo = texto(formData, "alvo")
  const pedido = texto(formData, "id")
  if (!processoId || !pedido || (alvo !== "compra" && alvo !== "pagamento")) return { erro: "Pedido inválido." }
  const { id, erro: erroLegado } = alvo === "compra" ? await fornecimentoReal(processoId, pedido) : { id: pedido }
  if (erroLegado || !id) return { erro: erroLegado ?? "Pedido inválido." }
  const arquivo = formData.get("nota_fiscal")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo da nota (PDF ou foto)." }
  const { caminho, erro: erroUpload } = await subirComprovanteCompras(`notas/${processoId}`, arquivo)
  if (erroUpload || !caminho) return { erro: erroUpload ?? "Falha ao subir a nota." }

  const { erro } =
    alvo === "compra"
      ? await trocarNotaDaCompra(processoId, id, caminho, sessao.usuario.id)
      : await trocarNotaDaOrdem(processoId, id, caminho, sessao.usuario.id)
  if (erro) return { erro }
  revalidarProcesso(processoId)
  return { ok: "Nota fiscal salva." }
}

// ── Compra em marketplace: a nota do vendedor chega depois ───────────────────

/** Anexa a nota do vendedor e liga o vendedor ("XYZ, comprado através do …"). */
export async function anexarNotaMarketplaceAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const fornecimentoId = texto(formData, "fornecimento_id")
  if (!processoId || !fornecimentoId) return { erro: "Pedido inválido." }
  const vendedorId = texto(formData, "vendedor_id") || null
  if (!vendedorId) return { erro: "Identifique o vendedor (o emitente da nota)." }
  const arquivo = formData.get("nota_fiscal")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo da nota (PDF ou foto)." }
  const { caminho, erro: erroUpload } = await subirComprovanteCompras(`notas/${processoId}`, arquivo)
  if (erroUpload || !caminho) return { erro: erroUpload ?? "Falha ao subir a nota." }
  const { erro } = await receberNotaMarketplace({
    processoId,
    fornecimentoId,
    caminho,
    vendedorId,
    usuarioId: sessao.usuario.id,
  })
  if (erro) {
    await (await createAdminClient()).storage.from("compras").remove([caminho])
    return { erro }
  }
  revalidarProcesso(processoId)
  revalidatePath("/painel/compras/notas-a-receber")
  return { ok: "Nota anexada e vendedor vinculado." }
}

/** Liga (ou troca) o vendedor de uma compra em marketplace. */
export async function vincularVendedorAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const fornecimentoId = texto(formData, "fornecimento_id")
  const vendedorId = texto(formData, "vendedor_id")
  if (!processoId || !fornecimentoId) return { erro: "Pedido inválido." }
  if (!vendedorId) return { erro: "Escolha o vendedor." }
  const { erro } = await vincularVendedor({ processoId, fornecimentoId, vendedorId, usuarioId: sessao.usuario.id })
  if (erro) return { erro }
  revalidarProcesso(processoId)
  return { ok: "Vendedor vinculado." }
}

// ── Compra cancelada pelo vendedor: crédito ou devolução ─────────────────────

/**
 * O vendedor cancelou uma compra já feita. Registra o desfecho (crédito ou
 * devolução), tira a compra de Notas a receber, cancela as ordens não pagas e,
 * nas pagas, usa o comprovante como documento da despesa.
 */
export async function registrarCancelamentoCompraAction(
  _prev: EstadoForm & { avisos?: string[] },
  formData: FormData
): Promise<EstadoForm & { avisos?: string[] }> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Pedido inválido." }
  const real = await fornecimentoReal(processoId, texto(formData, "fornecimento_id"))
  if (real.erro || !real.id) return { erro: real.erro ?? "Fornecimento não encontrado." }
  const desfecho = texto(formData, "desfecho")
  if (desfecho !== "credito" && desfecho !== "devolucao") return { erro: "Escolha: crédito ou devolução do dinheiro." }
  const data = dataISO(texto(formData, "data"))
  if (!data) return { erro: "Informe a data do cancelamento." }
  const valorTexto = texto(formData, "valor")
  const valor = valorTexto ? parseValorBR(valorTexto) : null
  if (valorTexto && (valor === null || !Number.isFinite(valor) || valor <= 0)) return { erro: "Valor inválido." }
  if (desfecho === "credito" && valor === null) return { erro: "Informe o valor do crédito." }
  const parcial = texto(formData, "alcance") === "parcial"
  if (parcial && valor === null) return { erro: "Informe o valor da parte cancelada." }
  const obs = texto(formData, "obs") || null
  const creditoValidade = desfecho === "credito" ? dataISO(texto(formData, "credito_validade")) : null
  if (creditoValidade && creditoValidade < data) return { erro: "A validade do crédito é anterior à data do cancelamento." }

  let caminho: string | null = null
  const arquivo = formData.get("comprovante")
  if (arquivo instanceof File && arquivo.size > 0) {
    const r = await subirComprovanteCompras(`cancelamentos/${processoId}`, arquivo)
    if (r.erro || !r.caminho) return { erro: r.erro ?? "Falha ao subir o comprovante." }
    caminho = r.caminho
  }
  const r = await registrarCancelamentoCompra({
    processoId,
    fornecimentoId: real.id,
    desfecho,
    valor,
    data,
    obs,
    comprovante: caminho,
    usuarioId: sessao.usuario.id,
    creditoValidade,
    parcial,
  })
  if (r.erro) {
    if (caminho) await (await createAdminClient()).storage.from("compras").remove([caminho])
    return { erro: r.erro }
  }
  revalidarProcesso(processoId)
  revalidatePath("/painel/compras/notas-a-receber")
  revalidatePath("/painel/financeiro/ordens")
  // Devolução de compra paga em dinheiro volta ao caixa (10/12/2026).
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel/financeiro/caixas", "layout")
  return {
    ok: parcial
      ? "Cancelamento parcial registrado."
      : desfecho === "credito"
        ? "Cancelamento registrado; o crédito ficou em aberto."
        : "Cancelamento registrado.",
    avisos: r.avisos,
  }
}

/** Cancelamento registrado por engano: a compra volta a ser normal. */
export async function desfazerCancelamentoCompraAction(
  _prev: EstadoForm & { avisos?: string[] },
  formData: FormData
): Promise<EstadoForm & { avisos?: string[] }> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const fornecimentoId = texto(formData, "fornecimento_id")
  if (!processoId || !fornecimentoId) return { erro: "Pedido inválido." }
  const { desfazerCancelamentoCompra } = await import("@/lib/db/compras-cancelamento")
  const r = await desfazerCancelamentoCompra({
    processoId,
    fornecimentoId,
    motivo: texto(formData, "motivo"),
    usuarioId: sessao.usuario.id,
  })
  if (r.erro) return { erro: r.erro }
  revalidarProcesso(processoId)
  revalidatePath("/painel/compras/notas-a-receber")
  revalidatePath("/painel/financeiro/ordens")
  revalidatePath("/painel/financeiro/conciliacao")
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel/financeiro/caixas", "layout")
  return { ok: "Cancelamento desfeito.", avisos: r.avisos }
}

/** Crédito vencido sem uso: dado como perdido (sai da lista). */
export async function darCreditoComoPerdidoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const fornecimentoId = texto(formData, "fornecimento_id")
  if (!fornecimentoId) return { erro: "Pedido inválido." }
  const { darCreditoComoPerdido } = await import("@/lib/db/compras-cancelamento")
  const r = await darCreditoComoPerdido(fornecimentoId, sessao.usuario.id)
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/compras/notas-a-receber")
  const processoId = texto(formData, "processo_id")
  if (processoId) revalidarProcesso(processoId)
  return { ok: "Crédito dado como perdido." }
}

/** Crédito de compra cancelada usado numa compra nova. */
export async function marcarCreditoUsadoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const fornecimentoId = texto(formData, "fornecimento_id")
  const processoId = texto(formData, "processo_id")
  if (!fornecimentoId) return { erro: "Pedido inválido." }
  const r = await marcarCreditoUsado(fornecimentoId, texto(formData, "obs"), sessao.usuario.id)
  if (r.erro) return { erro: r.erro }
  if (processoId) revalidarProcesso(processoId)
  revalidatePath("/painel/compras/notas-a-receber")
  return { ok: "Crédito marcado como usado." }
}

// ── Ordem de compra ao fornecedor ────────────────────────────────────────────

/** Envia a ordem de compra do fornecimento (PDF anexo) ao e-mail do fornecedor. */
export async function enviarOrdemCompraAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const fornecimentoId = texto(formData, "fornecimento_id")
  if (!processoId || !fornecimentoId) return { erro: "Fornecimento inválido." }
  const { erro } = await enviarOrdemCompra(
    processoId,
    fornecimentoId,
    { email: texto(formData, "email"), mensagem: texto(formData, "mensagem") || null },
    sessao.usuario.id
  )
  if (erro) return { erro }
  revalidarProcesso(processoId)
  return { ok: "Ordem de compra enviada ao fornecedor." }
}

/** Comprovante de pagamento da ordem ao fornecedor (anexo), como a ordem de compra. */
export async function enviarComprovanteAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  const ordemId = texto(formData, "ordem_id")
  if (!processoId || !ordemId) return { erro: "Ordem inválida." }
  const { erro } = await enviarComprovanteAoFornecedor(
    processoId,
    ordemId,
    { email: texto(formData, "email"), mensagem: texto(formData, "mensagem") || null },
    sessao.usuario.id
  )
  if (erro) return { erro }
  revalidarProcesso(processoId)
  return { ok: "Comprovante enviado ao fornecedor." }
}

/** Valor da compra fora da escala das ordens (vírgula no lugar errado): passa a ser o das ordens. */
export async function usarValorDasOrdensAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireAjustePagamento(formData)
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Compra inválida." }
  const { erro } = await usarValorDasOrdens(processoId, sessao.usuario.id)
  if (erro) return { erro }
  revalidarProcesso(processoId)
  revalidatePath("/painel/compras")
  // O alerta some com o valor certo: o aviso de feito vem pela URL.
  redirect(`/painel/compras/${processoId}?valor_corrigido=1`)
}

/**
 * Cancelar lançamento (10/12/2026): compra lançada por engano. Quem lança
 * compras (no escopo do processo), o comprador ou o Financeiro. A compra do
 * setor de Aquisição exige mais que a permissão de aquisição direta.
 */
export async function cancelarLancamentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm & { avisos?: string[] }> {
  const sessao = await requirePermissao("aquisicoes_compras_edicao", [
    "aquisicoes_comprador",
    "aquisicoes_compra_direta",
    "financeiro_pagamento",
  ])
  const processoId = texto(formData, "processo_id")
  if (!processoId) return { erro: "Processo inválido." }
  if (!podeAcessar(sessao.permissoes, "aquisicoes_comprador") && !podeAcessar(sessao.permissoes, "financeiro_pagamento")) {
    await garantirEscopoDoProcesso(sessao.usuario.id, processoId)
  }
  const { cancelarLancamentoCompra, compraDoSetor } = await import("@/lib/db/compras-cancelar-lancamento")
  if (
    !podeAcessar(sessao.permissoes, "aquisicoes_compras_edicao", ["aquisicoes_comprador", "financeiro_pagamento"]) &&
    (await compraDoSetor(processoId))
  ) {
    return { erro: "Esta compra foi feita pelo setor de Aquisição: peça o cancelamento ao setor ou ao Financeiro." }
  }
  const r = await cancelarLancamentoCompra(processoId, sessao.usuario.id, texto(formData, "motivo"))
  if (r.erro) return { erro: r.erro }
  revalidarProcesso(processoId)
  revalidatePath("/painel/compras/notas-a-receber")
  revalidatePath("/painel/financeiro/ordens")
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel/financeiro/caixas", "layout")
  return { ok: "Lançamento cancelado: a compra e as ordens dela foram canceladas.", avisos: r.avisos }
}
