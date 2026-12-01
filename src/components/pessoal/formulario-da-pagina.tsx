import Link from "next/link"
import { X } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"

/** A URL atual da página sem os parâmetros que abrem o formulário (o "Fechar"). */
export function urlSem(base: string, sp: Record<string, string | undefined>, ...chaves: string[]): string {
  const q = new URLSearchParams(Object.entries(sp).filter((e): e is [string, string] => Boolean(e[1]) && !chaves.includes(e[0])))
  for (const k of ["salvo", "excluido", "excluida"]) q.delete(k)
  const s = q.toString()
  return s ? `${base}?${s}` : base
}

/**
 * Formulário aberto pelo botão do cabeçalho (01/12/2026): nada de formulário
 * aberto ou recolhido solto no meio da página. O botão leva a `?algo=1`; a
 * página mostra este cartão logo abaixo do cabeçalho, com "Fechar" (o link
 * sem o parâmetro). Funciona sem JS e o recarregar mantém aberto.
 */
export function FormularioDaPagina({
  id,
  titulo,
  descricao,
  fecharHref,
  children,
}: {
  id?: string
  titulo: string
  descricao?: React.ReactNode
  fecharHref: string
  children: React.ReactNode
}) {
  return (
    <Card id={id} className="border-primary/40 scroll-mt-20">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div className="grid gap-1.5">
          <CardTitle className="text-base">{titulo}</CardTitle>
          {descricao && <CardDescription>{descricao}</CardDescription>}
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href={fecharHref} scroll={false}>
            <X />
            Fechar
          </Link>
        </Button>
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  )
}
