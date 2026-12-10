"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

const useEfeitoAntesDaPintura = typeof window === "undefined" ? React.useEffect : React.useLayoutEffect

/**
 * Cartões no celular (opt-in, 10/12/2026): abaixo de 640 px cada linha vira
 * um bloco — a 1ª célula é o título e as demais vêm com o rótulo da coluna
 * ao lado (CSS em globals.css, `table[data-cartoes]`). Os rótulos saem do
 * cabeçalho e são copiados para `data-rotulo` de cada célula; linha com uma
 * célula só (vazio, título de grupo) ocupa o bloco inteiro.
 */
function rotularCelulas(tabela: HTMLTableElement) {
  const cabecalho = tabela.tHead?.rows[tabela.tHead.rows.length - 1]
  const rotulos: string[] = []
  if (cabecalho) {
    for (const th of Array.from(cabecalho.cells)) {
      const texto = (th.getAttribute("data-rotulo") ?? th.textContent ?? "").trim()
      for (let i = 0; i < Math.max(1, th.colSpan); i++) rotulos.push(texto)
    }
  }
  for (const corpo of [...Array.from(tabela.tBodies), ...(tabela.tFoot ? [tabela.tFoot] : [])]) {
    for (const linha of Array.from(corpo.rows)) {
      const celulas = Array.from(linha.cells)
      if (celulas.length === 1) {
        linha.setAttribute("data-linha-inteira", "")
        continue
      }
      linha.removeAttribute("data-linha-inteira")
      let coluna = 0
      for (const celula of celulas) {
        const rotulo = rotulos[coluna] ?? ""
        if (celula.getAttribute("data-rotulo") !== rotulo) celula.setAttribute("data-rotulo", rotulo)
        coluna += Math.max(1, celula.colSpan)
      }
    }
  }
}

function Table({
  className,
  cartoesNoCelular = false,
  ...props
}: React.ComponentProps<"table"> & {
  /** Abaixo de 640 px, cada linha vira um cartão com o rótulo das colunas. */
  cartoesNoCelular?: boolean
}) {
  const ref = React.useRef<HTMLTableElement>(null)
  useEfeitoAntesDaPintura(() => {
    const tabela = ref.current
    if (!cartoesNoCelular || !tabela) return
    // Só childList: as escritas de data-rotulo (atributos) não disparam de novo.
    // A própria tabela e cada thead/tbody/tfoot (que podem ser trocados).
    const observador = new MutationObserver(() => {
      observarPartes()
      rotularCelulas(tabela)
    })
    const observarPartes = () => {
      for (const parte of Array.from(tabela.children)) observador.observe(parte, { childList: true })
    }
    observador.observe(tabela, { childList: true })
    observarPartes()
    rotularCelulas(tabela)
    return () => observador.disconnect()
  }, [cartoesNoCelular])
  return (
    <div
      data-slot="table-container"
      className="relative w-full overflow-x-auto"
    >
      <table
        ref={ref}
        data-slot="table"
        data-cartoes={cartoesNoCelular ? "" : undefined}
        // 13px (um degrau abaixo de text-sm): tabelas densas ocupam menos tela.
        className={cn("w-full caption-bottom text-[0.8125rem]", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, ...props }: React.ComponentProps<"tr">) {
  return (
    <tr
      data-slot="table-row"
      className={cn(
        "border-b transition-colors hover:bg-muted/50 has-aria-expanded:bg-muted/50 data-[state=selected]:bg-muted",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle font-medium whitespace-nowrap text-foreground [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        // Célula com limite de largura (max-w-*) quebra linha: o navegador
        // ignora max-width em <td>, e com nowrap o texto longo invadia as
        // colunas seguintes (ex.: descrição nas ordens do fornecedor).
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0 [&[class*='max-w-']]:whitespace-normal [&[class*='max-w-']]:break-words",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
