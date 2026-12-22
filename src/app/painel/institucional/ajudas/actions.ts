"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  anexarNotaOrdemContrato,
  atualizarContrato,
  buscarContrato,
  criarContrato,
  excluirContrato,
  finalizarContrato,
  gerarOrdensContrato,
  reabrirContrato,
  validarCentroDoDepartamento,
} from "@/lib/db/contratos"
import { subirPdfCompras } from "@/lib/db/compras"
import { marcarEntidadeApoiada } from "@/lib/db/fornecedores"
import {
  meiosPagamentoFornecedor,
  type ContaFornecedor,
  type PixFornecedor,
} from "@/lib/db/compras-pagamento"
import { lerPagamentoOrdemFutura } from "@/lib/db/compras-pagamento-form"
import { FORMAS_ORDEM_CONTRATO } from "@/lib/compras-constantes"
import { MOTIVOS_FINALIZACAO_CONTRATO, PERIODICIDADES, type Periodicidade } from "@/lib/contratos-constantes"
import { parseValorBR } from "@/lib/valores"

import { lerDadosContrato } from "../../compras/contratos/dados-form"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

async function requireEdicaoAjudas() {
  return requirePermissao("apoio_institucional_edicao")
}

function revalidar(id?: string) {
  revalidatePath("/painel/institucional/ajudas")
  if (id) revalidatePath(`/painel/institucional/ajudas/${id}`)
}

/** Sobe o PDF quando enviado; devolve o caminho ou `undefined` (não mexer). */
async function lerArquivo(
  formData: FormData
): Promise<{ caminho?: string | null; erro?: string }> {
  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0)
    return { caminho: undefined }
  const { caminho, erro } = await subirPdfCompras("contratos", arquivo)
  if (erro) return { erro }
  return { caminho }
}

export async function criarAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const { caminho, erro: erroArquivo } = await lerArquivo(formData)
  if (erroArquivo) return { erro: erroArquivo }
  const dados = lerDadosContrato(formData)
  const erroCentro = await validarCentroDoDepartamento(dados.centro_custo_id, dados.departamento_id)
  if (erroCentro) return { erro: erroCentro }
  const { id, erro } = await criarContrato({
    ...dados,
    apoio_institucional: true,
    arquivo_contrato: caminho ?? null,
  })
  if (erro || !id) return { erro: erro ?? "Falha ao cadastrar." }
  // Fornecedor comum escolhido como favorecido passa a ser entidade apoiada.
  if (dados.fornecedor_id) await marcarEntidadeApoiada(dados.fornecedor_id)
  revalidar(id)
  redirect(`/painel/institucional/ajudas/${id}?salvo=1`)
}

export async function atualizarAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const id = texto(formData, "contrato_id")
  if (!id) return { erro: "Ajuda inválida." }
  const { caminho, erro: erroArquivo } = await lerArquivo(formData)
  if (erroArquivo) return { erro: erroArquivo }
  const dados = lerDadosContrato(formData)
  const erroCentro = await validarCentroDoDepartamento(dados.centro_custo_id, dados.departamento_id)
  if (erroCentro) return { erro: erroCentro }
  const { erro } = await atualizarContrato(id, {
    ...dados,
    apoio_institucional: true,
    arquivo_contrato: caminho,
  })
  if (erro) return { erro }
  if (dados.fornecedor_id) await marcarEntidadeApoiada(dados.fornecedor_id)
  revalidar(id)
  redirect(`/painel/institucional/ajudas/${id}?salvo=1`)
}

export async function gerarOrdensAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const id = texto(formData, "contrato_id")
  if (!id) return { erro: "Ajuda inválida." }

  const per = texto(formData, "periodicidade")
  const periodicidade = PERIODICIDADES.some((p) => p.chave === per)
    ? (per as Periodicidade)
    : "mensal"
  const valorBruto = texto(formData, "valor_parcela")
  const forma = texto(formData, "forma_pagamento")
  if (!(FORMAS_ORDEM_CONTRATO as readonly string[]).includes(forma)) {
    return { erro: "Escolha a forma de pagamento." }
  }

  // Opcional, só quando se gera uma ordem (única ou uma parcela).
  const arquivoNota = formData.get("nota")
  const nota = arquivoNota instanceof File && arquivoNota.size > 0 ? arquivoNota : null

  const { geradas, puladas, notaDivergente, erro } = await gerarOrdensContrato(id, {
    nota,
    periodicidade,
    valorParcela: (valorBruto ? parseValorBR(valorBruto) : 0) ?? 0,
    primeiroVencimento: texto(formData, "primeiro_vencimento"),
    quantidade: Number(texto(formData, "quantidade")) || 1,
    formaPagamento: forma,
    pagamento: (fornecedorId) =>
      lerPagamentoOrdemFutura(
        formData,
        forma as (typeof FORMAS_ORDEM_CONTRATO)[number],
        fornecedorId
      ),
  })
  if (erro) return { erro }

  revalidar(id)
  const params = new URLSearchParams({
    geradas: String(geradas ?? 0),
    puladas: String(puladas ?? 0),
    ...(nota ? { comNota: notaDivergente ? "divergente" : "1" } : {}),
  })
  redirect(`/painel/institucional/ajudas/${id}?${params.toString()}`)
}

/** Chaves Pix e contas da entidade apoiada, para a forma das ordens. */
/** Nota fiscal anexada pela ajuda a uma ordem que ainda não tem nota. */
export async function anexarNotaOrdemAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const ajudaId = String(formData.get("contrato_id") ?? "").trim()
  const ordemId = String(formData.get("ordem_id") ?? "").trim()
  if (!ajudaId || !ordemId) return { erro: "Ordem inválida." }
  const arquivo = formData.get("nota")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Escolha o arquivo da nota (PDF ou imagem)." }
  }
  const { erro } = await anexarNotaOrdemContrato(ajudaId, ordemId, arquivo, "Pela ajuda")
  if (erro) return { erro }
  revalidar(ajudaId)
  revalidatePath(`/painel/financeiro/ordens/${ordemId}`)
  return { ok: "Nota anexada." }
}

export async function meiosDaEntidadeAjuda(
  fornecedorId: string
): Promise<{ pix: PixFornecedor[]; contas: ContaFornecedor[] }> {
  await requireEdicaoAjudas()
  if (!fornecedorId) return { pix: [], contas: [] }
  return meiosPagamentoFornecedor(fornecedorId)
}

export async function excluirAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const id = texto(formData, "contrato_id")
  if (!id) return { erro: "Ajuda inválida." }
  const { erro } = await excluirContrato(id)
  if (erro) return { erro }
  revalidar()
  redirect("/painel/institucional/ajudas?excluido=1")
}

/** Só ajudas: a permissão daqui não alcança os contratos da Aquisição. */
async function ehAjuda(id: string): Promise<boolean> {
  return (await buscarContrato(id))?.contrato.apoio_institucional === true
}

/** A finalização do contrato, pela permissão das ajudas (02/12/2026). */
export async function finalizarAjudaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const id = texto(formData, "contrato_id")
  if (!id || !(await ehAjuda(id))) return { erro: "Ajuda inválida." }
  const data = texto(formData, "data")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data da finalização." }
  const motivo = texto(formData, "motivo")
  if (!(MOTIVOS_FINALIZACAO_CONTRATO as readonly string[]).includes(motivo)) return { erro: "Escolha o motivo." }
  const observacao = texto(formData, "observacao").replace(/\s+/g, " ").slice(0, 500)
  if (motivo === "Outro motivo" && observacao.length < 5) return { erro: "Explique o motivo da finalização." }
  const { erro, excluidas, emAberto } = await finalizarContrato(id, {
    data,
    motivo: observacao ? `${motivo} — ${observacao}` : motivo,
    excluirFuturas: texto(formData, "excluir_futuras") === "on",
  })
  if (erro) return { erro }
  revalidar(id)
  redirect(`/painel/institucional/ajudas/${id}?finalizado=1&excluidas=${excluidas ?? 0}&emAberto=${emAberto ?? 0}`)
}

/** Desfaz a finalização (finalizada por engano). */
export async function reabrirAjudaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requireEdicaoAjudas()
  const id = texto(formData, "contrato_id")
  if (!id || !(await ehAjuda(id))) return { erro: "Ajuda inválida." }
  const { erro } = await reabrirContrato(id)
  if (erro) return { erro }
  revalidar(id)
  redirect(`/painel/institucional/ajudas/${id}?reaberto=1`)
}
