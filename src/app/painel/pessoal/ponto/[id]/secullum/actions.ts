"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { marcarLancamentoExterno } from "@/lib/db/ponto-lancamentos-externos"

/** Marcar o dia como lançado no Secullum (01/12/2026): só a gestão do Pessoal. */
export async function marcarLancamentoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const remessaId = String(f.get("remessa_id") ?? "")
  const registroId = String(f.get("registro_id") ?? "")
  const data = String(f.get("data") ?? "")
  if (!registroId || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Dia inválido." }
  const lancado = f.get("lancado") === "1"
  const r = await marcarLancamentoExterno(registroId, data, lancado, String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/pessoal/ponto/${remessaId}/secullum`)
  return { ok: lancado ? "Marcado como lançado." : "Desmarcado." }
}
