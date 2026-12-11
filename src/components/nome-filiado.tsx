import Link from "next/link"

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
}: {
  id: string | null | undefined
  nome: string | null | undefined
  vazio?: string
  className?: string
}) {
  const texto = nome?.trim() ? nome : vazio
  if (!id) return <span className={className}>{texto}</span>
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
