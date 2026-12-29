"use client"

import { useId, useState } from "react"
import { Check, Loader2, Sparkles } from "lucide-react"

import { OficioCorpo } from "@/components/oficio-corpo"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { SugestaoDaParte } from "@/lib/db/documentos-assistente"

import { sugerirParteAction } from "./actions"

/** Pede à IA um texto para a parte. Nada entra no documento sem a pessoa escolher e salvar. */
export function AssistenteParte({
  documentoId,
  versaoId,
  chave,
  texto,
  aoUsar,
}: {
  documentoId: string
  versaoId: string
  chave: string
  /** O que está no editor agora. */
  texto: () => string
  aoUsar: (s: SugestaoDaParte, modo: "trocar" | "acrescentar") => void
}) {
  const [aberto, setAberto] = useState(false)
  const [pedido, setPedido] = useState("")
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [s, setS] = useState<SugestaoDaParte | null>(null)
  const id = useId()

  async function gerar() {
    setGerando(true)
    setErro(null)
    try {
      const r = await sugerirParteAction({ documentoId, versaoId, chave, pedido, rascunho: texto() })
      if (r.sugestao) setS(r.sugestao)
      else setErro(r.erro ?? "Não foi possível gerar a sugestão. Tente de novo.")
    } catch {
      setErro("Não foi possível gerar a sugestão. Tente de novo.")
    }
    setGerando(false)
  }
  function usar(modo: "trocar" | "acrescentar") {
    if (!s) return
    aoUsar(s, modo)
    setS(null)
    setPedido("")
    setAberto(false)
  }

  if (!aberto)
    return (
      <Button type="button" size="sm" variant="ghost" className="-ml-2" onClick={() => setAberto(true)}>
        <Sparkles />
        Sugerir com IA
      </Button>
    )
  const temTexto = texto().trim() !== ""
  return (
    <div className="grid gap-3 rounded-md border p-3">
      <div className="grid gap-1.5">
        <Label htmlFor={id}>O que esta parte precisa dizer? (opcional)</Label>
        <Textarea id={id} rows={2} maxLength={2000} value={pedido} onChange={(e) => setPedido(e.target.value)} />
        <p className="text-muted-foreground text-xs">
          A IA consulta a Base de informações e os documentos em vigor. O título, as outras partes e o texto atual vão junto. Confira tudo antes de
          usar.
        </p>
      </div>
      {erro && (
        <Alert variant="destructive">
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" onClick={gerar} disabled={gerando}>
          {gerando ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {s ? "Gerar de novo" : "Gerar sugestão"}
        </Button>
        <Button type="button" size="sm" variant="ghost" disabled={gerando} onClick={() => (setAberto(false), setS(null), setErro(null))}>
          Fechar
        </Button>
        {gerando && (
          <span className="text-muted-foreground text-sm" role="status">
            Consultando as fontes. Pode levar um minuto.
          </span>
        )}
      </div>
      {s && !gerando && (
        <div className="grid gap-3 border-t pt-3">
          {s.conflitos.length > 0 && (
            <Alert variant="warning">
              <AlertDescription className="grid gap-1">
                <span className="font-medium">Conflitos para você decidir</span>
                <ul className="list-disc pl-5">
                  {s.conflitos.map((c, i) => (
                    <li key={i}>
                      {c.descricao}
                      {c.fontes.length > 0 && <span className="text-muted-foreground"> ({c.fontes.join("; ")})</span>}
                    </li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          )}
          {s.fontes.length === 0 && (
            <Alert variant="warning">
              <AlertDescription>
                {s.consultadas === 0 ? "Nenhuma fonte da Base trata deste assunto." : "A sugestão não se apoiou em nenhuma fonte."} Confira com mais
                cuidado.
              </AlertDescription>
            </Alert>
          )}
          <div className="grid gap-3">
            {s.paragrafos.map((p, i) => (
              <div key={i} className="grid gap-1">
                <OficioCorpo corpo={p.corpo} className="text-sm" />
                {p.fontes.length > 0 && <p className="text-muted-foreground text-xs">Fonte: {p.fontes.join("; ")}</p>}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => usar("trocar")}>
              <Check />
              {temTexto ? "Usar no lugar do texto atual" : "Usar este texto"}
            </Button>
            {temTexto && (
              <Button type="button" size="sm" variant="outline" onClick={() => usar("acrescentar")}>
                Acrescentar ao texto atual
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
