"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { desfazerQuarto, gravarQuarto } from "@/lib/db/viagens-quartos"
import { parseMoedaBR } from "@/lib/valores"

const CHAVE = "viagens_gestao"

const campo = (f: FormData, nome: string) => String(f.get(nome) ?? "").trim() || null

/** "1.500" é mil e quinhentos; vazio é nulo; texto que não é número vira NaN (a gravação recusa). */
function dinheiro(f: FormData, nome: string): number | null {
  const bruto = String(f.get(nome) ?? "").replace(/\s|R\$/g, "")
  return bruto ? (parseMoedaBR(bruto) ?? Number.NaN) : null
}

function revalidar(viagens: string[] = []) {
  revalidatePath("/painel/institucional/viagens", "layout")
  revalidatePath("/painel/perfil/viagens", "layout")
  for (const id of viagens) {
    revalidatePath(`/painel/institucional/viagens/${id}`)
    revalidatePath(`/painel/perfil/viagens/${id}`)
  }
}

/** Monta ou altera o quarto: quem fica, a reserva e a divisão. */
export async function gravarQuartoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const itens = formData.getAll("ocupante").map(String)
  const divisao = String(formData.get("divisao") ?? "")
  const voucher = formData.get("voucher")
  const r = await gravarQuarto(
    {
      quartoId: campo(formData, "quarto_id"),
      itens,
      divisao: divisao === "noites" || divisao === "manual" ? divisao : "igual",
      partes: Object.fromEntries(itens.map((id) => [id, dinheiro(formData, `parte_${id}`) ?? Number.NaN])),
      fornecedorId: campo(formData, "fornecedor_id"),
      localizador: campo(formData, "localizador"),
      reservaDescricao: campo(formData, "reserva_descricao"),
      reservaEndereco: campo(formData, "reserva_endereco"),
      valorTotal: dinheiro(formData, "valor_total"),
      voucher: voucher instanceof File ? voucher : null,
      removerVoucher: formData.get("remover_voucher") === "on",
      avisar: formData.get("avisar") === "on",
    },
    sessao.usuario.id as string
  )
  if (r.erro) return { erro: r.erro }
  revalidar(r.viagens)
  const partes = ["Quarto gravado"]
  if (r.soltos?.length) partes.push(`${r.soltos.join(", ")}: falta reservar de novo`)
  if (r.avisados) partes.push(`aviso da alteração enviado por e-mail (${r.avisados})`)
  return { ok: `${partes.join(" — ")}.` }
}

export async function desfazerQuartoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const r = await desfazerQuarto(String(formData.get("quarto_id") ?? ""), sessao.usuario.id as string)
  if (r.erro) return { erro: r.erro }
  revalidar(r.viagens)
  return { ok: "Quarto desfeito." }
}
