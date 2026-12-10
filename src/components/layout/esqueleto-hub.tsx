import { Skeleton } from "@/components/ui/skeleton"

/**
 * Esqueleto padrão dos HUBS de módulo (título + grade de cartões de área).
 * Usado pelos `loading.tsx`: como as páginas do painel são dinâmicas (dependem
 * de sessão e permissão), sem um fallback o Next segura a tela antiga até o
 * servidor responder — e o clique parece não ter funcionado.
 */
export function EsqueletoHub({
  cartoes = 6,
  comIndicadores = false,
}: {
  cartoes?: number
  comIndicadores?: boolean
}) {
  return (
    <>
      <div className="space-y-2">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      {comIndicadores && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: cartoes }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full" />
        ))}
      </div>
    </>
  )
}

/** Esqueleto de páginas de LISTA (cabeçalho, filtros e tabela). */
export function EsqueletoLista({ linhas = 8 }: { linhas?: number }) {
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-3.5 w-64 max-w-full" />
        </div>
        <Skeleton className="h-9 w-36" />
      </div>
      <Skeleton className="h-9 w-full max-w-md" />
      <div className="space-y-px rounded-lg border p-3">
        {Array.from({ length: linhas }).map((_, i) => (
          <Skeleton key={i} className="h-9 w-full" />
        ))}
      </div>
    </>
  )
}

/**
 * Esqueleto de FICHA / detalhe (voltar, título com selo, indicadores e dois
 * blocos de conteúdo). Fica nas pastas `[id]` dos módulos grandes, para que
 * abrir um registro não mostre o desenho do hub (onda 4 de design, 10/12/2026).
 */
export function EsqueletoFicha() {
  return (
    <>
      <Skeleton className="h-7 w-24" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Skeleton className="h-7 w-56 max-w-full" />
            <Skeleton className="h-5 w-16 rounded-full" />
          </div>
          <Skeleton className="h-3.5 w-72 max-w-full" />
        </div>
        <Skeleton className="h-8 w-28" />
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-20 w-full" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-3 rounded-lg border p-4">
          <Skeleton className="h-5 w-40" />
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
        <div className="space-y-3 rounded-lg border p-4">
          <Skeleton className="h-5 w-32" />
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-4 w-full" />
          ))}
        </div>
      </div>
    </>
  )
}

/** Esqueleto de FORMULÁRIO (novo/editar): título e um cartão com campos. */
export function EsqueletoFormulario({ campos = 6 }: { campos?: number }) {
  return (
    <>
      <Skeleton className="h-7 w-24" />
      <div className="space-y-2">
        <Skeleton className="h-7 w-52" />
        <Skeleton className="h-3.5 w-80 max-w-full" />
      </div>
      <div className="grid max-w-3xl gap-4 rounded-lg border p-4 sm:grid-cols-2">
        {Array.from({ length: campos }).map((_, i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-8 w-full" />
          </div>
        ))}
        <Skeleton className="h-8 w-28 sm:col-span-2" />
      </div>
    </>
  )
}
