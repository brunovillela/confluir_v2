"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { BookOpen, BotMessageSquare, CircleHelp, LifeBuoy, MessageSquarePlus, Sparkles } from "lucide-react"
import { toast } from "sonner"

import { FeedbackDialog } from "@/components/layout/feedback-dialog"
import { EVENTO_ABRIR_PERGUNTA } from "@/components/layout/pergunta-flutuante"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { ajudaDaRota, type EntradaAjuda } from "@/lib/ajuda/rota"

/** Última entrega cujo aviso no canto já apareceu (uma vez só). */
const CHAVE_AVISADA = "confluir:novidades-vistas"
/** Última entrega lida: a página foi aberta. É o que apaga o ponto. */
const CHAVE_LIDA = "confluir:novidades-lida"
const EVENTO_LIDA = "confluir:novidades-lida-mudou"
const ROTA_NOVIDADES = "/painel/novidades"
const AVISO_NOVIDADE = "novidade-da-entrega"

function lerLida(): string | null {
  try {
    return window.localStorage.getItem(CHAVE_LIDA)
  } catch {
    return null
  }
}

function assinarLida(aoMudar: () => void) {
  window.addEventListener(EVENTO_LIDA, aoMudar)
  // Leu em outra aba: apaga nesta também.
  window.addEventListener("storage", aoMudar)
  return () => {
    window.removeEventListener(EVENTO_LIDA, aoMudar)
    window.removeEventListener("storage", aoMudar)
  }
}

/**
 * MENU DE AJUDA (onda 2, U11/U12), o "?" do cabeçalho: o artigo do manual
 * sobre a tela atual, o manual inteiro, "O que há de novo" (com ponto
 * enquanto a última entrega não foi vista, e um aviso discreto na primeira
 * abertura depois de um deploy) e o canal para relatar problema ou sugerir.
 * Abrir a página das novidades, por qualquer caminho (menu, aviso, busca,
 * endereço), apaga o ponto e o aviso; recarregar sem abrir não apaga o ponto.
 */
export function AjudaMenu({ mapa, novidadeId, novidadeTitulo, perguntaIA }: { mapa: EntradaAjuda[]; novidadeId: string; novidadeTitulo: string; perguntaIA: boolean }) {
  const pathname = usePathname()
  const router = useRouter()
  const [feedbackAberto, setFeedbackAberto] = useState(false)
  // Escolheu "Pergunte à IA": o foco vai para o painel, não volta ao botão do menu.
  const vaiPerguntar = useRef(false)
  const artigo = ajudaDaRota(mapa, pathname)
  const lendoNovidades = pathname === ROTA_NOVIDADES
  // No servidor conta como lida: o ponto só entra depois de ler o navegador.
  const lida = useSyncExternalStore(assinarLida, lerLida, () => novidadeId)
  const temNovidade = lida !== novidadeId && !lendoNovidades

  // Primeira abertura depois de uma entrega nova: um aviso, uma vez só.
  useEffect(() => {
    let avisada: string | null = null
    try {
      avisada = window.localStorage.getItem(CHAVE_AVISADA)
    } catch {
      // sem storage: não avisa
      return
    }
    if (lendoNovidades) {
      toast.dismiss(AVISO_NOVIDADE)
      try {
        window.localStorage.setItem(CHAVE_AVISADA, novidadeId)
        window.localStorage.setItem(CHAVE_LIDA, novidadeId)
        window.dispatchEvent(new Event(EVENTO_LIDA))
      } catch {
        // sem storage: avisa de novo na próxima
      }
      return
    }
    if (avisada === novidadeId) return
    const timer = window.setTimeout(() => {
      toast(`Novidades no Confluir: ${novidadeTitulo}`, {
        id: AVISO_NOVIDADE,
        description: "Veja o que mudou nesta entrega.",
        action: { label: "Ver", onClick: () => router.push(ROTA_NOVIDADES) },
        duration: 12_000,
      })
      try {
        window.localStorage.setItem(CHAVE_AVISADA, novidadeId)
      } catch {
        // sem storage: avisa de novo na próxima
      }
    }, 800)
    return () => window.clearTimeout(timer)
  }, [novidadeId, novidadeTitulo, router, lendoNovidades])

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" aria-label="Ajuda" className="relative">
            <CircleHelp />
            {temNovidade && <span className="bg-primary absolute top-1 right-1 size-2 rounded-full" aria-hidden />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-64"
          onCloseAutoFocus={(e) => {
            if (!vaiPerguntar.current) return
            vaiPerguntar.current = false
            e.preventDefault()
            window.dispatchEvent(new Event(EVENTO_ABRIR_PERGUNTA))
          }}
        >
          <DropdownMenuItem asChild>
            <Link href={artigo}>
              <LifeBuoy />
              Ajuda desta tela
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link href="/painel/ajuda">
              <BookOpen />
              Manual completo
            </Link>
          </DropdownMenuItem>
          {perguntaIA && (
            <DropdownMenuItem
              onSelect={() => {
                vaiPerguntar.current = true
              }}
            >
              <BotMessageSquare />
              Pergunte à IA
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={ROTA_NOVIDADES}>
              <Sparkles />
              O que há de novo
              {temNovidade && <span className="bg-primary ml-auto size-2 rounded-full" aria-hidden />}
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setFeedbackAberto(true)}>
            <MessageSquarePlus />
            Relatar problema ou sugerir
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <FeedbackDialog aberto={feedbackAberto} aoFechar={() => setFeedbackAberto(false)} />
    </>
  )
}
