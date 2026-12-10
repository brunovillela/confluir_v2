"use client"

import { useState } from "react"
import { Check, ChevronDown, Copy, Sparkles } from "lucide-react"
import { Textarea } from "@/components/ui/textarea"

/**
 * Texto para colar no WhatsApp: o título em negrito (*…*, a marcação do
 * WhatsApp), uma linha em branco e o resumo.
 */
export function textoParaWhatsApp(titulo: string, resumo: string): string {
  const t = titulo.trim().replace(/\*/g, "")
  return t ? `*${t}*\n\n${resumo.trim()}` : resumo.trim()
}

/**
 * Bloco do resumo de notícias por IA no dashboard. Nasce mostrando o título e
 * as primeiras linhas do resumo; "Ver mais" expande o texto completo. "Copiar"
 * leva título e texto para a área de transferência, prontos para o WhatsApp.
 */
export function ResumoIAPainel({
  titulo,
  resumo,
  atualizado,
}: {
  titulo: string
  resumo: string
  atualizado: string
}) {
  const [aberto, setAberto] = useState(false)
  const [copiado, setCopiado] = useState(false)
  // Navegador que bloqueia a área de transferência: o texto aparece selecionado para copiar à mão.
  const [manual, setManual] = useState(false)
  const longo = resumo.length > 240
  const textoCopia = textoParaWhatsApp(titulo, resumo)

  async function copiar() {
    try {
      await navigator.clipboard.writeText(textoCopia)
      setCopiado(true)
      setManual(false)
      setTimeout(() => setCopiado(false), 2500)
    } catch {
      setManual(true)
    }
  }

  return (
    <div className="border-primary/30 bg-primary/5 mb-4 rounded-lg border p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Sparkles className="text-primary size-3.5" />
          <span className="text-primary text-xs font-medium">Resumo por IA</span>
        </div>
        <button
          type="button"
          onClick={copiar}
          title="Copia o título e o texto para colar no WhatsApp"
          className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
        >
          {copiado ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copiado ? "Copiado" : "Copiar"}
        </button>
      </div>
      <p className="mt-1.5 font-semibold text-balance">{titulo}</p>
      <p
        className={`text-muted-foreground mt-1 text-sm whitespace-pre-wrap ${
          longo && !aberto ? "line-clamp-3" : ""
        }`}
      >
        {resumo}
      </p>
      {longo && (
        <button
          type="button"
          onClick={() => setAberto((v) => !v)}
          className="text-primary mt-1.5 inline-flex items-center gap-1 text-xs font-medium hover:underline"
        >
          {aberto ? "Ver menos" : "Ver mais"}
          <ChevronDown
            className={`size-3.5 transition-transform ${aberto ? "rotate-180" : ""}`}
          />
        </button>
      )}
      {manual && (
        <Textarea
          readOnly
          value={textoCopia}
          rows={6}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          aria-label="Texto do resumo para copiar"
          className="mt-2 p-2 text-xs md:text-xs"
        />
      )}
      <p className="text-muted-foreground mt-2 text-xs">
        Atualizado em {atualizado}
      </p>
    </div>
  )
}
