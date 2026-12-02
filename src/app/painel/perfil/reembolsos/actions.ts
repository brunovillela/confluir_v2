"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { parseMoedaBR } from "@/lib/valores"

import { requireSessaoPainel } from "@/lib/auth"
import { vinculoComSindicato } from "@/lib/db/perfil"
import { type EstadoForm } from "@/lib/contas"
import { hojeSP } from "@/lib/db/comum"
import { cancelarReembolso, criarReembolso, prazoReembolsoDias } from "@/lib/db/reembolsos"
import { conferirDataDespesa } from "@/lib/reembolsos-calculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

function revalidar() {
  revalidatePath("/painel/perfil/reembolsos")
  revalidatePath("/painel/pessoal/reembolsos")
}

/** Comprovante obrigatório (PDF/JPG/PNG/WebP ≤5MB, bucket 'pessoal'). */
async function subirComprovante(
  formData: FormData,
  funcionarioId: string
): Promise<{ caminho: string } | { erro: string; campo?: string }> {
  const arquivo = formData.get("comprovante")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Anexe o comprovante da despesa (nota fiscal/recibo).", campo: "comprovante" }
  }
  const tipos: Record<string, string> = {
    "application/pdf": "pdf",
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
  }
  const ext = tipos[arquivo.type]
  if (!ext) return { erro: "Envie PDF, JPG, PNG ou WebP.", campo: "comprovante" }
  if (arquivo.size > 5 * 1024 * 1024) {
    return { erro: "O arquivo deve ter no máximo 5 MB.", campo: "comprovante" }
  }
  const caminho = `reembolsos/${funcionarioId}-${Date.now()}.${ext}`
  const admin = await createAdminClient()
  const { error } = await admin.storage
    .from("pessoal")
    .upload(caminho, arquivo, { contentType: arquivo.type })
  if (error) return { erro: `Falha ao subir o comprovante: ${mensagemErro(error)}` }
  return { caminho }
}

export async function solicitarReembolso(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  // Pedido de funcionário (pago ao funcionário/em contracheque): só com vínculo em vigor.
  if (!(await vinculoComSindicato(sessao.usuario.id as string)).ativo) {
    return { erro: "Só funcionários do sindicato com vínculo em vigor fazem este pedido." }
  }

  const tipoId = String(formData.get("tipo_id") ?? "")
  // 30/11/2026: "350.50" é R$ 350,50 e "1.250" é R$ 1.250 (antes, 35.050).
  const valorBruto = String(formData.get("valor_solicitado") ?? "").trim()
  const descricao = String(formData.get("descricao") ?? "").trim()
  const despesaPagaEm = String(formData.get("despesa_paga_em") ?? "").trim()

  if (!tipoId) return { erro: "Escolha o tipo de reembolso.", campo: "tipo_id" }
  const valor = parseMoedaBR(valorBruto) ?? NaN
  if (!valorBruto || Number.isNaN(valor) || valor <= 0) {
    return { erro: "Informe o valor da despesa (ex.: 350,00).", campo: "valor_solicitado" }
  }
  if (!descricao) {
    return { erro: "Descreva a despesa (ex.: mensalidade da creche de junho).", campo: "descricao" }
  }
  // Antes de subir o arquivo: data fora do prazo nem chega ao storage.
  const erroData = conferirDataDespesa(despesaPagaEm, hojeSP(), await prazoReembolsoDias())
  if (erroData) return { erro: erroData, campo: "despesa_paga_em" }

  const comprovante = await subirComprovante(
    formData,
    sessao.usuario.id as string
  )
  if ("erro" in comprovante) return comprovante

  const { erro } = await criarReembolso({
    funcionario_id: sessao.usuario.id as string,
    tipo_id: tipoId,
    valor_solicitado: valor,
    descricao,
    comprovante_url: comprovante.caminho,
    despesa_paga_em: despesaPagaEm,
  })
  if (erro) return { erro }

  revalidar()
  redirect("/painel/perfil/reembolsos?salvo=1")
}

export async function cancelarMeuReembolso(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Solicitação inválida." }

  const { erro } = await cancelarReembolso(id, sessao.usuario.id as string)
  if (erro) return { erro }

  revalidar()
  return { ok: "Solicitação cancelada." }
}
