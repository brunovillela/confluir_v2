"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { calcularEdicao, criarMarco, definirAvisoPainelAte, enviarAvisoDaEdicao, excluirMarco, liberarEdicao } from "@/lib/db/retrospectiva"

/**
 * Gestão → Retrospectiva do ano: só a gestão do sistema. Nenhuma ação aqui
 * devolve o resumo de alguém — só totais.
 */
const CAMINHO = "/painel/gestao/retrospectiva"

async function quem(): Promise<string> {
  const sessao = await requirePermissao("gestao_sistema")
  return String(sessao.usuario.id)
}

export async function criarMarcoAction(formData: FormData): Promise<{ erro?: string }> {
  const usuarioId = await quem()
  const erro = await criarMarco({
    titulo: String(formData.get("titulo") ?? ""),
    inicio: String(formData.get("inicio") ?? ""),
    fim: String(formData.get("fim") ?? ""),
    usuarioId,
  })
  if (erro) return { erro }
  revalidatePath(CAMINHO)
  return {}
}

export async function excluirMarcoAction(id: string): Promise<{ erro?: string }> {
  await quem()
  const erro = await excluirMarco(id)
  if (erro) return { erro }
  revalidatePath(CAMINHO)
  return {}
}

export async function calcularAction(): Promise<{ erro?: string; ok?: string }> {
  const usuarioId = await quem()
  const r = await calcularEdicao(usuarioId)
  if ("erro" in r) return { erro: r.erro }
  revalidatePath(CAMINHO)
  const fora = r.semRegistro > 0 ? ` ${r.semRegistro} sem nenhum registro no ano ${r.semRegistro === 1 ? "ficou" : "ficaram"} sem retrospectiva.` : ""
  return { ok: `Retrospectiva calculada para ${r.pessoas} ${r.pessoas === 1 ? "pessoa" : "pessoas"}.${fora}` }
}

export async function liberarAction(liberar: boolean): Promise<{ erro?: string }> {
  const usuarioId = await quem()
  const erro = await liberarEdicao(usuarioId, liberar)
  if (erro) return { erro }
  revalidatePath("/painel", "layout")
  return {}
}

export async function avisarAction(): Promise<{ erro?: string; ok?: string }> {
  const usuarioId = await quem()
  const r = await enviarAvisoDaEdicao(usuarioId)
  if ("erro" in r) return { erro: r.erro }
  revalidatePath(CAMINHO)
  return {
    ok: r.avisados
      ? `Aviso enviado a ${r.avisados} ${r.avisados === 1 ? "pessoa" : "pessoas"} (sino; Telegram, e-mail e celular para quem ligou o aviso).`
      : "Ninguém novo para avisar: quem já recebeu não recebe de novo.",
  }
}

/** Último dia da faixa no painel; vazio volta ao padrão (31/01 do ano seguinte). */
export async function avisoPainelAteAction(data: string): Promise<{ erro?: string; ok?: string }> {
  await quem()
  const erro = await definirAvisoPainelAte(data.trim() || null)
  if (erro) return { erro }
  revalidatePath("/painel", "layout")
  return { ok: "Prazo do aviso salvo." }
}
