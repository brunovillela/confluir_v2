import "server-only"

import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * POSSÍVEL DUPLICIDADE NA HORA DE PAGAR (07/11/2026). A regra "duplicidade"
 * da auditoria só confere na criação e o alerta fica guardado na ordem; aqui a
 * mesma conferência é feita ao vivo para quem vai pagar: outra ordem não
 * cancelada do mesmo favorecido (empresa ou pessoa do quadro), mesmo valor
 * cobrado e vencimento a até JANELA_DIAS dias.
 */
export const JANELA_DIAS = 7

export type OrdemParaComparar = {
  id: string
  valor_inicial_cobranca: number | null
  vencimento: string | null
  beneficiario_fornecedor_id: string | null
  fornecedor_id: string | null
  beneficiario_usuario_id: string | null
}

export type OrdemParecida = {
  id: string
  codigo: string | null
  situacao: string | null
  vencimento: string | null
}

const FORA = ["Cancelada", "Estornado"]

function chave(o: Pick<OrdemParaComparar, "beneficiario_fornecedor_id" | "fornecedor_id" | "beneficiario_usuario_id">): string | null {
  const empresa = o.beneficiario_fornecedor_id ?? o.fornecedor_id
  if (empresa) return `e:${empresa}`
  if (o.beneficiario_usuario_id) return `u:${o.beneficiario_usuario_id}`
  return null
}

const centavos = (v: unknown) => Math.round(Number(v) * 100)

function diasEntre(a: string, b: string): number {
  return Math.abs(Date.parse(`${a.slice(0, 10)}T12:00:00Z`) - Date.parse(`${b.slice(0, 10)}T12:00:00Z`)) / 86_400_000
}

function somarDias(data: string, dias: number): string {
  const d = new Date(`${data.slice(0, 10)}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Para cada ordem, as outras que parecem a mesma cobrança. */
export async function ordensParecidas(ordens: OrdemParaComparar[]): Promise<Map<string, OrdemParecida[]>> {
  const resultado = new Map<string, OrdemParecida[]>()
  const alvo = ordens.filter((o) => chave(o) && o.vencimento && Number(o.valor_inicial_cobranca) > 0)
  if (alvo.length === 0) return resultado

  const empresas = [...new Set(alvo.map((o) => o.beneficiario_fornecedor_id ?? o.fornecedor_id).filter((v): v is string => !!v))]
  const usuarios = [...new Set(alvo.filter((o) => !(o.beneficiario_fornecedor_id ?? o.fornecedor_id)).map((o) => o.beneficiario_usuario_id!))]
  const datas = alvo.map((o) => o.vencimento!.slice(0, 10)).sort()
  const de = somarDias(datas[0], -JANELA_DIAS)
  const ate = somarDias(datas[datas.length - 1], JANELA_DIAS)
  const valores = [...new Set(alvo.map((o) => Number(o.valor_inicial_cobranca)))]

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  type Candidata = OrdemParecida & OrdemParaComparar
  const candidatas: Candidata[] = []
  // Fatias pequenas: a lista de ids vai na URL do PostgREST.
  const filtros: string[] = []
  for (let i = 0; i < empresas.length; i += 60) {
    const f = empresas.slice(i, i + 60).join(",")
    filtros.push(`beneficiario_fornecedor_id.in.(${f}),fornecedor_id.in.(${f})`)
  }
  for (let i = 0; i < usuarios.length; i += 60) filtros.push(`beneficiario_usuario_id.in.(${usuarios.slice(i, i + 60).join(",")})`)
  for (let i = 0; i < valores.length; i += 150) {
    const fatiaValores = valores.slice(i, i + 150)
    for (const f of filtros) {
      const { data, error } = await admin
        .from("ordens_pagamento")
        .select("id, codigo, situacao, vencimento, valor_inicial_cobranca, beneficiario_fornecedor_id, fornecedor_id, beneficiario_usuario_id")
        .eq("emp_proprietaria_id", emp)
        .not("excluido", "is", true)
        .not("situacao", "in", `(${FORA.map((s) => `"${s}"`).join(",")})`)
        .in("valor_inicial_cobranca", fatiaValores)
        .gte("vencimento", de)
        .lte("vencimento", ate)
        .or(f)
        .limit(1000)
      if (error) throw new Error(`Não foi possível conferir duplicidades: ${mensagemErro(error)}`)
      candidatas.push(...((data ?? []) as Candidata[]))
    }
  }

  const porChave = new Map<string, Candidata[]>()
  const vistos = new Set<string>()
  for (const c of candidatas) {
    if (vistos.has(c.id)) continue
    vistos.add(c.id)
    const k = chave(c)
    if (!k) continue
    porChave.set(k, [...(porChave.get(k) ?? []), c])
  }
  // Pares já conferidos ("não é a mesma cobrança", 26/11/2026): o evento fica
  // nas duas ordens, com a outra em dados.outra.
  const descartados = new Set<string>()
  for (let i = 0; i < alvo.length; i += 150) {
    const { data: evs } = await admin
      .from("ordens_pagamento_eventos")
      .select("ordem_id, tipo, dados, created_at")
      .in("tipo", ["duplicidade_descartada", "duplicidade_restaurada"])
      .in("ordem_id", alvo.slice(i, i + 150).map((o) => o.id))
      .order("created_at", { ascending: true })
    // Desfeita depois (29/11/2026): o par volta. Vale o último evento do par.
    for (const e of (evs ?? []) as { ordem_id: string; tipo: string; dados: { outra?: string } | null }[]) {
      if (!e.dados?.outra) continue
      const k = `${e.ordem_id}|${e.dados.outra}`
      if (e.tipo === "duplicidade_descartada") descartados.add(k)
      else descartados.delete(k)
    }
  }
  for (const o of alvo) {
    const parecidas = (porChave.get(chave(o)!) ?? []).filter(
      (c) =>
        c.id !== o.id &&
        !descartados.has(`${o.id}|${c.id}`) &&
        !descartados.has(`${c.id}|${o.id}`) &&
        centavos(c.valor_inicial_cobranca) === centavos(o.valor_inicial_cobranca) &&
        c.vencimento &&
        diasEntre(c.vencimento, o.vencimento!) <= JANELA_DIAS
    )
    if (parecidas.length) {
      resultado.set(
        o.id,
        parecidas.map((c) => ({ id: c.id, codigo: c.codigo, situacao: c.situacao, vencimento: c.vencimento }))
      )
    }
  }
  return resultado
}

/** "2026.1020.1552.2301 (Paga), 2026.… (A pagar)". */
export function descreverParecidas(lista: OrdemParecida[]): string {
  return lista.map((p) => `${p.codigo ?? "ordem"} (${p.situacao ?? "—"})`).join(", ")
}

/** Conferência em vigor ("não é a mesma cobrança") de uma ordem, pela trilha. */
export type ConferenciaDuplicidade = { outra: string; descricao: string | null; quando: string; usuario: string | null }

/**
 * Pares conferidos que ainda valem: o último evento de cada "outra" é o
 * descarte (o "Desfazer conferência" grava duplicidade_restaurada).
 */
export function conferenciasEmVigor(
  eventos: { tipo: string; dados: Record<string, unknown> | null; descricao: string | null; quando: string; usuario: string | null }[]
): ConferenciaDuplicidade[] {
  const porOutra = new Map<string, ConferenciaDuplicidade | null>()
  for (const e of eventos) {
    const outra = typeof e.dados?.outra === "string" ? e.dados.outra : null
    if (!outra) continue
    if (e.tipo === "duplicidade_descartada") porOutra.set(outra, { outra, descricao: e.descricao, quando: e.quando, usuario: e.usuario })
    else if (e.tipo === "duplicidade_restaurada") porOutra.set(outra, null)
  }
  return [...porOutra.values()].filter((c): c is ConferenciaDuplicidade => c !== null)
}

/**
 * SEGUNDO PAGAMENTO (30/11/2026): a outra ordem do par já saiu ou está saindo
 * — Paga, ou Processando (feita no banco). É o caso em que o dinheiro pode
 * sair duas vezes; o par de R$ 500 de 15/10 (uma Paga, a outra Processando)
 * passou só com o aviso amarelo.
 */
export const SITUACOES_JA_PAGAS = ["Paga", "Processando"]

export function jaPagas(lista: OrdemParecida[]): OrdemParecida[] {
  return lista.filter((p) => SITUACOES_JA_PAGAS.includes(String(p.situacao)))
}

/** As parecidas de uma ordem, lidas pelo id (vazio se não houver ou der erro). */
export async function parecidasDaOrdem(id: string): Promise<OrdemParecida[]> {
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("ordens_pagamento")
    .select("id, valor_inicial_cobranca, vencimento, beneficiario_fornecedor_id, fornecedor_id, beneficiario_usuario_id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!o) return []
  return ((await ordensParecidas([o as OrdemParaComparar]).catch(() => new Map<string, OrdemParecida[]>())).get(id) ?? [])
}
