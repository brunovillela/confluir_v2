import "server-only"

import { invalidarCacheInadimplencia } from "@/lib/db/filiacao-inadimplencia"
import { lerLotes } from "@/lib/db/fontes"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Gravação da relação de pagamentos (30/11/2026): numa transação só
 * (filiacao_recebe_gravar_lote), sem linha repetida do próprio arquivo, e
 * perguntando antes quando a fonte (ou o grupo) já tem lançamentos na remessa
 * — reenviar o arquivo dobrava a receita.
 */

export type JaLancado = { qtd: number; total: number }
export type ModoExistente = "substituir" | "somar"

export function lerModoExistente(v: unknown): ModoExistente | null {
  return v === "substituir" || v === "somar" ? v : null
}

/** O que a fonte (sem grupo) ou o grupo empresarial já tem lançado na remessa. */
export async function jaLancadoNaRemessa(
  remessaId: string,
  fonteDb: string | null,
  grupoId?: string | null
): Promise<JaLancado> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linhas = await lerLotes<{ valor: number | null }>((de, ate) => {
    let q = admin
      .from("filiacao_recebe")
      .select("valor")
      .eq("remessa_id", remessaId)
      .eq("emp_proprietaria_id", emp)
    if (grupoId) q = q.eq("grupo_empresarial_id", grupoId)
    else {
      q = q.is("grupo_empresarial_id", null)
      q = fonteDb ? q.eq("fonte_pg_id", fonteDb) : q.is("fonte_pg_id", null)
    }
    return q.order("id").range(de, ate)
  })
  return { qtd: linhas.length, total: linhas.reduce((s, l) => s + Number(l.valor ?? 0), 0) }
}

export function textoJaLancado(j: JaLancado): string {
  const total = j.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })
  return `Esta ${j.qtd === 1 ? "relação já tem 1 lançamento" : `relação já tem ${j.qtd.toLocaleString("pt-BR")} lançamentos`} nesta remessa (${total}). Substitua a relação anterior por esta ou some aos lançamentos — reenviar o mesmo arquivo somando dobra a receita.`
}

type ItemComIdentidade = { cpf: string | null; matriculaFonte: string | null; nome: string | null; valor: number }

/**
 * Linhas repetidas DENTRO do arquivo: mesma pessoa (CPF; sem CPF, matrícula
 * na fonte; sem as duas, o nome) com o mesmo valor. A primeira fica; as
 * outras voltam como erro da linha. Mesma pessoa com valores diferentes
 * passa (pode ser acerto de mês anterior).
 */
export function separarRepetidas<T extends ItemComIdentidade>(
  itens: T[]
): { unicos: T[]; repetidas: { item: T; primeira: T }[] } {
  const vistos = new Map<string, T>()
  const unicos: T[] = []
  const repetidas: { item: T; primeira: T }[] = []
  for (const item of itens) {
    const quem = item.cpf
      ? `c:${item.cpf}`
      : item.matriculaFonte
        ? `m:${item.matriculaFonte}`
        : item.nome
          ? `n:${item.nome.trim().toLowerCase()}`
          : null
    const chave = quem ? `${quem}|${item.valor.toFixed(2)}` : null
    const primeira = chave ? vistos.get(chave) : undefined
    if (primeira) {
      repetidas.push({ item, primeira })
      continue
    }
    if (chave) vistos.set(chave, item)
    unicos.push(item)
  }
  return { unicos, repetidas }
}

export type LinhaGravar = {
  fonte_pg_id: string | null
  filiado_id: string | null
  cpf: string | null
  fonte_pg_matricula: string | null
  nome: string | null
  valor: number
  forma_recebimento: string
}

/** Grava (ou substitui) a relação numa transação. */
export async function gravarRelacao(p: {
  remessaId: string
  fonteDb: string | null
  grupoId?: string | null
  substituir: boolean
  linhas: LinhaGravar[]
}): Promise<{ erro?: string; removidos: number; inseridos: number }> {
  const { data, error } = await (await createAdminClient()).rpc("filiacao_recebe_gravar_lote", {
    p_emp: await tenantAtual(),
    p_remessa: p.remessaId,
    p_fonte: p.grupoId ? null : p.fonteDb,
    p_grupo: p.grupoId ?? null,
    p_substituir: p.substituir,
    p_linhas: p.linhas,
  })
  if (error) return { erro: `Falha ao gravar os lançamentos (nada foi gravado): ${mensagemErro(error)}`, removidos: 0, inseridos: 0 }
  const r = (data ?? {}) as { removidos?: number; inseridos?: number }
  // Quem pagou mudou: a apuração da inadimplência (cache de 10 min) refaz.
  invalidarCacheInadimplencia(await tenantAtual())
  return { removidos: Number(r.removidos ?? 0), inseridos: Number(r.inseridos ?? 0) }
}
