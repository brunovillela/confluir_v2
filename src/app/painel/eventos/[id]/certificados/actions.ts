"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { obterEvento } from "@/lib/db/eventos"
import { emitirCertificadosDoEvento, revogarCertificadoDoEvento } from "@/lib/db/eventos-certificados"

/** Certificados do evento (29/11/2026): emitir os que faltam e revogar. */

export async function emitirCertificadosAction(eventoId: string): Promise<{ erro?: string; emitidos?: number }> {
  const s = await requirePermissao("eventos_gestao")
  const evento = await obterEvento(eventoId)
  if (!evento) return { erro: "Evento não encontrado." }
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  const r = await emitirCertificadosDoEvento(evento, nome)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/eventos/${eventoId}/certificados`)
  revalidatePath(`/painel/eventos/${eventoId}`)
  return { emitidos: r.emitidos }
}

export async function revogarCertificadoAction(
  eventoId: string,
  certificadoId: string,
  motivo: string
): Promise<{ erro?: string }> {
  await requirePermissao("eventos_gestao")
  const r = await revogarCertificadoDoEvento(eventoId, certificadoId, motivo)
  if (r.erro) return r
  revalidatePath(`/painel/eventos/${eventoId}/certificados`)
  return {}
}
