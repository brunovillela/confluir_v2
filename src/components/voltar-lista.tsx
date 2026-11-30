"use client"

import { useEffect, useSyncExternalStore } from "react"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"

import { Button } from "@/components/ui/button"

/**
 * Lembra o último recorte de uma lista (filtros, busca, ordenação e página)
 * para o botão de voltar do registro abrir a lista como estava. Fica na aba
 * do navegador (sessionStorage): cada aba guarda o seu.
 */
const prefixo = (chave: string) => `confluir:lista:${chave}`

export function LembrarLista({ chave, url }: { chave: string; url: string }) {
  useEffect(() => {
    try {
      sessionStorage.setItem(prefixo(chave), url)
    } catch {
      // armazenamento bloqueado: o voltar cai no destino padrão
    }
  }, [chave, url])
  return null
}

const semAssinatura = () => () => {}

/**
 * Botão de voltar para a lista. Sem recorte guardado nesta aba, usa
 * `padrao` (destino e rótulo de sempre).
 */
export function VoltarLista({
  chave,
  base,
  rotulo,
  padrao = { href: base, rotulo },
  icone = <ArrowLeft />,
  // self-start: na coluna flex da página o botão não estica (nem centraliza o texto).
  className = "-ml-2 mb-3 self-start",
  ancora,
  alternativas = [],
}: {
  chave: string
  base: string
  rotulo: string
  padrao?: { href: string; rotulo: string }
  icone?: React.ReactNode
  className?: string
  /** Âncora da linha na lista (ex.: `registro-<id>`): volta nela, não no topo. */
  ancora?: string
  /**
   * Outras listas que gravam na mesma `chave` (o registro abre de mais de uma
   * lista): vale a última usada na aba, com o rótulo dela.
   */
  alternativas?: { base: string; rotulo: string }[]
}) {
  const listas = [{ base, rotulo }, ...alternativas]
  const salvo = useSyncExternalStore(
    semAssinatura,
    () => {
      try {
        const url = sessionStorage.getItem(prefixo(chave))
        if (url && listas.some((l) => url.startsWith(l.base))) return url
      } catch {
        // idem
      }
      return null
    },
    () => null
  )
  // Bases encaixadas (ordens e ordens/devolvidas): vale a mais específica.
  const daLista = salvo
    ? listas.filter((l) => salvo.startsWith(l.base)).sort((x, y) => y.base.length - x.base.length)[0]
    : undefined
  const escolhido = salvo && daLista ? { href: salvo, rotulo: daLista.rotulo } : padrao
  const destino = ancora ? { ...escolhido, href: `${escolhido.href.split("#")[0]}#${ancora}` } : escolhido
  return (
    <Button variant="ghost" size="sm" asChild className={className}>
      <Link href={destino.href}>
        {icone}
        {destino.rotulo}
      </Link>
    </Button>
  )
}
