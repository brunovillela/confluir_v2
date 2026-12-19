"use client"

import Link from "next/link"
import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import { Share2, X } from "lucide-react"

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

type CardId = "abertura" | "entidade" | "traduzido" | "curiosidades" | "marco" | "perfil"

/** Tempo de cada card no avanço automático (desligado com movimento reduzido). */
const DURACAO_MS = 8000

/** Os cards da pessoa: abaixo do piso, só 1, 2 e 6; sem marco, sem o card 5. */
export function cardsDoResumo(r: ResumoRetrospectiva): CardId[] {
  if (r.abaixoDoPiso) return ["abertura", "entidade", "perfil"]
  const lista: CardId[] = ["abertura", "entidade"]
  if (r.metricas.length) lista.push("traduzido")
  if (r.curiosidades.mesMaisIntenso || r.curiosidades.primeiraAcao) lista.push("curiosidades")
  if (r.marco) lista.push("marco")
  lista.push("perfil")
  return lista
}

/** Uma cor do design system por card; o véu escuro garante o contraste do texto branco. */
const FUNDO: Record<CardId, string> = {
  abertura: "bg-chart-1",
  entidade: "bg-chart-5",
  traduzido: "bg-chart-3",
  curiosidades: "bg-chart-4",
  marco: "bg-error",
  perfil: "bg-chart-2",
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

export function Stories({ resumo, entidade }: { resumo: ResumoRetrospectiva; entidade: string }) {
  const cards = cardsDoResumo(resumo)
  const [atual, setAtual] = useState(0)
  const [pausado, setPausado] = useState(false)
  const reduzido = useMovimentoReduzido()
  const automatico = !reduzido && !pausado && atual < cards.length - 1

  const avancar = useCallback(() => setAtual((i) => Math.min(i + 1, cards.length - 1)), [cards.length])
  const voltar = useCallback(() => setAtual((i) => Math.max(i - 1, 0)), [])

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
      className={cn("fixed inset-0 z-50 flex flex-col text-white", FUNDO[id], !reduzido && "transition-colors duration-500")}
      role="region"
      aria-roledescription="stories"
      aria-label={`Retrospectiva ${resumo.ano}`}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/20 to-black/50" />
      {/* Barra de progresso */}
      <div className="relative flex gap-1 px-3 pt-3" aria-hidden>
        {cards.map((c, i) => (
          <div key={c} className="h-1 flex-1 overflow-hidden rounded-full bg-white/30">
            <div
              key={i === atual ? `ativo-${atual}-${automatico}` : c}
              className={cn("h-full bg-white", i < atual && "w-full", i > atual && "w-0", i === atual && (automatico ? "retro-progresso" : "w-full"))}
              style={i === atual && automatico ? { animationDuration: `${DURACAO_MS}ms` } : undefined}
            />
          </div>
        ))}
      </div>
      <div className="relative z-10 flex items-center justify-between px-3 pt-2 text-sm text-white/80">
        <span>
          Retrospectiva {resumo.ano} · {atual + 1} de {cards.length}
        </span>
        <Button asChild variant="ghost" size="icon" className="text-white hover:bg-white/20 hover:text-white">
          <Link href="/painel" aria-label="Fechar a retrospectiva">
            <X />
          </Link>
        </Button>
      </div>

      {/* Toque: terço esquerdo volta, o resto avança; segurar pausa. */}
      <div className="relative flex flex-1 items-center justify-center overflow-y-auto px-6 pb-10">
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
          className={cn("pointer-events-none relative w-full max-w-md text-center", !reduzido && "retro-entrada")}
        >
          <Conteudo id={id} resumo={resumo} entidade={entidade} />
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

function Numero({ valor, rotulo }: { valor: number; rotulo: string }) {
  return (
    <li className="space-y-1">
      <p className="text-5xl font-bold tabular-nums">{valor.toLocaleString("pt-BR")}</p>
      <p className="text-lg text-white/90">{rotulo}</p>
    </li>
  )
}

function Conteudo({ id, resumo, entidade }: { id: CardId; resumo: ResumoRetrospectiva; entidade: string }) {
  const ano = resumo.ano
  switch (id) {
    case "abertura":
      return (
        <div className="space-y-6">
          <p className="text-sm font-medium tracking-widest text-white/80 uppercase">Retrospectiva {ano}</p>
          <h1 className="text-4xl leading-tight font-bold">{CARDS.abertura.titulo(resumo.nome || "companheiro(a)")}</h1>
          <p className="text-xl text-white/90">{CARDS.abertura.texto(ano)}</p>
        </div>
      )
    case "entidade":
      return (
        <div className="space-y-8">
          <h2 className="text-3xl font-bold">{CARDS.entidade.titulo(ano)}</h2>
          <ul className="space-y-6">
            {resumo.entidade.map((e) => (
              <Numero key={e.id} valor={e.valor} rotulo={(e.valor === 1 ? ROTULO_ENTIDADE[e.id]?.um : ROTULO_ENTIDADE[e.id]?.varios) ?? e.id} />
            ))}
          </ul>
          <p className="text-white/80">{CARDS.entidade.rodape}</p>
        </div>
      )
    case "traduzido":
      return (
        <div className="space-y-8">
          <h2 className="text-3xl font-bold">{CARDS.traduzido.titulo}</h2>
          <ul className="space-y-6">
            {resumo.metricas.map((m) => {
              const [valor, ...resto] = contagem(m.id, m.valor).split(" ")
              return (
                <li key={m.id} className="space-y-1">
                  <p className="text-5xl font-bold tabular-nums">{valor}</p>
                  <p className="text-lg text-white/90">{resto.join(" ")}</p>
                </li>
              )
            })}
          </ul>
          <p className="text-white/80">{CARDS.traduzido.rodape}</p>
        </div>
      )
    case "curiosidades": {
      const c = resumo.curiosidades
      return (
        <div className="space-y-8">
          <h2 className="text-3xl font-bold">{CARDS.curiosidades.titulo}</h2>
          <ul className="space-y-5 text-xl">
            {c.mesMaisIntenso && <li>{CARDS.curiosidades.mes(MESES[c.mesMaisIntenso.mes - 1] ?? "")}</li>}
            {c.primeiraAcao && (
              <li>{CARDS.curiosidades.primeira(diaPorExtenso(c.primeiraAcao.dia), PRIMEIRA_ACAO[c.primeiraAcao.fonte])}</li>
            )}
            {c.moduloMaisUsado && <li>{CARDS.curiosidades.modulo(ROTULO_MODULO[c.moduloMaisUsado.modulo])}</li>}
          </ul>
        </div>
      )
    }
    case "marco":
      return (
        <div className="space-y-6">
          <h2 className="text-3xl font-bold">{CARDS.marco.titulo}</h2>
          <p className="text-4xl font-bold">{resumo.marco?.titulo}</p>
          <p className="text-xl text-white/90">{CARDS.marco.texto}</p>
        </div>
      )
    case "perfil":
      return <CardPerfil resumo={resumo} entidade={entidade} />
  }
}

function CardPerfil({ resumo, entidade }: { resumo: ResumoRetrospectiva; entidade: string }) {
  const perfil = PERFIL_TEXTO[resumo.perfil]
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
    <div className="space-y-6">
      <p className="text-sm font-medium tracking-widest text-white/80 uppercase">{CARDS.perfil.titulo(resumo.ano)}</p>
      <h2 className="text-5xl font-bold">{perfil.nome}</h2>
      <p className="text-xl text-white/90">{perfil.frase}</p>
      <p className="text-white/80">{CARDS.perfil.rodape}</p>
      {/* A área do card não captura toques; os controles voltam a capturar. */}
      <div className="pointer-events-auto space-y-3 rounded-lg bg-black/20 p-4 text-left text-sm">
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
        {situacao && <p className="text-white/90">{situacao}</p>}
      </div>
    </div>
  )
}
