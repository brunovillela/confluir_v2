import "server-only"

import { CONDICAO_ATIVO } from "@/lib/db/filiacao-ativos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * CPF → cadastro a abrir numa lista que só guarda o CPF (benefício,
 * suspensão, histórico das receitas). Entre vários cadastros do mesmo CPF,
 * o ativo; depois, o primeiro por id. Excluídos e anonimizados ficam de fora.
 * O CPF casa como está gravado (as listas guardam a grafia do cadastro).
 */
export async function cadastroDosCpfs(cpfs: Iterable<string | null | undefined>): Promise<Map<string, string>> {
  const lista = [...new Set([...cpfs].filter((c): c is string => Boolean(c)))]
  const melhor = new Map<string, { id: string; ativo: boolean }>()
  if (lista.length === 0) return new Map()
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  for (let de = 0; de < lista.length; de += 150) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, cpf, filiacao_condicao")
      .eq("emp_proprietaria_id", emp)
      .in("cpf", lista.slice(de, de + 150))
      .not("filiacao_excluida", "is", true)
      .is("anonimizada_em", null)
      .order("id", { ascending: true })
    if (error) {
      console.error("cadastroDosCpfs:", error.message)
      continue
    }
    for (const c of data ?? []) {
      const cpf = String(c.cpf)
      const ativo = c.filiacao_condicao === CONDICAO_ATIVO
      const atual = melhor.get(cpf)
      if (!atual || (ativo && !atual.ativo)) melhor.set(cpf, { id: String(c.id), ativo })
    }
  }
  return new Map([...melhor].map(([cpf, c]) => [cpf, c.id]))
}
