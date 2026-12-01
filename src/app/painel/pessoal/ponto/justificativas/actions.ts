"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao, requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { decidirJustificativa, decidirJustificativasEmLote, salvarMotivosJustificativa } from "@/lib/db/ponto-justificativas"
import { normalizarMotivos } from "@/lib/ponto-ocorrencias"

/**
 * Decisão das justificativas do ponto (Onda B — 29/11/2026). A autoridade
 * vem de coordenar o departamento da pessoa ou de cuidar do Pessoal
 * (conferida em lib/db/ponto-justificativas).
 */
function revalidar() {
  revalidatePath("/painel/pessoal/ponto/justificativas")
  revalidatePath("/painel/pessoal/ponto", "layout")
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel")
}

export async function decidirJustificativaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const aprovar = f.get("decisao") === "aprovar"
  const r = await decidirJustificativa(sessao, String(f.get("id") ?? ""), aprovar, String(f.get("obs") ?? ""), {
    marcacoes: f.get("tratar") === "corrigir" ? String(f.get("marcacoes") ?? "") : "",
    abonar: f.get("tratar") === "abonar",
    recalcular: f.get("recalcular") === "on",
  })
  if (r.erro) return { erro: r.erro }
  revalidar()
  if (r.aviso) return { ok: `Aprovada. ${r.aviso}` }
  return { ok: aprovar ? "Aprovada. A pessoa foi avisada." : "Recusada. A pessoa foi avisada e pode justificar de novo." }
}

export async function salvarMotivosAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  let bruto: unknown = []
  try {
    bruto = JSON.parse(String(f.get("motivos") ?? "[]"))
  } catch {
    return { erro: "Lista de motivos inválida." }
  }
  const motivos = normalizarMotivos(bruto)
  if (motivos.length > 30) return { erro: "No máximo 30 motivos." }
  const r = await salvarMotivosJustificativa(motivos)
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: `Motivos salvos (${motivos.filter((m) => m.ativo).length} ativos).` }
}

/** Aprovar ou recusar várias de uma vez, sem mexer nos dias (30/11/2026). */
export async function decidirJustificativasEmLoteAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const aprovar = f.get("decisao") === "aprovar"
  const r = await decidirJustificativasEmLote(sessao, f.getAll("ids").map(String), aprovar, String(f.get("obs") ?? ""))
  if (r.erro) return { erro: r.erro }
  if (r.decididas) revalidar()
  const feitas = `${r.decididas} ${aprovar ? "aprovada(s)" : "recusada(s)"}; cada pessoa recebeu um aviso com os dias.`
  if (r.falhas.length) {
    const unicas = [...new Set(r.falhas)]
    return r.decididas ? { ok: `${feitas} ${r.falhas.length} não: ${unicas.join(" ")}` } : { erro: unicas.join(" ") }
  }
  return { ok: feitas }
}
