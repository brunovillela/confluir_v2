import "server-only"

import { filiadoDaCat, dia, type CandidatoCat, type DadosCat, type LigacaoCat } from "@/lib/cat-filiado"
import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { sincronizarCatsNoProntuario } from "@/lib/cat-prontuario"
import { invalidarCacheProntuarios } from "@/lib/db/prontuario"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

type Linha = {
  id: string
  cpf: string | null
  nome_completo: string | null
  nascimento_data: string | null
  mesclado_em: string | null
  filiacao_excluida: boolean | null
}

/**
 * O filiado de cada CAT pelo critério de `@/lib/cat-filiado` (CPF; senão nome
 * completo + nascimento, candidato único). Busca em lote só os cadastros com
 * o CPF ou o nascimento das CATs — nunca a base inteira.
 */
export async function filiadosDasCats(cats: DadosCat[]): Promise<(LigacaoCat | null)[]> {
  const cpfs = [...new Set(cats.map((c) => cpfConfiavel(c.cpf)).filter((c): c is string => Boolean(c)))]
  const datas = [...new Set(cats.map((c) => dia(c.nascimento)).filter((d): d is string => Boolean(d)))]
  if (cpfs.length === 0 && datas.length === 0) return cats.map(() => null)

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const porId = new Map<string, CandidatoCat>()
  const guardar = (linhas: Linha[] | null) => {
    for (const l of linhas ?? []) {
      // Cadastro mesclado ou excluído não recebe CAT: a pessoa está no principal.
      if (l.mesclado_em || l.filiacao_excluida === true) continue
      porId.set(l.id, { id: l.id, cpf: l.cpf, nome: l.nome_completo, nascimento: l.nascimento_data })
    }
  }
  const colunas = "id, cpf, nome_completo, nascimento_data, mesclado_em, filiacao_excluida"
  for (let de = 0; de < cpfs.length; de += 100) {
    const { data, error } = await admin
      .from("filiacoes")
      .select(colunas)
      .eq("emp_proprietaria_id", emp)
      .in("cpf", cpfs.slice(de, de + 100).flatMap(grafiasDoCpf))
    if (error) console.error("filiadosDasCats (cpf):", error.message)
    guardar(data as Linha[] | null)
  }
  // Blocos de 50 datas: ~1,3 cadastro por data, longe do teto de 1.000 linhas.
  for (let de = 0; de < datas.length; de += 50) {
    const { data, error } = await admin
      .from("filiacoes")
      .select(colunas)
      .eq("emp_proprietaria_id", emp)
      .in("nascimento_data", datas.slice(de, de + 50))
    if (error) console.error("filiadosDasCats (nascimento):", error.message)
    guardar(data as Linha[] | null)
  }

  const candidatos = [...porId.values()]
  return cats.map((c) => filiadoDaCat(c, candidatos))
}

/** Uma CAT só (cadastro manual, leitura de PDF). */
export async function filiadoDaCatNoBanco(cat: DadosCat): Promise<LigacaoCat | null> {
  return (await filiadosDasCats([cat]))[0]
}

/** Os campos da CAT gravada que o critério usa. */
export function dadosDaCat(r: Record<string, unknown>): DadosCat {
  const t = (v: unknown) => (typeof v === "string" && v.trim() ? v : null)
  return { cpf: t(r.trabalhador_cpf), nome: t(r.trabalhador_nome), nascimento: t(r.trabalhador_nascimento) }
}

/**
 * Deixa o prontuário igual ao estado das CATs (nota criada, movida ou
 * removida). Chamar depois de toda gravação que mexe em filiado_id ou no
 * descarte da CAT.
 */
export async function sincronizarCatsNoProntuarioDoTenant(catIds: string[], usuarioId: string | null = null): Promise<void> {
  if (catIds.length === 0) return
  const emp = await tenantAtual()
  const r = await sincronizarCatsNoProntuario(await createAdminClient(), emp, catIds, usuarioId)
  if (r.criadas || r.movidas || r.removidas) invalidarCacheProntuarios(emp)
}
