"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  ABRANGENCIAS,
  adicionarDiasEmenda,
  excluirPeriodoEmendas,
  removerDiaEmenda,
  salvarPeriodoEmendas,
  type TipoDiaEmenda,
} from "@/lib/db/ponto-emendas"

/** Emendas de feriado (01/12/2026): só a gestão do Pessoal. */
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim()
const CAMINHO = "/painel/pessoal/ponto/emendas"

function revalidar(id?: string) {
  revalidatePath(CAMINHO)
  if (id) revalidatePath(`${CAMINHO}/${id}`)
  revalidatePath("/painel/pessoal/ponto", "layout")
}

export async function salvarPeriodoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = t(f, "id") || null
  const r = await salvarPeriodoEmendas(
    id,
    {
      nome: t(f, "nome"),
      inicio: t(f, "inicio"),
      fim: t(f, "fim"),
      diasFerias: Number(t(f, "dias_ferias") || "30"),
      modo: t(f, "modo") === "funcionario" ? "funcionario" : "linear",
      feriados: ABRANGENCIAS.filter((a) => f.getAll("feriados").map(String).includes(a)),
      observacao: t(f, "observacao") || null,
    },
    String(sessao.usuario.id)
  )
  if (r.erro || !r.id) return { erro: r.erro ?? "Não foi possível salvar." }
  revalidar(r.id)
  redirect(`${CAMINHO}/${r.id}?salvo=1`)
}

export async function excluirPeriodoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const r = await excluirPeriodoEmendas(t(f, "id"))
  if (r.erro) return { erro: r.erro }
  revalidar()
  redirect(`${CAMINHO}?excluido=1`)
}

export async function adicionarDiaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = t(f, "emenda_id")
  const tipo: TipoDiaEmenda = t(f, "tipo") === "abono" ? "abono" : "emenda"
  // Vários dias de uma vez (as sugestões marcadas, em JSON) ou um só (o formulário: data, motivo e sedes).
  const lerSugestao = (s: FormDataEntryValue) => {
    try {
      const o = JSON.parse(String(s)) as { data?: unknown; motivo?: unknown; sedeIds?: unknown }
      return { data: String(o.data ?? ""), motivo: typeof o.motivo === "string" ? o.motivo : null, sedeIds: Array.isArray(o.sedeIds) ? o.sedeIds.map(String) : [] }
    } catch {
      return null
    }
  }
  const sugeridos = f.getAll("sugestao").map(lerSugestao).filter((x): x is NonNullable<typeof x> => x !== null)
  const itens = sugeridos.length
    ? sugeridos
    : [{ data: t(f, "data"), motivo: t(f, "motivo") || null, sedeIds: [...new Set(f.getAll("sede").map(String).filter(Boolean))] }]
  if (!itens.some((i) => i.data)) return { erro: "Marque ao menos um dia." }
  const r = await adicionarDiasEmenda(
    id,
    itens.map((i) => ({ ...i, tipo })),
    String(sessao.usuario.id)
  )
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  return { ok: `${r.n} dia(s) lançado(s).` }
}

export async function removerDiaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const r = await removerDiaEmenda(t(f, "id"))
  if (r.erro) return { erro: r.erro }
  revalidar(t(f, "emenda_id"))
  return { ok: "Dia removido." }
}
