"use client"

import { useMemo, useRef, useState } from "react"
import { Check, ChevronsUpDown, TriangleAlert, X } from "lucide-react"

import { casaBusca, semAcento } from "@/lib/texto"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export type EmpresaOpcao = {
  id: string
  nome: string
  cnpj_cpf: string | null
  bloqueado: boolean
  /** Razão social, quando difere do nome exibido (nome fantasia) — também buscável. */
  razao?: string | null
  /** Rótulo curto à direita da opção (ex.: "Fornecedor" na busca de entidade apoiada). */
  etiqueta?: string | null
  /** Plataforma de venda (compras): a nota vem depois, do vendedor. */
  marketplace?: boolean
}

/**
 * Busca-e-escolhe de empresa (linhas de `empresa`), client-side: recebe a
 * lista completa do servidor e filtra localmente. Grava o id no input hidden
 * `name`.
 *
 * `bloqueado` é um conceito de FORNECEDOR (compras). Em outros contextos —
 * a CIPA de uma empresa, por exemplo — passe false: uma empresa bloqueada
 * como fornecedora segue existindo como empresa.
 *
 * (doc antigo abaixo)
 * Busca-e-escolhe de empresa (linhas de `empresa`), client-side: recebe a
 * lista completa do servidor e filtra localmente. Grava o id no input hidden
 * `name`. Fornecedores bloqueados aparecem sinalizados e não são
 * selecionáveis.
 */
export function EmpresaCombobox({
  empresas,
  name,
  defaultId,
  onChange,
}: {
  empresas: EmpresaOpcao[]
  name: string
  defaultId?: string
  /** Avisa a escolha (id) ou a limpeza (null) a quem precisa reagir a ela. */
  onChange?: (id: string | null) => void
}) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState("")
  const [selecionado, setSelecionado] = useState<EmpresaOpcao | null>(
    () => empresas.find((f) => f.id === defaultId) ?? null
  )
  const areaRef = useRef<HTMLDivElement>(null)

  // Nome fantasia, razão social (sem acento) e CNPJ/CPF — este comparado só
  // pelos dígitos, com ou sem a máscara gravada no cadastro.
  const indice = useMemo(
    () =>
      empresas.map((f) => ({
        f,
        texto: semAcento(`${f.nome} ${f.razao ?? ""}`),
        digitos: (f.cnpj_cpf ?? "").replace(/\D/g, ""),
      })),
    [empresas]
  )
  const filtrados = useMemo(() => {
    const termo = semAcento(busca)
    const digitos = termo.replace(/\D/g, "")
    if (!termo) return empresas.slice(0, 50)
    return indice
      .filter(
        (i) =>
          casaBusca(i.texto, termo) ||
          (digitos.length >= 3 && i.digitos.includes(digitos))
      )
      .map((i) => i.f)
      .slice(0, 50)
  }, [busca, empresas, indice])

  return (
    <div
      ref={areaRef}
      className="relative"
      onBlur={(e) => {
        if (!areaRef.current?.contains(e.relatedTarget as Node)) {
          setAberto(false)
        }
      }}
    >
      <input type="hidden" name={name} value={selecionado?.id ?? ""} />
      {selecionado ? (
        <div className="border-input bg-background flex h-9 items-center justify-between gap-2 rounded-lg border px-3 text-sm shadow-xs">
          <span className="truncate">{selecionado.nome}</span>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Trocar empresa"
            dica="Trocar empresa"
            className="text-muted-foreground -mr-1.5"
            onClick={() => {
              setSelecionado(null)
              setBusca("")
              setAberto(true)
              onChange?.(null)
            }}
          >
            <X className="size-4" />
          </Button>
        </div>
      ) : (
        <div className="relative">
          <Input
            type="text"
            role="combobox"
            aria-expanded={aberto}
            aria-controls={`empresas-${name}`}
            value={busca}
            onChange={(e) => {
              setBusca(e.target.value)
              setAberto(true)
            }}
            onFocus={() => setAberto(true)}
            placeholder="Busque por nome fantasia, razão social ou CNPJ/CPF"
            className="pr-8"
          />
          <ChevronsUpDown className="text-muted-foreground pointer-events-none absolute top-2.5 right-2.5 size-4" />
        </div>
      )}

      {aberto && !selecionado && (
        <div
          id={`empresas-${name}`}
          className="border-border bg-popover absolute z-(--z-dropdown) mt-1 max-h-64 w-full overflow-y-auto rounded-md border shadow-md"
        >
          {filtrados.length === 0 ? (
            <p className="text-muted-foreground px-3 py-2 text-sm">
              Nenhuma empresa encontrada.
            </p>
          ) : (
            filtrados.map((f) => (
              // eslint-disable-next-line no-restricted-syntax -- opção da lista do combobox: não parece botão
              <button
                key={f.id}
                type="button"
                disabled={f.bloqueado}
                onClick={() => {
                  setSelecionado(f)
                  setAberto(false)
                  onChange?.(f.id)
                }}
                className={cn(
                  "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm",
                  f.bloqueado
                    ? "text-muted-foreground cursor-not-allowed opacity-60"
                    : "hover:bg-muted"
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate">{f.nome}</span>
                  {(f.cnpj_cpf || (f.razao && f.razao !== f.nome)) && (
                    <span className="text-muted-foreground block truncate text-xs">
                      {[f.razao && f.razao !== f.nome ? f.razao : null, f.cnpj_cpf]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
                {f.bloqueado ? (
                  <span className="text-warning-fg flex shrink-0 items-center gap-1 text-xs">
                    <TriangleAlert className="size-3.5" />
                    Bloqueado
                  </span>
                ) : f.etiqueta ? (
                  <span className="text-muted-foreground border-border shrink-0 rounded border px-1.5 text-xs">
                    {f.etiqueta}
                  </span>
                ) : (
                  <Check className="text-muted-foreground/0 size-4 shrink-0" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
