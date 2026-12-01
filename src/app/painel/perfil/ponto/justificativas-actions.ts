"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { enviarJustificativa, enviarJustificativasEmLote } from "@/lib/db/ponto-justificativas"

/** O funcionário justifica um dia do ponto (Onda B — 29/11/2026). */
export async function enviarJustificativaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const r = await enviarJustificativa(sessao, {
    data: String(f.get("data") ?? ""),
    motivo: String(f.get("motivo") ?? ""),
    texto: String(f.get("texto") ?? ""),
    anexo: f.get("anexo"),
    marcacoes: String(f.get("marcacoes") ?? ""),
  })
  if (r.erro) return { erro: r.erro, campo: r.campo }
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel/pessoal/ponto/justificativas")
  revalidatePath("/painel")
  return { ok: "Justificativa enviada. Quem decide é o coordenador do seu departamento ou o Pessoal." }
}

/** Vários dias com o mesmo motivo (30/11/2026). */
export async function enviarJustificativasEmLoteAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const r = await enviarJustificativasEmLote(sessao, {
    datas: f.getAll("datas").map(String),
    motivo: String(f.get("motivo") ?? ""),
    texto: String(f.get("texto") ?? ""),
    anexo: f.get("anexo"),
  })
  if (r.enviadas) {
    revalidatePath("/painel/perfil/ponto")
    revalidatePath("/painel/pessoal/ponto/justificativas")
    revalidatePath("/painel")
  }
  if (r.erro) return { erro: r.erro, campo: r.campo }
  return { ok: `${r.enviadas} justificativa(s) enviada(s). Quem decide é o coordenador do seu departamento ou o Pessoal.` }
}
