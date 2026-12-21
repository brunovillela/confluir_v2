"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { BookOpen, BotMessageSquare, Loader2, SendHorizontal, X } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import type { FonteAjuda } from "@/lib/ajuda/fontes"
import { Textarea } from "@/components/ui/textarea"

/** Evento do menu "?" que abre o painel, mesmo com o ícone oculto. */
export const EVENTO_ABRIR_PERGUNTA = "confluir:perguntar-ia"

/**
 * Ocultar o ícone vale por 7 dias naquele navegador; depois ele volta sozinho,
 * para um clique sem querer no x não sumir com a ajuda de vez (21/12/2026).
 * Guarda o instante em que foi oculto. O valor antigo "1" (oculto para sempre)
 * não é um instante válido e conta como vencido: o ícone volta.
 */
const CHAVE_OCULTO = "confluir:pergunta-ia-oculta"
const DIAS_OCULTO = 7
const PRAZO_OCULTO_MS = DIAS_OCULTO * 24 * 60 * 60 * 1000
const EVENTO_OCULTO = "confluir:pergunta-ia-oculta-mudou"
/** Telões de congresso: a tela é projetada, sem nada por cima. */
const TELAO = /^\/painel\/representacao\/congressos\/[^/]+\/(telao|sala)(\/|$)/

function lerOculto(): boolean {
  try {
    const desde = Number(window.localStorage.getItem(CHAVE_OCULTO))
    // Abaixo de 1e12 não é um instante em ms (ex.: o "1" antigo).
    return desde > 1e12 && Date.now() - desde < PRAZO_OCULTO_MS
  } catch {
    return false
  }
}

function gravarOculto(oculto: boolean) {
  try {
    if (oculto) window.localStorage.setItem(CHAVE_OCULTO, String(Date.now()))
    else window.localStorage.removeItem(CHAVE_OCULTO)
  } catch {
    // sem storage: o ícone não fica oculto
  }
  window.dispatchEvent(new Event(EVENTO_OCULTO))
}

/** Oculta pelo x ou pelo pé do painel, com aviso e Desfazer. */
function ocultarComAviso() {
  gravarOculto(true)
  toast(`Ícone do Pergunte à IA oculto por ${DIAS_OCULTO} dias`, {
    description: "Para trazê-lo antes, abra ? → Pergunte à IA → Mostrar ícone.",
    duration: 10_000,
    action: { label: "Desfazer", onClick: () => gravarOculto(false) },
  })
}

function assinarOculto(aoMudar: () => void) {
  window.addEventListener(EVENTO_OCULTO, aoMudar)
  window.addEventListener("storage", aoMudar)
  return () => {
    window.removeEventListener(EVENTO_OCULTO, aoMudar)
    window.removeEventListener("storage", aoMudar)
  }
}

type Troca = {
  id: number
  pergunta: string
  resposta?: string
  fontes?: FonteAjuda[]
  erro?: string
}

/**
 * PERGUNTE À IA FLUTUANTE: o mesmo motor do Manual (lib/db/ajuda-ia.ts), num
 * painel estreito que não bloqueia a página. Mora no layout do painel, então a
 * conversa atravessa a troca de tela; some ao recarregar e não é gravada.
 * A posição sobe nas telas com barra no rodapé (--recuo-flutuante, globals.css).
 */
export function PerguntaFlutuante() {
  const pathname = usePathname()
  const oculto = useSyncExternalStore(assinarOculto, lerOculto, () => true)
  const [aberto, setAberto] = useState(false)
  const [naoLida, setNaoLida] = useState(false)
  const [pergunta, setPergunta] = useState("")
  const [trocas, setTrocas] = useState<Troca[]>([])
  const [pendente, setPendente] = useState(false)
  const campo = useRef<HTMLTextAreaElement>(null)
  const icone = useRef<HTMLButtonElement>(null)
  const lista = useRef<HTMLDivElement>(null)
  const abertoAgora = useRef(false)
  const proximoId = useRef(1)

  function abrir() {
    setAberto(true)
    setNaoLida(false)
  }

  function fechar() {
    setAberto(false)
    // O ícone só existe depois de fechar.
    window.setTimeout(() => icone.current?.focus(), 0)
  }

  useEffect(() => {
    const aoPedir = () => {
      setAberto(true)
      setNaoLida(false)
      // Já aberto: o efeito de abertura não roda de novo.
      window.setTimeout(() => campo.current?.focus(), 0)
    }
    window.addEventListener(EVENTO_ABRIR_PERGUNTA, aoPedir)
    return () => window.removeEventListener(EVENTO_ABRIR_PERGUNTA, aoPedir)
  }, [])

  useEffect(() => {
    abertoAgora.current = aberto
    if (aberto) campo.current?.focus()
  }, [aberto])

  // A pergunta mais recente fica no topo da área visível.
  useEffect(() => {
    const ultima = lista.current?.lastElementChild as HTMLElement | null | undefined
    if (lista.current && ultima) lista.current.scrollTop = ultima.offsetTop - lista.current.offsetTop - 12
  }, [trocas, aberto])

  async function enviar() {
    const texto = pergunta.trim()
    if (!texto || pendente) return
    const id = proximoId.current++
    setTrocas((t) => [...t, { id, pergunta: texto }])
    setPergunta("")
    setPendente(true)
    let resultado: Partial<Troca>
    try {
      const r = await fetch("/painel/ajuda/perguntar", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pergunta: texto }),
      })
      const dados = (await r.json()) as { resposta?: string; fontes?: FonteAjuda[]; erro?: string }
      resultado = dados.resposta ? { resposta: dados.resposta, fontes: dados.fontes } : { erro: dados.erro ?? "A IA não respondeu. Tente de novo." }
    } catch {
      resultado = { erro: "Não deu para falar com a IA. Confira a conexão e tente de novo." }
    }
    setTrocas((t) => t.map((x) => (x.id === id ? { ...x, ...resultado } : x)))
    setPendente(false)
    if (!abertoAgora.current) setNaoLida(true)
    // Com erro, a pergunta volta ao campo (se a pessoa não começou outra).
    if (resultado.erro) setPergunta((atual) => atual || texto)
  }

  function aoTeclar(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    void enviar()
  }

  if (TELAO.test(pathname)) return null

  if (!aberto) {
    if (oculto) return null
    return (
      <div
        data-pergunta-icone
        className="group fixed right-4 bottom-[var(--recuo-flutuante,1rem)] z-(--z-dropdown) print:hidden"
      >
        <Button
          ref={icone}
          type="button"
          variant="outline"
          size="icon-lg"
          onClick={abrir}
          aria-label={naoLida ? "Pergunte à IA (há uma resposta nova)" : "Pergunte à IA"}
          dica="Pergunte à IA"
          className="text-muted-foreground hover:text-primary dark:bg-background size-10 rounded-full opacity-80 shadow-md group-hover:opacity-100 focus-visible:opacity-100"
        >
          {pendente ? <Loader2 className="size-5 animate-spin" /> : <BotMessageSquare className="size-5" />}
          {naoLida && <span className="bg-primary absolute top-0 left-0 size-2.5 rounded-full" aria-hidden />}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon-xs"
          onClick={ocultarComAviso}
          aria-label={`Ocultar o ícone do Pergunte à IA por ${DIAS_OCULTO} dias`}
          dica={`Ocultar por ${DIAS_OCULTO} dias`}
          className="text-muted-foreground dark:bg-background pointer-events-none absolute -top-1.5 -right-1.5 size-5 rounded-full opacity-0 shadow-sm group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:opacity-100"
        >
          <X className="size-3" />
        </Button>
      </div>
    )
  }

  return (
    <section
      role="dialog"
      aria-label="Pergunte à IA"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return
        e.stopPropagation()
        fechar()
      }}
      className="bg-popover text-popover-foreground fixed inset-x-3 bottom-4 z-(--z-dropdown) flex max-h-[70svh] flex-col rounded-xl border shadow-xl sm:right-4 sm:left-auto sm:w-[340px] print:hidden"
    >
      <header className="flex items-center gap-2 border-b py-1.5 pr-1.5 pl-3">
        <BotMessageSquare className="text-primary size-4 shrink-0" />
        <h2 className="flex-1 text-sm font-medium">Pergunte à IA</h2>
        <Button variant="ghost" size="icon" className="size-7" aria-label="Fechar" onClick={fechar}>
          <X />
        </Button>
      </header>

      <div ref={lista} aria-live="polite" className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-3 text-sm">
        {trocas.length === 0 && (
          <p className="text-muted-foreground text-xs">
            Tire uma dúvida sobre o sistema. A IA responde com base no manual e, quando a ação for de outra área, indica quem você pode procurar.
          </p>
        )}
        {trocas.map((t) => (
          <div key={t.id} className="grid gap-2">
            <p className="bg-muted rounded-lg px-3 py-2 wrap-anywhere whitespace-pre-wrap">{t.pergunta}</p>
            {t.erro && <p className="text-destructive">{t.erro}</p>}
            {!t.erro && !t.resposta && (
              <p className="text-muted-foreground flex items-center gap-2 text-xs">
                <Loader2 className="size-3.5 animate-spin" />
                Procurando no manual…
              </p>
            )}
            {t.resposta && (
              <>
                <p className="wrap-anywhere whitespace-pre-wrap">{t.resposta}</p>
                {!!t.fontes?.length && (
                  <ul className="grid gap-1" aria-label="Ler o artigo">
                    {t.fontes.map((f) => (
                      <li key={f.href}>
                        <Link href={f.href} className="text-primary inline-flex items-start gap-1.5 text-xs font-medium hover:underline">
                          <BookOpen className="mt-0.5 size-3.5 shrink-0" />
                          Ler o artigo: {f.titulo}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="text-muted-foreground text-2xs">Resposta gerada por IA a partir do manual — confira antes de agir.</p>
              </>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault()
          void enviar()
        }}
        className="grid gap-1.5 border-t p-2"
      >
        <div className="flex items-end gap-1.5">
          <Textarea
            ref={campo}
            value={pergunta}
            onChange={(e) => setPergunta(e.target.value)}
            onKeyDown={aoTeclar}
            rows={2}
            maxLength={1000}
            aria-label="Sua pergunta"
            placeholder="Escreva sua dúvida"
            className="min-w-0 flex-1 resize-none py-1.5 text-base sm:text-sm"
          />
          <Button type="submit" size="icon" aria-label="Perguntar" disabled={pendente || !pergunta.trim()}>
            <SendHorizontal />
          </Button>
        </div>
        <div className="text-muted-foreground flex items-center justify-between gap-2 px-1 text-2xs">
          <span>Cada pergunta é independente.</span>
          <Button type="button" variant="link" size="xs" className="text-muted-foreground hover:text-foreground h-auto px-0 text-2xs font-normal" onClick={() => (oculto ? gravarOculto(false) : ocultarComAviso())}>
            {oculto ? "Mostrar ícone" : "Ocultar ícone"}
          </Button>
        </div>
      </form>
    </section>
  )
}
