"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { DETALHE_DA_FORMA, type FormaPagamentoCompras } from "@/lib/compras-constantes"
import { meiosPagamentoFornecedor, type DetalhePagamento } from "@/lib/db/compras-pagamento"
import { lerDetalhePagamento } from "@/lib/db/compras-pagamento-form"
import { desfazerFatura, registrarFatura } from "@/lib/db/viagens-faturas"
import { lerFaturaViagens, type LeituraFaturaViagens } from "@/lib/db/viagens-fatura-ia"
import { lerConfirmacao } from "@/lib/db/ordens-verificacao"
import type { EstadoComApontamentos } from "@/lib/auditoria-confirmacao"
import { parseMoedaBR } from "@/lib/valores"
import type { DivisaoQuarto } from "@/lib/viagens-quartos"

const CHAVE = "viagens_gestao"

/**
 * Valor digitado em reais. "1.500" é mil e quinhentos (antes virava R$ 1,50 e
 * ia assim para a ordem de pagamento); "1.234,56" e "1234.56" seguem valendo.
 */
function lerValor(bruto: FormDataEntryValue | null): number {
  const s = String(bruto ?? "").replace(/\s|R\$/g, "")
  if (!s) return 0
  return parseMoedaBR(s) ?? Number.NaN
}

function revalidar() {
  revalidatePath("/painel/institucional/viagens", "layout")
  revalidatePath("/painel/institucional/viagens/faturas")
  revalidatePath("/painel/compras")
  revalidatePath("/painel/financeiro/ordens")
}

/**
 * Lança a fatura. Os itens vêm como `item_<id>` (marcado), `valor_<id>` e
 * `conta_<id>` — uma linha da tabela do formulário por item.
 */
export async function registrarFaturaAction(
  _prev: EstadoComApontamentos,
  formData: FormData
): Promise<EstadoComApontamentos> {
  const sessao = await requirePermissao(CHAVE)

  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Anexe o PDF da fatura (ou da nota fiscal)." }
  }
  const linhas = [...formData.keys()]
    .filter((k) => k.startsWith("item_"))
    .map((k) => {
      const id = k.slice("item_".length)
      return {
        itemId: id,
        valor: lerValor(formData.get(`valor_${id}`)),
        centroCustoId: String(formData.get(`conta_${id}`) ?? "").trim(),
      }
    })

  // Quarto dividido: `quarto_<id>` traz o total e `divisao_<id>`, o critério.
  const quartos = [...formData.keys()]
    .filter((k) => k.startsWith("quarto_"))
    .map((k) => {
      const quartoId = k.slice("quarto_".length)
      const d = String(formData.get(`divisao_${quartoId}`) ?? "")
      const divisao: DivisaoQuarto = d === "noites" || d === "manual" ? d : "igual"
      return { quartoId, total: lerValor(formData.get(k)), divisao }
    })

  // Pix/TED: a chave ou conta da agência (cadastrada ou nova); Pix por QR
  // Code: o código. Sem o destino, a ordem não nasce (ordens-destino.ts).
  const fornecedorId = String(formData.get("fornecedor_id") ?? "").trim()
  const forma = String(formData.get("forma_pagamento") ?? "").trim()
  let detalhe: DetalhePagamento | undefined
  const tipo = DETALHE_DA_FORMA[forma as FormaPagamentoCompras]
  if (fornecedorId && (tipo === "pix_fornecedor" || tipo === "conta_fornecedor" || tipo === "pix_codigo")) {
    const lido = await lerDetalhePagamento(formData, forma as FormaPagamentoCompras, fornecedorId, 0)
    if (lido.erro || !lido.detalhe) return { erro: lido.erro ?? "Informe para onde pagar." }
    detalhe = lido.detalhe
  }

  const { erro, id, apontamentos } = await registrarFatura(
    {
      fornecedorId,
      detalhe,
      numero: String(formData.get("numero") ?? ""),
      emissao: String(formData.get("emissao") ?? ""),
      vencimento: String(formData.get("vencimento") ?? "").trim() || null,
      formaPagamento: String(formData.get("forma_pagamento") ?? "").trim() || null,
      departamentoId: String(formData.get("departamento_id") ?? "").trim() || null,
      taxas: lerValor(formData.get("taxas")),
      observacao: String(formData.get("observacao") ?? "").trim() || null,
      arquivo,
      linhas,
      quartos,
      confirmacao: lerConfirmacao(formData),
    },
    sessao.usuario.id as string
  )
  if (apontamentos?.length) return { apontamentos }
  if (erro) return { erro }

  revalidar()
  redirect(`/painel/institucional/viagens/faturas/${id}?salvo=1`)
}

export async function desfazerFaturaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const { erro } = await desfazerFatura(String(formData.get("id") ?? ""), sessao.usuario.id as string)
  if (erro) return { erro }
  revalidar()
  redirect("/painel/institucional/viagens/faturas?desfeita=1")
}

/** "Ler com IA": lê o PDF da fatura e devolve o formulário pré-preenchido (nada é gravado). */
export async function lerFaturaAction(formData: FormData): Promise<LeituraFaturaViagens> {
  const sessao = await requirePermissao(CHAVE)
  const arquivo = formData.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o PDF da fatura." }
  return lerFaturaViagens(arquivo, sessao.usuario.id as string)
}

/** Chaves Pix e contas da agência, para o seletor do "para onde pagar". */
export async function meiosDaAgencia(fornecedorId: string) {
  await requirePermissao(CHAVE)
  if (!fornecedorId) return { pix: [], contas: [] }
  return meiosPagamentoFornecedor(fornecedorId)
}
