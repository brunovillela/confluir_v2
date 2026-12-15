import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

// 15/12/2026 — lote B3 da análise da Área do associado: o menu lateral do
// portal passa a ser região de navegação para o leitor de tela (item 46).
// Os componentes dependem do React e do contexto da lateral, então a
// conferência é estática.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Componentes quebram linha no meio da tag: compara sem as quebras. */
const corrido = (arquivo: string) => ler(arquivo).replace(/\s+/g, " ")

const LATERAL = "src/components/portal/portal-sidebar.tsx"
const BARRA = "src/components/portal/barra-inferior-portal.tsx"
const SIDEBAR_UI = "src/components/ui/sidebar.tsx"
const LAYOUT = "src/app/portal/layout.tsx"

test.describe("Menu lateral do portal como região de navegação (item 46)", () => {
  test("a lista do menu lateral é marcada como navegação, sem elemento novo em volta", () => {
    const lateral = ler(LATERAL)
    expect(lateral).toContain('<SidebarContent role="navigation" aria-label="Navegação do portal">')
    // Só uma região: a marca do cabeçalho e o menu da conta ficam de fora.
    expect(lateral.match(/role="navigation"/g)?.length).toBe(1)
    expect(lateral).not.toContain("<nav")
  })

  test("a barra inferior usa o mesmo nome, para o leitor anunciar a mesma região em qualquer largura", () => {
    expect(corrido(BARRA)).toContain('<nav aria-label="Navegação do portal"')
  })

  test("o SidebarContent ainda repassa as props para a div (senão o papel se perde)", () => {
    const ui = ler(SIDEBAR_UI)
    const inicio = ui.indexOf("function SidebarContent(")
    expect(inicio).toBeGreaterThan(-1)
    const corpo = ui.slice(inicio, ui.indexOf("\n}\n", inicio))
    expect(corpo).toContain('React.ComponentProps<"div">')
    expect(corpo).toContain("{...props}")
  })

  test("as duas regiões nunca aparecem juntas: lateral só de lg em diante, barra só abaixo", () => {
    const layout = corrido(LAYOUT)
    expect(layout).toMatch(/<div className="hidden lg:contents[^"]*">\s*<PortalSidebar/)
    expect(layout).toMatch(/<BarraInferiorPortal[^>]*className="lg:hidden"/)
  })
})
