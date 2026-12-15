"use client"

import Image from "next/image"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowRight, ListChecks, LogOut } from "lucide-react"

import { ThemeToggle } from "@/components/theme-toggle"
import { Button } from "@/components/ui/button"
import { aoSairDoPortal } from "@/components/portal/sair-do-portal"
import { sairDoPortal } from "@/lib/actions/sessao"

import { ABERTOS_COM_PORTAL_FORA_DO_AR, ativo } from "./navegacao-portal"

/**
 * Portal inteiro fora do ar: a página de manutenção no lugar do conteúdo,
 * exceto nas rotas que continuam abertas (ABERTOS_COM_PORTAL_FORA_DO_AR —
 * a contribuição assistencial, sobretudo).
 *
 * A escolha é no cliente, pelo caminho atual, e não no layout: o layout não
 * re-renderiza ao navegar, então uma decisão tomada nele valeria para a
 * primeira página aberta e erraria nas seguintes (sair da Oposição para o
 * Início, ou o contrário). As páginas rodam no servidor de qualquer jeito
 * (um layout não impede o segmento de renderizar); as ações recusam pelo
 * bloqueioDaParte, então nada grava. Quem já estava com o portal aberto
 * quando ele saiu do ar chega aqui sem recarregar: ao abrir outra seção, o
 * CascaDoPortal vê o estado novo e atualiza a casca (casca-do-portal.tsx).
 *
 * Nas rotas abertas, abaixo do conteúdo, as OUTRAS rotas que continuam
 * disponíveis: sem menu nem barra, era o único caminho de uma para outra
 * (de Privacidade e dados para as reservas de hospedagem, por exemplo). Os
 * links vão direto a elas. O caminho de volta à manutenção (canais e a lista
 * inteira) fica no cabeçalho: "Ver o que continua disponível".
 * `abertos` é a mesma lista do cartão da manutenção: só a Oposição pode sair
 * (para quem não tem a ver com ela, ou com a parte desabilitada); Hospedagem e
 * Eventos ficam também desabilitadas (decisão de 15/12/2026). A escolha de
 * abrir ou não a rota continua pela lista inteira.
 */
export function PortalForaDoAr({
  manutencao,
  abertos,
  children,
}: {
  manutencao: React.ReactNode
  abertos: readonly { href: string; titulo: string }[]
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const aberta = ABERTOS_COM_PORTAL_FORA_DO_AR.some((a) => ativo(pathname, a.href))
  if (!aberta) return <>{manutencao}</>
  const outros = abertos.filter((a) => !ativo(pathname, a.href))
  return (
    <>
      {children}
      {outros.length > 0 && (
        // print:hidden: o comprovante da oposição sai impresso sem a lista.
        <nav aria-label="Continua disponível" className="grid gap-3 border-t pt-6 print:hidden">
          <p className="text-muted-foreground text-sm">Com o portal fora do ar, também continua disponível:</p>
          <ul className="flex flex-wrap gap-2">
            {outros.map((a) => (
              <li key={a.href}>
                <Link
                  href={a.href}
                  className="hover:bg-muted/60 focus-visible:ring-ring/50 inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm outline-none focus-visible:ring-3"
                >
                  {a.titulo}
                  <ArrowRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  )
}

/**
 * Cabeçalho mínimo com o portal fora do ar: a entidade, o tema e "Sair" em
 * toda largura (sem a lateral, onde ele mora de lg em diante). Sem menu, sino
 * nem ajuda — tudo isso levaria à mesma página de manutenção. No "Ver como
 * filiado" não há "Sair": a saída é a faixa acima.
 *
 * Nas rotas que continuam abertas, "Ver o que continua disponível" leva à
 * manutenção (o Início), que tem os canais da entidade e a lista do que
 * segue aberto (decisão de 15/12/2026: antes, nenhum link apontava para lá e
 * a pessoa ficava sem caminho de volta). Na própria manutenção, não aparece.
 * No celular, só o ícone; o nome acessível vem do aria-label.
 */
export function CabecalhoForaDoAr({ entidade, preview }: { entidade: string; preview: boolean }) {
  const pathname = usePathname()
  const aberta = ABERTOS_COM_PORTAL_FORA_DO_AR.some((a) => ativo(pathname, a.href))
  return (
    <header className="bg-background/95 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-(--z-sticky) flex h-14 shrink-0 items-center gap-2 border-b px-4 backdrop-blur md:px-6 lg:px-8 print:hidden">
      <div className="flex min-w-0 items-center gap-2.5">
        <Image src="/logo-confluir-reduzida.png" alt="" width={40} height={40} className="size-8 shrink-0" />
        <span className="grid min-w-0 leading-tight">
          <span className="truncate text-sm font-semibold">{entidade}</span>
          <span className="text-muted-foreground truncate text-xs">Portal do Associado</span>
        </span>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-1">
        {aberta && (
          <Button asChild variant="ghost" className="h-11 px-3">
            <Link href="/portal/inicio" aria-label="Ver o que continua disponível">
              <ListChecks />
              {/* No celular só o ícone (o cabeçalho já tem o tema e o Sair, e o
                  nome da entidade sumiria); o nome acessível fica no aria-label. */}
              <span className="hidden sm:inline">Ver o que continua disponível</span>
            </Link>
          </Button>
        )}
        {/* O ThemeToggle não recebe className: o botão dele é o filho direto. */}
        <span className="contents [&>button]:size-11">
          <ThemeToggle />
        </span>
        {!preview && (
          <form action={sairDoPortal} onSubmit={aoSairDoPortal}>
            <Button type="submit" variant="ghost" className="h-11 px-3">
              <LogOut />
              Sair
            </Button>
          </form>
        )}
      </div>
    </header>
  )
}
