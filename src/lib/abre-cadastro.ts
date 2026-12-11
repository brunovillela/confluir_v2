import "server-only"

import { podeAbrirCadastro } from "@/components/nome-filiado"
import { getSessaoPainel } from "@/lib/auth"

/**
 * A pessoa logada pode abrir o cadastro do filiado? Para carregadores e
 * componentes que não recebem a sessão: sem permissão, não vale buscar o
 * cadastro pelo CPF nem mostrar o link. Sessão cacheada por requisição.
 */
export async function abreCadastroAgora(): Promise<boolean> {
  const sessao = await getSessaoPainel()
  return podeAbrirCadastro(sessao?.permissoes ?? null)
}
