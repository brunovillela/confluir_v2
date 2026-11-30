"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  admitirFuncionario,
  concluirRoteiro,
  cortarAcesso,
  decidirExperiencia,
  desligarFuncionario,
  marcarItem,
  salvarItensDaEntidade,
  salvarMotivoDesligamento,
} from "@/lib/db/pessoal-roteiro"

/** Roteiro de admissão e de desligamento (30/11/2026). */
const t = (f: FormData, k: string) => String(f.get(k) ?? "").trim()
const n = (f: FormData, k: string) => (t(f, k) ? Number(t(f, k)) : null)
const CAMINHO = "/painel/pessoal/roteiros"

function revalidar(id?: string) {
  revalidatePath(CAMINHO)
  if (id) revalidatePath(`${CAMINHO}/${id}`)
  revalidatePath("/painel/pessoal")
}

export type EstadoAdmissao = EstadoForm & { valores?: Record<string, string>; parecidos?: { nome: string | null; email: string | null }[] }

export async function admitirAction(_p: EstadoAdmissao, f: FormData): Promise<EstadoAdmissao> {
  const sessao = await requirePermissao("pessoal_gestao")
  const valores = Object.fromEntries([...f.entries()].filter(([k]) => !k.startsWith("$")).map(([k, v]) => [k, String(v)]))
  const r = await admitirFuncionario(
    {
      cpf: t(f, "cpf"),
      nome: t(f, "nome"),
      email: t(f, "email"),
      vinculo: t(f, "vinculo"),
      cargo: t(f, "cargo"),
      lotacao: t(f, "lotacao"),
      regime: t(f, "regime"),
      matricula: t(f, "matricula"),
      admissao: t(f, "admissao"),
      experiencia: f.get("experiencia") === "on",
      dias1: n(f, "dias1"),
      dias2: n(f, "dias2"),
      nomeConfirmado: f.get("nome_confirmado") === "on",
    },
    String(sessao.usuario.id)
  )
  if (r.parecidos) {
    return {
      valores,
      parecidos: r.parecidos,
      erro: "Já há cadastro com este nome, sem este CPF. Se for a mesma pessoa, corrija o CPF no cadastro dela; se for outra, marque a confirmação e envie de novo.",
    }
  }
  if (r.erro || !r.roteiroId) return { valores, erro: r.erro ?? "Não foi possível admitir." }
  revalidar()
  revalidatePath("/painel/pessoal/funcionarios")
  redirect(`${CAMINHO}/${r.roteiroId}?novo=1`)
}

export async function desligarAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const r = await desligarFuncionario(t(f, "vinculo_id"), { data: t(f, "data"), motivo: t(f, "motivo"), aviso: t(f, "aviso") }, String(sessao.usuario.id))
  if (r.erro || !r.roteiroId) return { erro: r.erro ?? "Não foi possível desligar." }
  revalidar()
  revalidatePath("/painel/pessoal/funcionarios")
  redirect(`${CAMINHO}/${r.roteiroId}?novo=1`)
}

export async function motivoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const id = t(f, "id")
  const r = await salvarMotivoDesligamento(id, t(f, "motivo"), t(f, "aviso"))
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  return { ok: "Motivo gravado." }
}

export async function marcarItemAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = t(f, "id")
  const s = t(f, "situacao")
  const situacao = s === "feito" || s === "dispensado" ? s : null
  const r = await marcarItem(id, t(f, "chave"), situacao, t(f, "obs") || null, String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  return { ok: situacao === "feito" ? "Marcado como feito." : situacao === "dispensado" ? "Item dispensado." : "Marca desfeita." }
}

export async function cortarAcessoAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const id = t(f, "id")
  const r = await cortarAcesso(id)
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  return { ok: r.ok }
}

export async function concluirAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const id = t(f, "id")
  const reabrir = t(f, "reabrir") === "1"
  const r = await concluirRoteiro(id, String(sessao.usuario.id), reabrir)
  if (r.erro) return { erro: r.erro }
  revalidar(id)
  return { ok: reabrir ? "Roteiro reaberto." : "Roteiro concluído." }
}

export async function itensEntidadeAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  await requirePermissao("pessoal_gestao")
  const tipo = t(f, "tipo") === "desligamento" ? "desligamento" : "admissao"
  const r = await salvarItensDaEntidade(tipo, t(f, "itens").split(/\r?\n/))
  if (r.erro) return { erro: r.erro }
  revalidatePath(CAMINHO, "layout")
  return { ok: "Itens gravados." }
}

export async function experienciaAction(_p: EstadoForm, f: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("pessoal_gestao")
  const decisao = t(f, "decisao")
  if (decisao !== "prorrogar" && decisao !== "efetivar" && decisao !== "desligar") return { erro: "Decisão inválida." }
  const vinculoId = t(f, "vinculo_id")
  const r = await decidirExperiencia(vinculoId, t(f, "etapa") === "prorrogacao" ? "prorrogacao" : "primeiro", decisao, n(f, "dias2"), String(sessao.usuario.id))
  if (r.erro) return { erro: r.erro }
  revalidar()
  if (decisao === "desligar") redirect(`${CAMINHO}/desligar?vinculo=${vinculoId}&motivo=fim_experiencia`)
  return { ok: decisao === "prorrogar" ? "Experiência prorrogada." : "Efetivação registrada." }
}
