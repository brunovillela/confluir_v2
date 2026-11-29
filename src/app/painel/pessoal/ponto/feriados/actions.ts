"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { definirSedes, excluirFeriado, salvarFeriado } from "@/lib/db/feriados"

/** Feriados estaduais e municipais por sede (29/11/2026). */
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim()
const CAMINHO = "/painel/pessoal/ponto/feriados"

function revalidar() {
  revalidatePath(CAMINHO)
  revalidatePath("/painel/pessoal/ponto")
  revalidatePath("/painel/pessoal/ferias")
}

export async function salvarFeriadoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = t(f, "id") || null
  const r = await salvarFeriado(
    id,
    {
      data: t(f, "data"),
      nome: t(f, "nome"),
      abrangencia: t(f, "abrangencia"),
      recorrente: f.get("recorrente") === "on",
      sedeIds: [...new Set(f.getAll("sede").map(String).filter(Boolean))],
    },
    String(sessao.usuario.id)
  )
  if (r.erro) return { erro: r.erro }
  revalidar()
  redirect(`${CAMINHO}?salvo=1`)
}

export async function excluirFeriadoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const r = await excluirFeriado(t(f, "id"))
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: "Feriado excluído." }
}

export async function definirSedesAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const sede = t(f, "sede_id")
  if (!sede) return { erro: "Escolha a sede (ou \"sem sede\")." }
  const r = await definirSedes([...new Set(f.getAll("funcionario").map(String).filter(Boolean))], sede === "-" ? null : sede, String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: `${r.n} funcionário(s) atualizado(s).` }
}
