"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao, requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { cancelarAutorizacao, criarAutorizacoes, salvarLimitesJornada } from "@/lib/db/ponto-autorizacoes"
import { lerLimiteMinutos } from "@/lib/ponto-autorizacoes"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Autorização prévia de hora extra (Onda A — 29/11/2026). A autoridade vem
 * de cuidar do Pessoal ou de coordenar o departamento da pessoa (conferida em
 * lib/db/ponto-autorizacoes), não de uma permissão de módulo.
 */
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim()
const CAMINHO = "/painel/pessoal/ponto/autorizacoes"

function revalidar() {
  revalidatePath(CAMINHO)
  revalidatePath("/painel/pessoal/ponto")
  revalidatePath("/painel/perfil/ponto")
  revalidatePath("/painel")
}

export async function criarAutorizacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const limite = lerLimiteMinutos(t(f, "limite"))
  if (limite !== null && Number.isNaN(limite)) return { erro: "Limite diário inválido: use horas (2) ou horas e minutos (1:30).", campo: "limite" }
  const r = await criarAutorizacoes(sessao, {
    funcionarios: [...new Set(f.getAll("funcionario").map(String).filter(Boolean))],
    inicio: t(f, "inicio"),
    fim: t(f, "fim") || t(f, "inicio"),
    limiteDiarioMin: limite,
    dsrFeriado: f.get("dsr_feriado") === "on",
    motivo: t(f, "motivo"),
  })
  if (r.erro) return { erro: r.erro, campo: r.campo }
  revalidar()
  redirect(`${CAMINHO}?criadas=${r.criadas}`)
}

export async function cancelarAutorizacaoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const r = await cancelarAutorizacao(sessao, t(f, "id"), t(f, "motivo"), f.get("todo_lote") === "on")
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: r.canceladas === 1 ? "Autorização cancelada. A pessoa foi avisada." : `${r.canceladas} autorizações canceladas. As pessoas foram avisadas.` }
}

export async function salvarLimitesAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const min = (k: string, rotulo: string, de: number, ate: number) => {
    const v = lerLimiteMinutos(t(f, k))
    if (v === null || Number.isNaN(v) || v < de || v > ate) throw new Error(`${rotulo}: valor inválido.`)
    return v
  }
  let limites
  try {
    limites = {
      heDiarioMin: min("he", "Limite diário de hora extra", 1, 720),
      intervaloMin: min("intervalo", "Intervalo mínimo", 0, 240),
      interjornadaMin: min("interjornada", "Descanso entre jornadas", 0, 1440),
      jornadaMaxMin: min("jornada", "Jornada máxima", 60, 1440),
      prazoJustificativaDias: Number.parseInt(t(f, "prazo"), 10),
    }
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
  if (!Number.isFinite(limites.prazoJustificativaDias) || limites.prazoJustificativaDias < 1 || limites.prazoJustificativaDias > 60) {
    return { erro: "Prazo da justificativa: de 1 a 60 dias úteis." }
  }
  const r = await salvarLimitesJornada(limites)
  if (r.erro) return { erro: r.erro }
  revalidar()
  return { ok: "Limites salvos." }
}
