"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { encerrarApuracao, reabrirApuracao, salvarResultadoReuniao } from "@/lib/db/assembleias"
import { validarEmSeparado } from "@/lib/db/votacao-mesarios"

export async function encerrarApuracaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const id = String(formData.get("assembleia_id") ?? "")
  if (!id) return { erro: "Assembleia inválida." }

  const r = await encerrarApuracao(id)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/representacao/votacoes/assembleias/${id}`)
  return { ok: "Apuração encerrada. O resultado final ficou disponível, com o hash e a conferência." }
}

export async function reabrirApuracaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const id = String(formData.get("assembleia_id") ?? "")
  if (!id) return { erro: "Assembleia inválida." }
  const motivo = String(formData.get("motivo") ?? "")
  const r = await reabrirApuracao(id, motivo)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/representacao/votacoes/assembleias/${id}`)
  return { ok: "Apuração reaberta. O motivo e o resultado anterior ficaram no livro da apuração." }
}

export async function validarEmSeparadoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const assembleiaId = String(formData.get("assembleia_id") ?? "")
  const id = String(formData.get("em_separado_id") ?? "")
  const status =
    String(formData.get("status") ?? "") === "deferido"
      ? "deferido"
      : "indeferido"
  if (!id) return { erro: "Registro inválido." }
  const r = await validarEmSeparado(id, status)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/representacao/votacoes/assembleias/${assembleiaId}`)
  return { ok: status === "deferido" ? "Voto deferido." : "Voto indeferido." }
}

/** Número inteiro ≥ 0 do formulário; vazio = 0, texto inválido = NaN. */
function inteiro(v: FormDataEntryValue | null): number {
  const t = String(v ?? "").trim()
  if (!t) return 0
  return /^\d+$/.test(t) ? Number(t) : Number.NaN
}

/** Reunião de trabalhadores: presentes e votos por opção, a partir da ata. */
export async function salvarResultadoReuniaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("assembleias")
  const id = String(formData.get("assembleia_id") ?? "")
  if (!id) return { erro: "Assembleia inválida." }
  const presentesTexto = String(formData.get("presentes") ?? "").trim()
  const presentes = presentesTexto ? inteiro(presentesTexto) : null
  const votos = new Map<string, number>()
  for (const [chave, valor] of formData.entries()) {
    if (chave.startsWith("opcao:")) votos.set(chave.slice(6), inteiro(valor))
  }
  const r = await salvarResultadoReuniao(id, { presentes, votos })
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/painel/representacao/votacoes/assembleias/${id}`)
  const aviso = r.avisos?.length ? ` ${r.avisos.join(" ")}` : ""
  return { ok: `Resultado da reunião salvo.${aviso}` }
}
