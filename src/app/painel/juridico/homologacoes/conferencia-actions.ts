"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { criarIrregularidade, excluirIrregularidade, mudarIrregularidade, salvarVerbas } from "@/lib/db/juridico-homologacao"
import { irregularidadeValida, verbaValida, type Verba } from "@/lib/juridico-homologacao"
import { parseMoedaBR } from "@/lib/valores"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TETO = 100_000_000
const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim()

async function entrar(fd: FormData): Promise<{ id: string; usuarioId: string; erro?: string }> {
  const sessao = await requirePermissao("juridico_homologacoes", ["juridico_geral", "juridico_gestao"])
  const id = texto(fd, "homologacao_id")
  return { id, usuarioId: String(sessao.usuario.id), ...(UUID.test(id) ? {} : { erro: "Homologação inválida." }) }
}

/** Vazio = não informado; negativo, sem número ou absurdo = erro. */
function valor(bruto: string): { v: number | null; erro?: boolean } {
  if (!bruto.trim()) return { v: null }
  const n = parseMoedaBR(bruto)
  return n === null || n < 0 || n >= TETO ? { v: null, erro: true } : { v: Math.round(n * 100) / 100 }
}

function terminar(id: string, ok: string): EstadoForm {
  revalidatePath("/painel/juridico/homologacoes")
  revalidatePath(`/painel/juridico/homologacoes/${id}`)
  return { ok }
}

export async function salvarVerbasAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { id, erro } = await entrar(fd)
  if (erro) return { erro }
  const nomes = fd.getAll("verba").map(String)
  const descricoes = fd.getAll("descricao").map((d) => String(d).trim().slice(0, 200))
  const termos = fd.getAll("valor_termo").map(String)
  const devidos = fd.getAll("valor_devido").map(String)
  const verbas: Verba[] = []
  for (const [i, verba] of nomes.entries()) {
    const descricao = descricoes[i] || null
    const termo = valor(termos[i] ?? "")
    const devido = valor(devidos[i] ?? "")
    const n = `Linha ${i + 1}: `
    if (!verba) {
      if (descricao || termos[i]?.trim() || devidos[i]?.trim()) return { erro: `${n}escolha a verba.` }
      continue
    }
    if (!verbaValida(verba)) return { erro: `${n}verba inválida.` }
    if (verba === "outra" && !descricao) return { erro: `${n}diga qual é a outra verba.` }
    if (termo.erro || devido.erro) return { erro: `${n}confira os valores (ex.: 1.234,56).` }
    verbas.push({ verba, descricao, valor_termo: termo.v, valor_devido: devido.v })
  }
  if (verbas.length > 60) return { erro: "São no máximo 60 verbas por homologação." }
  const r = await salvarVerbas(id, verbas)
  return r.erro ? { erro: r.erro } : terminar(id, "Verbas salvas.")
}

export async function criarIrregularidadeAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro } = await entrar(fd)
  if (erro) return { erro }
  const tipo = texto(fd, "tipo")
  const detalhe = texto(fd, "detalhe").slice(0, 4000) || null
  const estimado = valor(texto(fd, "valor_estimado"))
  if (!irregularidadeValida(tipo)) return { erro: "Escolha a irregularidade." }
  if (tipo === "outra" && !detalhe) return { erro: "Descreva a irregularidade." }
  if (estimado.erro) return { erro: "Confira o valor estimado (ex.: 1.234,56)." }
  const r = await criarIrregularidade(id, { tipo, detalhe, valor_estimado: estimado.v }, usuarioId)
  return r.erro ? { erro: r.erro } : terminar(id, "Irregularidade registrada.")
}

export async function mudarIrregularidadeAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro } = await entrar(fd)
  if (erro) return { erro }
  const item = texto(fd, "id")
  const situacao = texto(fd, "situacao")
  if (!UUID.test(item)) return { erro: "Irregularidade inválida." }
  if (situacao !== "aberta" && situacao !== "resolvida" && situacao !== "sem_solucao") return { erro: "Escolha como terminou." }
  const recuperado = valor(situacao === "resolvida" ? texto(fd, "valor_recuperado") : "")
  if (recuperado.erro) return { erro: "Confira o valor recuperado (ex.: 1.234,56)." }
  const resolucao = situacao === "aberta" ? null : texto(fd, "resolucao").slice(0, 2000) || null
  const r = await mudarIrregularidade(id, item, { situacao, valor_recuperado: recuperado.v, resolucao }, usuarioId)
  return r.erro ? { erro: r.erro } : terminar(id, situacao === "aberta" ? "Irregularidade reaberta." : "Irregularidade encerrada.")
}

export async function excluirIrregularidadeAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { id, erro } = await entrar(fd)
  if (erro) return { erro }
  const item = texto(fd, "id")
  if (!UUID.test(item)) return { erro: "Irregularidade inválida." }
  const r = await excluirIrregularidade(id, item)
  return r.erro ? { erro: r.erro } : terminar(id, "Irregularidade excluída.")
}
