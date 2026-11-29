"use server"

import { revalidatePath } from "next/cache"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { enviarJustificativa } from "@/lib/db/ponto-justificativas"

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
