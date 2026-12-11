"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Search } from "lucide-react"

import { Input } from "@/components/ui/input"
import { Badge } from "@/components/ui/badge"

type Sugestao = {
  id: string
  nome: string
  razao: string | null
  documento: string | null
  inativa: boolean
  bloqueado: boolean
  apoiada: boolean
}

/**
 * Busca rápida de fornecedores (11/12/2026), como a de filiados: com 3+
 * caracteres consulta /painel/compras/fornecedores/busca (nome fantasia,
 * razão social ou CPF/CNPJ) e lista sugestões; Enter abre a lista completa
 * com o termo aplicado.
 */
export function BuscaFornecedores() {
  const router = useRouter()
  const [termo, setTermo] = useState("")
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([])
  const [aberto, setAberto] = useState(false)
  const [carregando, setCarregando] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const requisicao = useRef<AbortController | null>(null)

  function aoDigitar(valor: string) {
    setTermo(valor)
    if (timer.current) clearTimeout(timer.current)
    requisicao.current?.abort()

    const q = valor.trim()
    if (q.length < 3) {
      setSugestoes([])
      setAberto(false)
      setCarregando(false)
      return
    }
    setCarregando(true)
    timer.current = setTimeout(async () => {
      const controlador = new AbortController()
      requisicao.current = controlador
      try {
        const r = await fetch(
          `/painel/compras/fornecedores/busca?q=${encodeURIComponent(q)}`,
          { signal: controlador.signal }
        )
        const { sugestoes: s } = (await r.json()) as { sugestoes: Sugestao[] }
        setSugestoes(s)
        setAberto(true)
        setCarregando(false)
      } catch {
        // requisição substituída por outra digitação
      }
    }, 300)
  }

  // Cancela debounce/fetch pendentes ao desmontar
  useEffect(() => {
    const req = requisicao
    const t = timer
    return () => {
      if (t.current) clearTimeout(t.current)
      req.current?.abort()
    }
  }, [])

  // Fecha ao clicar fora
  useEffect(() => {
    function aoClicar(e: MouseEvent) {
      if (!caixa.current?.contains(e.target as Node)) setAberto(false)
    }
    document.addEventListener("mousedown", aoClicar)
    return () => document.removeEventListener("mousedown", aoClicar)
  }, [])

  const urlListaCompleta = `/painel/compras/fornecedores/lista?busca=${encodeURIComponent(termo.trim())}&situacao=todos`

  return (
    <div ref={caixa} className="relative w-full sm:max-w-2xl">
      <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2" />
      {carregando && (
        <Loader2 className="text-muted-foreground absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin" />
      )}
      <Input
        value={termo}
        onChange={(e) => aoDigitar(e.target.value)}
        onFocus={() => sugestoes.length > 0 && setAberto(true)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && termo.trim()) router.push(urlListaCompleta)
          if (e.key === "Escape") setAberto(false)
        }}
        placeholder="Busca rápida: nome fantasia, razão social ou CPF/CNPJ"
        className="pl-8"
        aria-label="Busca rápida de fornecedores"
        role="combobox"
        aria-expanded={aberto}
      />
      {aberto && (
        <div className="bg-popover text-popover-foreground absolute z-50 mt-1 w-full overflow-hidden rounded-md border shadow-md">
          {sugestoes.length === 0 ? (
            <p className="text-muted-foreground px-3 py-2.5 text-sm">
              Nenhum fornecedor encontrado para “{termo.trim()}”.
            </p>
          ) : (
            <ul>
              {sugestoes.map((s) => (
                <li key={s.id}>
                  {/* eslint-disable-next-line no-restricted-syntax -- opção da lista de sugestões (linha inteira clicável): não parece botão */}
                  <button
                    type="button"
                    onClick={() => router.push(`/painel/compras/fornecedores/${s.id}`)}
                    className="hover:bg-muted/60 flex w-full items-center gap-3 px-3 py-2 text-left text-sm transition-colors"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{s.nome}</span>
                      {s.razao && <span className="text-muted-foreground block truncate text-xs">{s.razao}</span>}
                    </span>
                    <span className="text-muted-foreground hidden font-mono text-xs sm:inline">{s.documento ?? ""}</span>
                    {s.inativa ? (
                      <Badge variant="outline" className="text-muted-foreground">Inativo</Badge>
                    ) : s.bloqueado ? (
                      <Badge variant="destructive">Bloqueado</Badge>
                    ) : s.apoiada ? (
                      <Badge variant="secondary">Entidade apoiada</Badge>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {termo.trim() && (
            // eslint-disable-next-line no-restricted-syntax -- última linha da lista de sugestões ("ver todos"), mesma aparência das opções: não parece botão
            <button
              type="button"
              onClick={() => router.push(urlListaCompleta)}
              className="text-muted-foreground hover:bg-muted/60 block w-full border-t px-3 py-2 text-left text-xs transition-colors"
            >
              Ver todos os resultados para “{termo.trim()}” →
            </button>
          )}
        </div>
      )}
    </div>
  )
}
