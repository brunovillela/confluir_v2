"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { apagarLembrete, gravarLembrete, marcarDevolvido } from "@/lib/db/caixa-lembretes"
import { mensagemErro } from "@/lib/erro-amigavel"
import { diaEmSaoPaulo } from "@/lib/formato"
import { parseMoedaBR } from "@/lib/valores"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NAO_ACHOU = "Anotação não encontrada. Atualize a página."

/** Anota (sem id) ou corrige (com id) quem está com dinheiro. Não mexe no saldo. */
export async function salvarLembrete(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = String(formData.get("id") ?? "")
  if (id && !UUID.test(id)) return { erro: NAO_ACHOU }

  const nome = String(formData.get("nome") ?? "").trim().slice(0, 120)
  if (!nome) return { erro: "Diga com quem está o dinheiro.", campo: "nome" }
  const valor = parseMoedaBR(String(formData.get("valor") ?? ""))
  if (valor === null || valor <= 0) return { erro: "Informe o valor (ex.: 100,00).", campo: "valor" }
  if (valor > 9_999_999) return { erro: "Valor alto demais. Confira.", campo: "valor" }
  const entregueEm = String(formData.get("entregue_em") ?? "")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entregueEm) || Number.isNaN(Date.parse(entregueEm))) {
    return { erro: "Informe a data da entrega.", campo: "entregue_em" }
  }
  if (entregueEm > (diaEmSaoPaulo() ?? "")) {
    return { erro: "A data da entrega não pode ser futura.", campo: "entregue_em" }
  }
  const observacao = String(formData.get("observacao") ?? "").trim().slice(0, 300) || null

  const { error, achou } = await gravarLembrete(sessao.usuario.id, id || null, {
    nome,
    valor,
    entregue_em: entregueEm,
    observacao,
  })
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (!achou) return { erro: NAO_ACHOU }
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel")
  return { ok: "Anotado." }
}

/** Botões da linha: devolveu, desfazer e excluir (campo `acao`). */
export async function agirNoLembrete(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = String(formData.get("id") ?? "")
  const acao = String(formData.get("acao") ?? "")
  if (!UUID.test(id) || !["devolveu", "desfazer", "excluir"].includes(acao)) return { erro: NAO_ACHOU }

  const { error, achou } =
    acao === "excluir"
      ? await apagarLembrete(sessao.usuario.id, id)
      : await marcarDevolvido(sessao.usuario.id, id, acao === "devolveu")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (!achou) return { erro: NAO_ACHOU }
  revalidatePath("/painel/perfil/caixa")
  revalidatePath("/painel")
  return {}
}
