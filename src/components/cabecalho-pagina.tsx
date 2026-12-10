import { cn } from "@/lib/utils"

/**
 * Cabeçalho das páginas do painel (onda 3 de design, 10/12/2026): o h1 e,
 * logo abaixo, a descrição em text-xs (o padrão decidido em 28/07), com o
 * mesmo espaço em toda tela. As ações (botões, exportar) ficam à direita do
 * título e descem para baixo dele no celular estreito. O "voltar" continua
 * acima, fora do cabeçalho.
 *
 * A descrição vem como filho:
 *   <CabecalhoPagina titulo="Ordens de pagamento" acoes={<Button …/>}>
 *     Tudo o que sai do caixa, com a situação de cada pagamento.
 *   </CabecalhoPagina>
 *
 * O portal tem o seu (components/portal/cabecalho-pagina.tsx), com o ícone
 * da seção.
 */
export function CabecalhoPagina({
  titulo,
  children,
  acoes,
  selo,
  className,
}: {
  titulo: React.ReactNode
  /** A descrição, logo abaixo do título. */
  children?: React.ReactNode
  /** Botões e links da página, à direita do título. */
  acoes?: React.ReactNode
  /** Selo ao lado do título (situação do registro, "Demonstração"…). */
  selo?: React.ReactNode
  className?: string
}) {
  const bloco = (
    <div className={cn("min-w-0", !acoes && className)}>
      <h1 className="text-2xl font-semibold tracking-tight">
        {titulo}
        {selo && <span className="ml-2 inline-flex translate-y-[-3px] align-middle">{selo}</span>}
      </h1>
      {children && <p className="text-muted-foreground mt-1 text-xs">{children}</p>}
    </div>
  )
  if (!acoes) return bloco
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-3", className)}>
      {bloco}
      <div className="flex flex-wrap items-center gap-2 max-sm:w-full">{acoes}</div>
    </div>
  )
}
