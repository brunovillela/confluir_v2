"use server"

import { sessaoHotelParaEditar } from "@/lib/hotel-acesso"
import { revalidatePath } from "next/cache"

import { type EstadoForm } from "@/lib/contas"
import { createAdminClient } from "@/lib/supabase/admin"
import { validarChavePix } from "@/lib/bancos"
import { TIPOS_CHAVE_PIX } from "@/lib/contracheques-constantes"
import { mensagemErro } from "@/lib/erro-amigavel"

/** Dados bancários de recebimento do hotel (Pix e depósito/TED). */
export async function criarContaHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await sessaoHotelParaEditar("contas")
  if ("erro" in sessao) return { erro: sessao.erro }
  const { hotel } = sessao

  const texto = (campo: string) => {
    const v = String(formData.get(campo) ?? "").trim()
    return v === "" ? null : v
  }
  const tipo = String(formData.get("tipo") ?? "")
  if (tipo !== "pix" && tipo !== "deposito") {
    return { erro: "Escolha o tipo da conta (Pix ou depósito)." }
  }

  const dados = {
    hotel_id: hotel.id,
    tipo,
    titular: texto("titular"),
    documento: texto("documento"),
    banco: texto("banco"),
    agencia: texto("agencia"),
    conta: texto("conta"),
    chave_pix: texto("chave_pix"),
    chave_pix_tipo: null as string | null,
    ativo: true,
  }
  if (tipo === "pix") {
    if (!dados.chave_pix) return { erro: "Informe a chave Pix." }
    // Tipo da chave na lista única, conferido como nos demais cadastros (17/11/2026).
    const tipoChave = texto("chave_pix_tipo")
    if (!tipoChave || !(TIPOS_CHAVE_PIX as readonly string[]).includes(tipoChave)) {
      return { erro: "Escolha o tipo da chave Pix." }
    }
    const conferida = validarChavePix(tipoChave, dados.chave_pix)
    if (conferida.erro) return { erro: conferida.erro }
    dados.chave_pix = conferida.valor
    dados.chave_pix_tipo = tipoChave
  }
  if (tipo === "deposito" && (!dados.banco || !dados.conta)) {
    return { erro: "Informe pelo menos banco e conta para depósito." }
  }

  const admin = await createAdminClient()
  const { error } = await admin.from("hospedagem_hotel_contas").insert(dados)
  if (error) {
    if (error.code === "PGRST205" || error.code === "42P01") {
      return {
        // Falta supabase/hospedagem-faturamento.sql.
        erro: "O cadastro de contas ainda não está ativado. Avise o sindicato.",
      }
    }
    return { erro: `Não foi possível salvar a conta: ${mensagemErro(error)}` }
  }

  revalidatePath("/hotel/contas")
  revalidatePath("/hotel/faturamento/nova")
  return { ok: "Conta cadastrada." }
}

export async function alternarContaHotel(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await sessaoHotelParaEditar("contas")
  if ("erro" in sessao) return { erro: sessao.erro }
  const { hotel } = sessao

  const id = String(formData.get("id") ?? "")
  const ativo = String(formData.get("ativo") ?? "") === "true"
  if (!id) return { erro: "Conta inválida." }

  const admin = await createAdminClient()
  const { error, count } = await admin
    .from("hospedagem_hotel_contas")
    .update({ ativo }, { count: "exact" })
    .eq("id", id)
    .eq("hotel_id", hotel.id)
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (count === 0) return { erro: "Conta não encontrada." }

  revalidatePath("/hotel/contas")
  revalidatePath("/hotel/faturamento/nova")
  return { ok: ativo ? "Conta reativada." : "Conta desativada." }
}
