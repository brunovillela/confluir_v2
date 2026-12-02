"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"

import { mascararEmail, type EstadoForm } from "@/lib/contas"
import { limparCpf, validarCpf } from "@/lib/cpf"
import {
  abrirUrnaDia,
  cancelarCedulaTerminal,
  desparearTerminalMesario,
  emailEhMesario,
  fecharUrnaDia,
  parearTerminalMesario,
  registrarAnomalia,
  registrarPresenca,
  registrarVotoEmSeparado,
} from "@/lib/db/votacao-mesarios"
import { diagnosticarCodigoRecusado } from "@/lib/auth-diagnostico"
import { createClient } from "@/lib/supabase/server"
import { exigirHumano } from "@/lib/turnstile"

// ── Login do mesário (OTP por e-mail) ───────────────────────────────────────

export async function enviarCodigoMesario(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { erro: "Informe um e-mail válido." }
  }
  const erroHumano = await exigirHumano(formData)
  if (erroHumano) return { erro: erroHumano }
  if (!(await emailEhMesario(email))) {
    return {
      erro: "Este e-mail não está cadastrado como mesário. Fale com a organização.",
    }
  }
  const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
  const { erro } = await enviarCodigoAcesso({
    email,
    metadata: { tipo: "mesario" },
    next: "/mesario",
    contexto: "Use o código abaixo para abrir o ambiente do mesário.",
  })
  if (erro) return { erro }
  return { ok: `Código enviado para ${mascararEmail(email)}. Digite-o abaixo.` }
}

export async function confirmarCodigoMesario(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  const token = String(formData.get("token") ?? "").trim()
  if (!/^\d{6,10}$/.test(token)) return { erro: "Código inválido." }
  const supabase = await createClient()
  const { error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: "email",
  })
  if (error) return { erro: await diagnosticarCodigoRecusado({ erro: error, email: email, token, fluxo: "mesario" }) }
  redirect("/mesario")
}

export async function sairMesario(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/mesario")
}

// ── Operação da urna ────────────────────────────────────────────────────────

export async function parearTerminalAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  const codigo = String(formData.get("codigo") ?? "")
  if (!urnaId || !codigo.trim()) return { erro: "Informe o código do terminal." }
  const r = await parearTerminalMesario(urnaId, codigo)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: "Terminal pareado. Já pode liberar as cédulas." }
}

export async function cancelarCedulaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  if (!urnaId) return { erro: "Dados inválidos." }
  const r = await cancelarCedulaTerminal(urnaId)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: "Cédula cancelada. O terminal voltou a aguardar o próximo eleitor." }
}

export async function desparearTerminalAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  if (!urnaId) return { erro: "Dados inválidos." }
  const r = await desparearTerminalMesario(urnaId)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: "Pareamento desfeito. Pareie o novo terminal." }
}

export async function registrarPresencaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  const aptoId = String(formData.get("apto_id") ?? "")
  if (!urnaId || !aptoId) return { erro: "Dados inválidos." }
  const r = await registrarPresenca(urnaId, aptoId)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return {
    ok: r.liberado
      ? "Presença registrada. Cédula liberada no terminal de votação."
      : "Presença registrada. O eleitor votou na urna.",
  }
}

export async function abrirUrnaDiaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  if (!urnaId) return { erro: "Dados inválidos." }
  const r = await abrirUrnaDia(urnaId, {
    primeiroEleitorNome: String(formData.get("primeiro_eleitor") ?? ""),
    atestaLacreRompido: String(formData.get("atesta_lacre") ?? "") === "on",
    lacreBocaNumero: String(formData.get("lacre_boca") ?? "").trim() || null,
    descricao: String(formData.get("descricao") ?? "").trim() || null,
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: "Urna aberta. Já pode registrar as presenças." }
}

export async function fecharUrnaDiaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  if (!urnaId) return { erro: "Dados inválidos." }
  const encerrar = String(formData.get("encerrar") ?? "") === "on"
  const r = await fecharUrnaDia(urnaId, {
    encerrar,
    lacreBocaNumero: String(formData.get("lacre_boca") ?? "").trim() || null,
    descricao: String(formData.get("descricao") ?? "").trim() || null,
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return {
    ok: encerrar
      ? "Urna encerrada. Os trabalhos foram concluídos."
      : "Dia fechado. A boca da urna foi lacrada.",
  }
}

export async function registrarAnomaliaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const urnaId = String(formData.get("urna_id") ?? "")
  const descricao = String(formData.get("descricao") ?? "")
  if (!urnaId) return { erro: "Dados inválidos." }
  const r = await registrarAnomalia(urnaId, descricao)
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: "Anomalia registrada." }
}

export type EstadoEmSeparado = {
  erro?: string
  ok?: boolean
  digital?: boolean
  instrucoes?: string[]
}

export async function registrarEmSeparadoAction(
  _prev: EstadoEmSeparado,
  formData: FormData
): Promise<EstadoEmSeparado> {
  const urnaId = String(formData.get("urna_id") ?? "")
  const nome = String(formData.get("nome") ?? "").trim()
  if (!urnaId || !nome) return { erro: "Informe o nome completo." }

  const cpfBruto = String(formData.get("cpf") ?? "").trim()
  let cpf: string | null = null
  if (cpfBruto) {
    cpf = limparCpf(cpfBruto)
    if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  }
  const dataNascimento = String(formData.get("data_nascimento") ?? "").trim() || null
  const telefone = String(formData.get("telefone") ?? "").trim() || null
  const email = String(formData.get("email") ?? "").trim() || null

  const r = await registrarVotoEmSeparado(urnaId, {
    nome,
    cpf,
    dataNascimento,
    telefone,
    email,
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath(`/mesario/urna/${urnaId}`)
  return { ok: true, digital: r.digital, instrucoes: r.instrucoes }
}
