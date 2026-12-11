import Link from "next/link"

import { podeAcessar, type Permissoes } from "@/lib/permissoes"

/** Quem pode abrir o cadastro (/painel/filiados/<id>): a mesma régua da página. */
export function podeAbrirCadastro(permissoes: Permissoes | null): boolean {
  return podeAcessar(permissoes, "filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])
}

/**
 * Nome do filiado numa lista: com o cadastro conhecido, abre o cadastro
 * (/painel/filiados/<id>); sem ele, fica texto. Um clique em vez de copiar
 * o nome e procurar na busca.
 */
export function NomeFiliado({
  id,
  nome,
  vazio = "—",
  className,
  abre = true,
}: {
  id: string | null | undefined
  /** Falso para quem não pode abrir o cadastro (outros módulos): fica texto. */
  abre?: boolean
  nome: string | null | undefined
  vazio?: string
  className?: string
}) {
  const texto = nome?.trim() ? nome : vazio
  if (!id || !abre) return <span className={className}>{texto}</span>
  return (
    <Link
      href={`/painel/filiados/${id}`}
      className={["underline-offset-2 hover:underline", className].filter(Boolean).join(" ")}
      title="Abrir o cadastro"
    >
      {texto}
    </Link>
  )
}
