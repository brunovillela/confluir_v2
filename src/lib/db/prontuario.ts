import "server-only"
import { tenantAtual } from "@/lib/tenant"

import { registrosSeletivos } from "@/lib/db/fontes"
import { createAdminClient } from "@/lib/supabase/admin"
import { grafiasDoCpf } from "@/lib/cpf"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Prontuário do filiado — "log de vida" no sindicato (atendimentos,
 * homologações, hospedagens, atualizações cadastrais…). Tabela
 * `filiacao_prontuario` migrada do Bubble (12,9k registros previstos):
 *  - FK principal: `filiacao_id` → filiacoes
 *  - `tipo` categoriza o evento; `data` é TIMESTAMPTZ
 *  - `diretor_funcionario_id` → usuarios (responsável pelo registro)
 *  - FKs opcionais: homologacao_id, hospedagem_id
 * Permissões: filiacao_filiados vê; filiacao_gestao cria/edita.
 */

export type Apontamento = {
  id: string
  data: string | null
  tipo: string | null
  descricao: string | null
  autor: string | null
  homologacaoId: string | null
  hospedagemId: string | null
  created_at: string | null
  /** manual = escrita por alguém no formulário (edita e apaga); sistema/bubble = só leitura. */
  origem: "manual" | "sistema" | "bubble"
  /** Última edição pelo painel: quem e quando (nulos se nunca editado). */
  editadoPor?: string | null
  editadoEm?: string | null
}

export type ProntuarioFiliado = {
  disponivel: boolean
  total: number
  apontamentos: Apontamento[]
}

/** PGRST205/42P01 = tabela ainda não existe no banco. */
function tabelaAusente(erro: { code?: string } | null): boolean {
  return erro?.code === "PGRST205" || erro?.code === "42P01"
}

async function nomesDeUsuarios(ids: string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>()
  if (ids.length === 0) return nomes
  const admin = await createAdminClient()
  for (let de = 0; de < ids.length; de += 100) {
    const { data } = await admin
      .from("usuarios")
      .select("id, nome_completo, nome_guerra")
      .in("id", ids.slice(de, de + 100))
    for (const u of data ?? []) {
      const nome = u.nome_guerra ?? u.nome_completo
      if (nome) nomes.set(u.id, nome)
    }
  }
  return nomes
}

export async function listarProntuario(
  filiacaoId: string,
  limite?: number
): Promise<ProntuarioFiliado> {
  const admin = await createAdminClient()
  let q = admin
    .from("filiacao_prontuario")
    .select(
      "id, data, tipo, descricao, diretor_funcionario_id, homologacao_id, hospedagem_id, created_at, origem, editado_em, editado_por",
      { count: "exact" }
    )
    .eq("filiacao_id", filiacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("data", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false, nullsFirst: false })
  if (limite) q = q.limit(limite)

  const { data, count, error } = await q
  if (error) {
    if (tabelaAusente(error)) {
      return { disponivel: false, total: 0, apontamentos: [] }
    }
    throw new Error(`Falha ao carregar o prontuário: ${mensagemErro(error)}`)
  }

  const autores = await nomesDeUsuarios([
    ...new Set(
      (data ?? [])
        .flatMap((a) => [a.diretor_funcionario_id, a.editado_por])
        .filter((v): v is string => Boolean(v))
    ),
  ])

  return {
    disponivel: true,
    total: count ?? 0,
    apontamentos: (data ?? []).map((a) => ({
      id: a.id,
      data: a.data,
      tipo: a.tipo,
      descricao: a.descricao,
      autor: a.diretor_funcionario_id
        ? (autores.get(a.diretor_funcionario_id) ?? null)
        : null,
      homologacaoId: a.homologacao_id,
      hospedagemId: a.hospedagem_id,
      created_at: a.created_at,
      origem: (a.origem === "manual" || a.origem === "bubble" ? a.origem : "sistema") as Apontamento["origem"],
      editadoPor: a.editado_por ? (autores.get(a.editado_por) ?? null) : null,
      editadoEm: a.editado_em ?? null,
    })),
  }
}

export type ApontamentoGeral = Apontamento & {
  /** Quem registrou (usuarios.id); null no histórico do Bubble. */
  autorId: string | null
  filiadoId: string | null
  filiadoNome: string | null
  filiadoCondicao: string | null
}

/**
 * Todos os apontamentos do tenant (página geral). ~13k linhas quando a
 * carga terminar — leitura em lotes com cache em memória por 5 minutos;
 * nomes de filiados resolvidos pelo snapshot de fontes (sem N queries).
 */
// Um processo atende várias entidades (multi-tenant por subdomínio): o cache
// é por tenant, senão uma entidade recebia por 5 min os prontuários da outra.
const cacheGeral = new Map<
  string,
  {
    expira: number
    dados: { apontamentos: ApontamentoGeral[]; tipos: string[] }
  }
>()

/** Com o tenant, descarta só o dele; sem (fora de requisição), descarta todos. */
export function invalidarCacheProntuarios(tenantId?: string) {
  if (tenantId) cacheGeral.delete(tenantId)
  else cacheGeral.clear()
}

export async function listarTodosProntuarios(): Promise<{
  disponivel: boolean
  apontamentos: ApontamentoGeral[]
  tipos: string[]
}> {
  const emp = await tenantAtual()
  const guardado = cacheGeral.get(emp)
  if (guardado && guardado.expira > Date.now()) {
    return { disponivel: true, ...guardado.dados }
  }

  const admin = await createAdminClient()

  type Bruto = {
    id: string
    filiacao_id: string | null
    data: string | null
    tipo: string | null
    descricao: string | null
    diretor_funcionario_id: string | null
    homologacao_id: string | null
    hospedagem_id: string | null
    created_at: string | null
    origem: string | null
  }
  const brutos: Bruto[] = []
  const LOTE = 1000
  for (let de = 0; ; de += LOTE) {
    const { data, error } = await admin
      .from("filiacao_prontuario")
      .select(
        "id, filiacao_id, data, tipo, descricao, diretor_funcionario_id, homologacao_id, hospedagem_id, created_at, origem"
      )
      .eq("emp_proprietaria_id", await tenantAtual())
      .order("id", { ascending: true })
      .range(de, de + LOTE - 1)
    if (error) {
      if (tabelaAusente(error)) {
        return { disponivel: false, apontamentos: [], tipos: [] }
      }
      throw new Error(`Falha ao carregar os prontuários: ${mensagemErro(error)}`)
    }
    brutos.push(...(data ?? []))
    if (!data || data.length < LOTE) break
  }

  // Nome e condição só dos filiados que têm apontamento (antes vinha da
  // leitura de todas as filiações da entidade, 04/12/2026).
  const registros = await registrosSeletivos({ ids: brutos.map((a) => a.filiacao_id) })
  const registroPorId = new Map(registros.map((r) => [r.id, r]))

  const autores = await nomesDeUsuarios([
    ...new Set(
      brutos
        .map((a) => a.diretor_funcionario_id)
        .filter((v): v is string => Boolean(v))
    ),
  ])

  const apontamentos: ApontamentoGeral[] = brutos
    .map((a) => {
      const registro = a.filiacao_id
        ? registroPorId.get(a.filiacao_id)
        : undefined
      return {
        id: a.id,
        data: a.data,
        tipo: a.tipo,
        descricao: a.descricao,
        autor: a.diretor_funcionario_id
          ? (autores.get(a.diretor_funcionario_id) ?? null)
          : null,
        homologacaoId: a.homologacao_id,
        hospedagemId: a.hospedagem_id,
        created_at: a.created_at,
        autorId: a.diretor_funcionario_id,
        origem: (a.origem === "manual" || a.origem === "bubble" ? a.origem : "sistema") as Apontamento["origem"],
        filiadoId: a.filiacao_id,
        filiadoNome: registro?.nome_completo ?? null,
        filiadoCondicao: registro?.filiacao_condicao ?? null,
      }
    })
    .sort((a, b) => {
      const da = a.data ?? a.created_at
      const db = b.data ?? b.created_at
      if (da === null && db === null) return 0
      if (da === null) return 1
      if (db === null) return -1
      return db.localeCompare(da)
    })

  const tipos = [
    ...new Set(
      apontamentos.map((a) => a.tipo).filter((v): v is string => Boolean(v))
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"))

  cacheGeral.set(emp, {
    expira: Date.now() + 5 * 60_000,
    dados: { apontamentos, tipos },
  })
  return { disponivel: true, apontamentos, tipos }
}

/** Tipos já usados (datalist do formulário). */
export async function tiposDeProntuario(): Promise<string[]> {
  const geral = await listarTodosProntuarios()
  return geral.tipos
}

/**
 * Nota automática no prontuário (origem "sistema": não se edita nem se apaga
 * na tela). Não derruba a ação que a chamou: falha vira aviso no log.
 */
export async function anotarNoProntuario(p: {
  filiacaoId: string
  tipo: string
  descricao: string
  usuarioId: string | null
  /** Liga a nota à homologação (Jurídico), como no histórico do Bubble. */
  homologacaoId?: string | null
}): Promise<void> {
  const admin = await createAdminClient()
  const agora = new Date().toISOString()
  const { error } = await admin.from("filiacao_prontuario").insert({
    filiacao_id: p.filiacaoId,
    data: agora,
    tipo: p.tipo,
    descricao: p.descricao,
    diretor_funcionario_id: p.usuarioId,
    ...(p.homologacaoId ? { homologacao_id: p.homologacaoId } : {}),
    emp_proprietaria_id: await tenantAtual(),
    origem: "sistema",
    created_at: agora,
    modified_at: agora,
  })
  if (error) console.warn(`prontuário: nota não gravada (${error.message})`)
  else invalidarCacheProntuarios()
}

/**
 * Uma nota em cada cadastro (não excluído) da pessoa, para operações que a
 * tela registra pelo CPF — suspensões de direitos, por exemplo.
 */
export async function anotarNoProntuarioDoCpf(p: {
  cpf: string
  tipo: string
  descricao: string
  usuarioId: string | null
}): Promise<void> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select("id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("cpf", grafiasDoCpf(p.cpf))
    .not("filiacao_excluida", "is", true)
  await anotarNoProntuarioEmLote(
    (data ?? []).map((f) => ({ filiacaoId: String(f.id), tipo: p.tipo, descricao: p.descricao })),
    p.usuarioId
  )
}

/** Várias notas automáticas de uma vez (ações em massa), em blocos de 500. */
export async function anotarNoProntuarioEmLote(
  notas: { filiacaoId: string; tipo: string; descricao: string }[],
  usuarioId: string | null
): Promise<void> {
  if (notas.length === 0) return
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  for (let de = 0; de < notas.length; de += 500) {
    const { error } = await admin.from("filiacao_prontuario").insert(
      notas.slice(de, de + 500).map((n) => ({
        filiacao_id: n.filiacaoId,
        data: agora,
        tipo: n.tipo,
        descricao: n.descricao,
        diretor_funcionario_id: usuarioId,
        emp_proprietaria_id: emp,
        origem: "sistema",
        created_at: agora,
        modified_at: agora,
      }))
    )
    if (error) console.warn(`prontuário: notas não gravadas (${error.message})`)
  }
  invalidarCacheProntuarios()
}
