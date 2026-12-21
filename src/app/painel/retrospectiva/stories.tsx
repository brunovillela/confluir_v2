"use client"

import Link from "next/link"
import { useCallback, useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react"
import { Puzzle, Share2, X, type LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import type { ResumoRetrospectiva } from "@/lib/retrospectiva/calculo"
import {
  CARDS,
  MESES,
  PERFIL_TEXTO,
  PRIMEIRA_ACAO,
  ROTULO_ENTIDADE,
  ROTULO_MODULO,
  contagem,
  diaPorExtenso,
} from "@/lib/retrospectiva/textos"
import { cn } from "@/lib/utils"

import { marcarRetrospectivaVistaAction } from "./actions"
import { ICONE_CASA, ICONE_CURIOSIDADE, ICONE_ENTIDADE, ICONE_MARCO, ICONE_METRICA, ICONE_MODULO, ICONE_PERFIL } from "./icones"

type CardId = "abertura" | "casa" | "entidade" | "traduzido" | "curiosidades" | "marco" | "perfil"

/** Tempo de cada card no avanço automático (desligado com movimento reduzido). */
const DURACAO_MS = 8000

/**
 * Os cards da pessoa: cada um só aparece se houver algo dela para mostrar
 * (abaixo do piso o cálculo já não traz curiosidades nem marco).
 */
export function cardsDoResumo(r: ResumoRetrospectiva): CardId[] {
  const lista: CardId[] = ["abertura"]
  if (r.casa) lista.push("casa")
  if (r.entidade.length) lista.push("entidade")
  if (r.metricas.length) lista.push("traduzido")
  if (r.curiosidades.mesMaisIntenso || r.curiosidades.primeiraAcao) lista.push("curiosidades")
  if (r.marco) lista.push("marco")
  lista.push("perfil")
  return lista
}

/** Onde fica o brilho laranja de cada card (o azul fica no canto oposto). */
const BRILHO: Record<CardId, { x: string; y: string }> = {
  abertura: { x: "15%", y: "8%" },
  casa: { x: "82%", y: "50%" },
  entidade: { x: "85%", y: "12%" },
  traduzido: { x: "12%", y: "88%" },
  curiosidades: { x: "88%", y: "85%" },
  marco: { x: "50%", y: "5%" },
  perfil: { x: "50%", y: "32%" },
}

const CONSULTA_MOVIMENTO = "(prefers-reduced-motion: reduce)"

function assinarMovimento(aviso: () => void): () => void {
  const mq = window.matchMedia(CONSULTA_MOVIMENTO)
  mq.addEventListener("change", aviso)
  return () => mq.removeEventListener("change", aviso)
}

/** prefers-reduced-motion, acompanhando a mudança sem setState em efeito. */
function useMovimentoReduzido(): boolean {
  return useSyncExternalStore(
    assinarMovimento,
    () => window.matchMedia(CONSULTA_MOVIMENTO).matches,
    () => true
  )
}

export function Stories({
  resumo,
  entidade,
  logoUrl,
}: {
  resumo: ResumoRetrospectiva
  entidade: string
  /** Logo da entidade (bucket público); sem logo, o nome aparece no lugar. */
  logoUrl: string | null
}) {
  const cards = cardsDoResumo(resumo)
  const [atual, setAtual] = useState(0)
  const [pausado, setPausado] = useState(false)
  const reduzido = useMovimentoReduzido()
  const automatico = !reduzido && !pausado && atual < cards.length - 1

  const avancar = useCallback(() => setAtual((i) => Math.min(i + 1, cards.length - 1)), [cards.length])
  const voltar = useCallback(() => setAtual((i) => Math.max(i - 1, 0)), [])

  // Abriu a sua: a faixa "Sua Retrospectiva chegou!" sai do painel (rever
  // fica no Meu perfil). Só no navegador, para um prefetch não contar.
  useEffect(() => {
    marcarRetrospectivaVistaAction().catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!automatico) return
    const t = window.setTimeout(avancar, DURACAO_MS)
    return () => window.clearTimeout(t)
  }, [atual, automatico, avancar])

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      // Espaço e setas nos controles (caixas e botão do perfil) são deles.
      if (e.target instanceof HTMLElement && e.target.closest("input, button, a, label")) return
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault()
        avancar()
      } else if (e.key === "ArrowLeft") voltar()
    }
    window.addEventListener("keydown", tecla)
    return () => window.removeEventListener("keydown", tecla)
  }, [avancar, voltar])

  const id = cards[atual]!
  return (
    <div
      data-theme="dark"
      className="retro-fundo fixed inset-0 z-50 flex flex-col overflow-hidden"
      style={{ "--retro-x": BRILHO[id].x, "--retro-y": BRILHO[id].y } as CSSProperties}
      role="region"
      aria-roledescription="stories"
      aria-label={`Retrospectiva ${resumo.ano}`}
    >
      {/* Marca d'água: a peça do Confluir ao fundo e o logo discreto no rodapé. */}
      <Puzzle
        aria-hidden
        strokeWidth={0.6}
        className="text-sidebar-foreground/5 pointer-events-none absolute -right-24 -bottom-24 size-[30rem] -rotate-12"
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-5 flex justify-center opacity-35">
        {/* eslint-disable-next-line @next/next/no-img-element -- marca d'água estática */}
        <img src="/logo-confluir-completa-dark.png" alt="" className="h-7 w-auto" />
      </div>
      {/* Barra de progresso */}
      <div className="relative flex gap-1 px-3 pt-3" aria-hidden>
        {cards.map((c, i) => (
          <div key={c} className="bg-sidebar-foreground/20 h-1 flex-1 overflow-hidden rounded-full">
            <div
              key={i === atual ? `ativo-${atual}-${automatico}` : c}
              className={cn("bg-primary h-full", i < atual && "w-full", i > atual && "w-0", i === atual && (automatico ? "retro-progresso" : "w-full"))}
              style={i === atual && automatico ? { animationDuration: `${DURACAO_MS}ms` } : undefined}
            />
          </div>
        ))}
      </div>
      <div className="text-sidebar-foreground/70 relative z-10 flex items-center justify-between px-3 pt-2 text-sm">
        <span>
          Retrospectiva {resumo.ano} · {atual + 1} de {cards.length}
        </span>
        <Button asChild variant="ghost" size="icon" className="text-sidebar-foreground hover:bg-sidebar-foreground/15 hover:text-sidebar-foreground">
          <Link href="/painel" aria-label="Fechar a retrospectiva">
            <X />
          </Link>
        </Button>
      </div>

      {/* Toque: terço esquerdo volta, o resto avança; segurar pausa. */}
      <div className="relative flex flex-1 items-center justify-center overflow-y-auto px-6 pb-16">
        {/* eslint-disable-next-line no-restricted-syntax -- zona de toque invisível dos stories, não parece botão */}
        <button
          type="button"
          aria-label="Card anterior"
          className="absolute inset-y-0 left-0 w-1/3 cursor-default"
          onClick={voltar}
          onPointerDown={() => setPausado(true)}
          onPointerUp={() => setPausado(false)}
          onPointerLeave={() => setPausado(false)}
        />
        {/* eslint-disable-next-line no-restricted-syntax -- zona de toque invisível dos stories, não parece botão */}
        <button
          type="button"
          aria-label="Próximo card"
          className="absolute inset-y-0 right-0 w-2/3 cursor-default"
          onClick={avancar}
          onPointerDown={() => setPausado(true)}
          onPointerUp={() => setPausado(false)}
          onPointerLeave={() => setPausado(false)}
        />
        <div
          key={id}
          aria-live="polite"
          className={cn("pointer-events-none relative w-full max-w-md", !reduzido && "retro-entrada")}
        >
          <Conteudo id={id} resumo={resumo} entidade={entidade} logoUrl={logoUrl} />
        </div>
      </div>
      <style>{`
        @keyframes retro-progresso { from { width: 0 } to { width: 100% } }
        .retro-progresso { animation-name: retro-progresso; animation-timing-function: linear; animation-fill-mode: forwards; }
        @keyframes retro-entrada { from { opacity: 0; transform: translateY(12px) } to { opacity: 1; transform: none } }
        .retro-entrada { animation: retro-entrada 450ms ease-out both; }
        @media (prefers-reduced-motion: reduce) { .retro-progresso, .retro-entrada { animation: none; } }
      `}</style>
    </div>
  )
}

function LogoEntidade({ logoUrl, entidade }: { logoUrl: string | null; entidade: string }) {
  if (!logoUrl) return <span className="retro-cartao inline-flex px-4 py-2 text-sm font-semibold">{entidade}</span>
  return (
    <span className="retro-logo inline-flex p-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element -- logo da entidade no bucket público, tamanho livre */}
      <img src={logoUrl} alt={entidade} className="h-12 w-auto max-w-48 object-contain" />
    </span>
  )
}

function Rotulo({ children }: { children: ReactNode }) {
  return <p className="text-primary text-xs font-semibold tracking-[0.25em] uppercase">{children}</p>
}

/** Uma linha de número: ícone do módulo, o número em destaque e o rótulo. */
function Numero({ icone: Icone, valor, rotulo }: { icone: LucideIcon; valor: string; rotulo: string }) {
  return (
    <li className="retro-cartao flex items-center gap-4 p-4">
      <span className="retro-icone size-12 shrink-0">
        <Icone className="size-6" />
      </span>
      <span className="min-w-0">
        <span className="retro-destaque block font-mono text-4xl leading-none font-bold tabular-nums">{valor}</span>
        <span className="text-sidebar-foreground/85 mt-1 block">{rotulo}</span>
      </span>
    </li>
  )
}

function Frase({ icone: Icone, children }: { icone: LucideIcon; children: ReactNode }) {
  return (
    <li className="retro-cartao flex items-center gap-4 p-4">
      <span className="retro-icone size-11 shrink-0">
        <Icone className="size-5" />
      </span>
      <span className="text-lg leading-snug">{children}</span>
    </li>
  )
}

function Conteudo({
  id,
  resumo,
  entidade,
  logoUrl,
}: {
  id: CardId
  resumo: ResumoRetrospectiva
  entidade: string
  logoUrl: string | null
}) {
  const ano = resumo.ano
  switch (id) {
    case "abertura":
      return (
        <div className="space-y-6 text-center">
          <LogoEntidade logoUrl={logoUrl} entidade={entidade} />
          <div>
            <Rotulo>Retrospectiva</Rotulo>
            <p className="retro-destaque font-mono text-8xl leading-none font-bold tracking-tight tabular-nums">{ano}</p>
          </div>
          <h1 className="text-4xl leading-tight font-bold">{CARDS.abertura.titulo(resumo.nome || "companheiro(a)")}</h1>
          <p className="text-sidebar-foreground/85 text-xl">{CARDS.abertura.texto(ano)}</p>
        </div>
      )
    case "casa": {
      const anos = resumo.casa?.anos ?? 0
      const Icone = anos === 0 ? ICONE_CASA.primeiro : ICONE_CASA.anos
      return (
        <div className="space-y-6 text-center">
          <span className="retro-icone mx-auto size-20">
            <Icone className="size-9" />
          </span>
          <Rotulo>{CARDS.casa.rotulo}</Rotulo>
          {anos === 0 ? (
            <>
              <h2 className="text-4xl leading-tight font-bold">{CARDS.casa.primeiroTitulo(ano)}</h2>
              <p className="text-sidebar-foreground/85 text-xl">{CARDS.casa.primeiroTexto}</p>
            </>
          ) : (
            <>
              <div>
                <p className="retro-destaque font-mono text-8xl leading-none font-bold tabular-nums">{anos}</p>
                <p className="mt-2 text-2xl font-semibold">{CARDS.casa.anos(anos)}</p>
              </div>
              <p className="text-sidebar-foreground/85 text-xl">{CARDS.casa.texto(ano)}</p>
            </>
          )}
        </div>
      )
    }
    case "entidade":
      return (
        <div className="space-y-6">
          <div className="space-y-4 text-center">
            <LogoEntidade logoUrl={logoUrl} entidade={entidade} />
            <h2 className="text-3xl leading-tight font-bold">{CARDS.entidade.titulo(ano)}</h2>
          </div>
          <ul className="space-y-3">
            {resumo.entidade.map((e) => (
              <Numero
                key={e.id}
                icone={ICONE_ENTIDADE[e.id]}
                valor={e.valor.toLocaleString("pt-BR")}
                rotulo={(e.valor === 1 ? ROTULO_ENTIDADE[e.id]?.um : ROTULO_ENTIDADE[e.id]?.varios) ?? e.id}
              />
            ))}
          </ul>
          <p className="text-sidebar-foreground/75 text-center">{CARDS.entidade.rodape}</p>
        </div>
      )
    case "traduzido":
      return (
        <div className="space-y-6">
          <div className="space-y-2 text-center">
            <Rotulo>Você em números</Rotulo>
            <h2 className="text-3xl font-bold">{CARDS.traduzido.titulo}</h2>
          </div>
          <ul className="space-y-3">
            {resumo.metricas.map((m) => {
              const [valor = "", ...resto] = contagem(m.id, m.valor).split(" ")
              return <Numero key={m.id} icone={ICONE_METRICA[m.id]} valor={valor} rotulo={resto.join(" ")} />
            })}
          </ul>
          <p className="text-sidebar-foreground/75 text-center">{CARDS.traduzido.rodape}</p>
        </div>
      )
    case "curiosidades": {
      const c = resumo.curiosidades
      return (
        <div className="space-y-6">
          <div className="space-y-2 text-center">
            <Rotulo>Do seu jeito</Rotulo>
            <h2 className="text-3xl font-bold">{CARDS.curiosidades.titulo}</h2>
          </div>
          <ul className="space-y-3">
            {c.mesMaisIntenso && (
              <Frase icone={ICONE_CURIOSIDADE.mes}>{CARDS.curiosidades.mes(MESES[c.mesMaisIntenso.mes - 1] ?? "")}</Frase>
            )}
            {c.primeiraAcao && (
              <Frase icone={ICONE_CURIOSIDADE.primeira}>
                {CARDS.curiosidades.primeira(diaPorExtenso(c.primeiraAcao.dia), PRIMEIRA_ACAO[c.primeiraAcao.fonte])}
              </Frase>
            )}
            {c.moduloMaisUsado && (
              <Frase icone={ICONE_MODULO[c.moduloMaisUsado.modulo]}>
                {CARDS.curiosidades.modulo(ROTULO_MODULO[c.moduloMaisUsado.modulo])}
              </Frase>
            )}
          </ul>
        </div>
      )
    }
    case "marco":
      return (
        <div className="space-y-6 text-center">
          <span className="retro-icone mx-auto size-20">
            <ICONE_MARCO className="size-9" />
          </span>
          <Rotulo>{CARDS.marco.titulo}</Rotulo>
          <div className="retro-cartao space-y-2 p-6">
            <p className="text-4xl leading-tight font-bold">{resumo.marco?.titulo}</p>
            {resumo.marco && (
              <p className="text-sidebar-foreground/70 text-sm">{CARDS.marco.semana(diaPorExtenso(resumo.marco.semana))}</p>
            )}
          </div>
          <p className="text-sidebar-foreground/85 text-xl">{CARDS.marco.texto}</p>
        </div>
      )
    case "perfil":
      return <CardPerfil resumo={resumo} entidade={entidade} />
  }
}

function CardPerfil({ resumo, entidade }: { resumo: ResumoRetrospectiva; entidade: string }) {
  const perfil = PERFIL_TEXTO[resumo.perfil]
  const Icone = ICONE_PERFIL[resumo.perfil]
  const [comNome, setComNome] = useState(false)
  const [comEntidade, setComEntidade] = useState(false)
  const [situacao, setSituacao] = useState<string | null>(null)

  async function compartilhar() {
    setSituacao(null)
    const url = `/painel/retrospectiva/perfil-imagem?nome=${comNome ? 1 : 0}&entidade=${comEntidade ? 1 : 0}`
    try {
      const resp = await fetch(url, { cache: "no-store" })
      if (!resp.ok) throw new Error(String(resp.status))
      const arquivo = new File([await resp.blob()], `retrospectiva-${resumo.ano}.png`, { type: "image/png" })
      if (navigator.canShare?.({ files: [arquivo] })) {
        try {
          await navigator.share({ files: [arquivo], title: `Meu perfil de ${resumo.ano}: ${perfil.nome}` })
          return
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return
          // NotAllowedError (o celular perdeu o gesto durante o download): baixa a imagem.
        }
      }
      const link = document.createElement("a")
      link.href = URL.createObjectURL(arquivo)
      link.download = arquivo.name
      link.click()
      URL.revokeObjectURL(link.href)
      setSituacao("Imagem baixada. É só postar!")
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return
      setSituacao("Não deu para gerar a imagem agora. Tente de novo em instantes.")
    }
  }

  return (
    <div className="space-y-5 text-center">
      <span className="retro-icone mx-auto size-24">
        <Icone className="size-11" />
      </span>
      <Rotulo>{CARDS.perfil.titulo(resumo.ano)}</Rotulo>
      <h2 className="retro-destaque text-5xl leading-tight font-bold">{perfil.nome}</h2>
      <p className="text-xl">{perfil.frase}</p>
      <p className="text-sidebar-foreground/75">{CARDS.perfil.rodape}</p>
      {/* A área do card não captura toques; os controles voltam a capturar. */}
      <div className="retro-cartao pointer-events-auto space-y-3 p-4 text-left text-sm">
        <p className="font-medium">Na imagem para compartilhar (sem números):</p>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={comNome} onChange={(e) => setComNome(e.target.checked)} />
          Mostrar o meu nome
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={comEntidade} onChange={(e) => setComEntidade(e.target.checked)} />
          Mostrar o nome da entidade ({entidade})
        </label>
        <Button onClick={compartilhar} className="w-full">
          <Share2 />
          {CARDS.perfil.compartilhar}
        </Button>
        {situacao && <p className="text-sidebar-foreground/90">{situacao}</p>}
      </div>
    </div>
  )
}
