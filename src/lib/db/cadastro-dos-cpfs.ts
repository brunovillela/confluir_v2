import "server-only"

import { grafiasDoCpf, limparCpf } from "@/lib/cpf"
import { CONDICAO_ATIVO } from "@/lib/db/filiacao-ativos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * CPF → cadastro a abrir numa lista que só guarda o CPF (benefício,
 * suspensão, histórico das receitas, votações, espaços). Entre vários
 * cadastros do mesmo CPF, o ativo; depois, o primeiro por id. Excluídos e
 * anonimizados ficam de fora. O CPF casa com ou sem máscara; a chave do
 * mapa devolvido é o CPF como foi pedido.
 */
export async function cadastroDosCpfs(cpfs: Iterable<string | null | undefined>): Promise<Map<string, string>> {
  const pedidos = [...new Set([...cpfs].filter((c): c is string => Boolean(c)))]
  if (pedidos.length === 0) return new Map()
  const digitos = (c: string) => limparCpf(c) || c
  const grafias = [...new Set(pedidos.flatMap((c) => (digitos(c).length === 11 ? grafiasDoCpf(digitos(c)) : [c])))]
  const melhor = new Map<string, { id: string; ativo: boolean }>()
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  for (let de = 0; de < grafias.length; de += 150) {
    const { data, error } = await admin
      .from("filiacoes")
      .select("id, cpf, filiacao_condicao")
      .eq("emp_proprietaria_id", emp)
      .in("cpf", grafias.slice(de, de + 150))
      .not("filiacao_excluida", "is", true)
      .is("anonimizada_em", null)
      .order("id", { ascending: true })
    if (error) {
      console.error("cadastroDosCpfs:", error.message)
      continue
    }
    for (const c of data ?? []) {
      const chave = digitos(String(c.cpf))
      const ativo = c.filiacao_condicao === CONDICAO_ATIVO
      const atual = melhor.get(chave)
      if (!atual || (ativo && !atual.ativo)) melhor.set(chave, { id: String(c.id), ativo })
    }
  }
  const r = new Map<string, string>()
  for (const c of pedidos) {
    const achado = melhor.get(digitos(c))
    if (achado) r.set(c, achado.id)
  }
  return r
}
