"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { desmarcarUsoVisto, marcarUsoVisto } from "@/lib/db/uso-fora-expediente"

export type EstadoVisto = { ok?: string; erro?: string }

function atualizar() {
  revalidatePath("/painel/pessoal/ponto/fora-do-expediente")
  revalidatePath("/painel")
}

/** A gestão do Pessoal marca o uso fora do mês de um funcionário como visto. */
export async function marcarUsoVistoAction(_p: EstadoVisto, f: FormData): Promise<EstadoVisto> {
  const sessao = await requirePermissao("pessoal_gestao")
  const erro = await marcarUsoVisto({
    quemId: String(sessao.usuario.id),
    usuarioId: String(f.get("usuario") ?? ""),
    competencia: String(f.get("mes") ?? ""),
    observacao: String(f.get("observacao") ?? ""),
    mostrado: { considerado: Number(f.get("considerado")), diasAfastamento: String(f.get("dias") ?? "").split(",").filter(Boolean) },
  })
  if (erro) return { erro }
  atualizar()
  return { ok: "Marcado como visto." }
}

/** Desfaz o visto: o aviso volta a contar o funcionário. */
export async function desmarcarUsoVistoAction(_p: EstadoVisto, f: FormData): Promise<EstadoVisto> {
  const sessao = await requirePermissao("pessoal_gestao")
  const erro = await desmarcarUsoVisto(String(sessao.usuario.id), String(f.get("usuario") ?? ""), String(f.get("mes") ?? ""))
  if (erro) return { erro }
  atualizar()
  return { ok: "Visto desfeito." }
}
