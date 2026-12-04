"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { obterCongresso } from "@/lib/db/congressos"
import { apagarEnsaio, criarEnsaio, recomecarEnsaio } from "@/lib/db/congressos-ensaio"

/**
 * Congressos — ações do ensaio geral (Fase 14). Criar, recomeçar e apagar:
 * gestão do congresso.
 */

type Resp = { erro?: string; ok?: string; id?: string }

async function autor() {
  const s = await requirePermissao("congressos_gestao")
  const id = s.usuario.id as string | undefined
  if (!id) throw new Error("Entre com o seu usuário.")
  return { id, nome: s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel" }
}

function falha(e: unknown): Resp {
  console.error("ensaio:", e)
  return { erro: e instanceof Error && e.message ? e.message : "Não foi possível concluir." }
}

export async function criarEnsaioAction(origemId: string, d: { dia: string; dias: number; quantidade: number }): Promise<Resp> {
  try {
    const a = await autor()
    const r = await criarEnsaio(String(origemId), { dia: String(d.dia ?? ""), dias: Number(d.dias) || 1, quantidade: Number(d.quantidade), autor: a })
    if (!r.erro) revalidatePath("/painel/representacao/congressos", "layout")
    return r
  } catch (e) {
    return falha(e)
  }
}

export async function recomecarEnsaioAction(id: string): Promise<Resp> {
  try {
    const a = await autor()
    const c = await obterCongresso(String(id))
    if (!c) return { erro: "Ensaio não encontrado." }
    const r = await recomecarEnsaio(c, a)
    if (!r.erro) revalidatePath("/painel/representacao/congressos", "layout")
    return r
  } catch (e) {
    return falha(e)
  }
}

export async function apagarEnsaioAction(id: string): Promise<Resp & { voltarPara?: string }> {
  try {
    await autor()
    const c = await obterCongresso(String(id))
    if (!c) return { erro: "Ensaio não encontrado." }
    const r = await apagarEnsaio(c)
    if (!r.erro) revalidatePath("/painel/representacao/congressos", "layout")
    return { ...r, voltarPara: c.ensaioDe ? `/painel/representacao/congressos/${c.ensaioDe}?aba=preparacao` : "/painel/representacao/congressos" }
  } catch (e) {
    return falha(e)
  }
}
