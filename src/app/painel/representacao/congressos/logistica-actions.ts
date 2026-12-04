"use server"

import { mensagemErro } from "@/lib/erro-amigavel"
import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { CATEGORIAS_ORCAMENTO, type CategoriaOrcamento, type EntradaLogistica } from "@/lib/congressos/logistica"
import { obterCongresso, type Congresso } from "@/lib/db/congressos"
import {
  encaminharAViagens,
  excluirLinhaOrcamento,
  fecharRateio,
  reabrirRateio,
  registrarPagamentoRateio,
  salvarLinhaOrcamento,
  salvarLogistica,
  type Autor,
} from "@/lib/db/congressos-logistica"
import { tenantAtual } from "@/lib/tenant"

/**
 * Congressos — ações da logística e dos custos (Fase 13). Necessidades,
 * orçamento e rateio: gestão do congresso. Encaminhar à Viagens: equipe de
 * Viagens (as regras do módulo Viagens continuam valendo).
 */

type Resp = { erro?: string; ok?: string }

async function contexto(congressoId: string, chave: string, outras: string[] = []): Promise<{ c: Congresso; autor: Autor }> {
  const s = await requirePermissao(chave, outras)
  const c = await obterCongresso(congressoId)
  if (!c) throw new Error("Congresso não encontrado.")
  const nome = s.usuario.nome_guerra || s.usuario.nome_completo || s.usuario.email || "Painel"
  return { c, autor: { nome, usuarioId: (s.usuario.id as string) ?? null } }
}

async function rodar<T extends Resp>(congressoId: string, chave: string, outras: string[], f: (ctx: { c: Congresso; autor: Autor }) => Promise<T>): Promise<T | Resp> {
  try {
    const r = await f(await contexto(congressoId, chave, outras))
    if (!r.erro) revalidatePath(`/painel/representacao/congressos/${congressoId}`, "layout")
    return r
  } catch (e) {
    return { erro: mensagemErro(e) }
  }
}

function entrada(d: Partial<EntradaLogistica>): EntradaLogistica {
  return {
    naoPrecisa: !!d.naoPrecisa,
    hospedagem: !!d.hospedagem,
    chegada: d.chegada || null,
    saida: d.saida || null,
    quarto: d.quarto ?? null,
    dividirCom: d.dividirCom ?? null,
    transporte: !!d.transporte,
    cidadeOrigem: d.cidadeOrigem ?? null,
    modal: d.modal ?? null,
    alimentacao: d.alimentacao ?? null,
    observacoes: d.observacoes ?? null,
  }
}

export async function salvarLogisticaAction(congressoId: string, participanteId: string, d: Partial<EntradaLogistica>): Promise<Resp> {
  return rodar(congressoId, "congressos_gestao", [], async ({ c }) => salvarLogistica(c, await tenantAtual(), participanteId, entrada(d), "comissao"))
}

/** Pelo link pessoal: a própria pessoa informa o que precisa. */
export async function minhaLogisticaAction(token: string, d: Partial<EntradaLogistica>): Promise<Resp> {
  try {
    const { participantePeloLink } = await import("@/lib/db/congressos-mocoes")
    const tenantId = await tenantAtual()
    const p = await participantePeloLink(String(token ?? ""), tenantId)
    if (!p) return { erro: "Link inválido." }
    const c = await obterCongresso(p.congressoId)
    if (!c) return { erro: "Congresso não encontrado." }
    const r = await salvarLogistica(c, tenantId, p.id, entrada(d), "participante")
    if (!r.erro) revalidatePath(`/congresso/eu/${token}`)
    return r
  } catch (e) {
    console.error("Logística pelo link:", e)
    return { erro: "Não foi possível salvar agora. Tente de novo." }
  }
}

export async function encaminharAction(congressoId: string, participanteIds: string[], departamentoId: string): Promise<Resp & { falhas?: { nome: string; motivo: string }[] }> {
  if (!Array.isArray(participanteIds) || participanteIds.length === 0) return { erro: "Selecione quem encaminhar." }
  return rodar(congressoId, "viagens_gestao", [], ({ c, autor }) => encaminharAViagens(c, participanteIds, { departamentoId, autor }))
}

export async function salvarLinhaOrcamentoAction(
  congressoId: string,
  d: { id?: string; categoria: string; descricao: string; previsto: number; ratear: boolean }
): Promise<Resp> {
  if (!CATEGORIAS_ORCAMENTO.includes(d.categoria as CategoriaOrcamento)) return { erro: "Categoria inválida." }
  return rodar(congressoId, "congressos_gestao", [], ({ c }) =>
    salvarLinhaOrcamento(c, { id: d.id, categoria: d.categoria as CategoriaOrcamento, descricao: String(d.descricao ?? ""), previsto: Number(d.previsto), ratear: !!d.ratear })
  )
}

export async function excluirLinhaOrcamentoAction(congressoId: string, id: string): Promise<Resp> {
  return rodar(congressoId, "congressos_gestao", [], ({ c }) => excluirLinhaOrcamento(c, id))
}

export async function fecharRateioAction(congressoId: string, d: { origem: "previsto" | "informado"; total: number }): Promise<Resp> {
  if (!["previsto", "informado"].includes(d.origem)) return { erro: "Origem inválida." }
  return rodar(congressoId, "congressos_gestao", [], ({ c, autor }) => fecharRateio(c, { origem: d.origem, total: Number(d.total), autor }))
}

export async function reabrirRateioAction(congressoId: string, motivo: string): Promise<Resp> {
  return rodar(congressoId, "congressos_gestao", [], ({ c, autor }) => reabrirRateio(c, { motivo: String(motivo ?? ""), autor }))
}

export async function pagamentoRateioAction(
  congressoId: string,
  d: { id: string; pagoEm: string | null; pagoValor: number | null; pagoObs: string | null }
): Promise<Resp> {
  return rodar(congressoId, "congressos_gestao", [], ({ c }) =>
    registrarPagamentoRateio(c, { id: d.id, pagoEm: d.pagoEm || null, pagoValor: d.pagoValor == null ? null : Number(d.pagoValor), pagoObs: d.pagoObs })
  )
}
