import { expect, test, type Page } from "playwright/test"

import { DEMO, entrarPorLink } from "./_helpers"

/**
 * Celular (onda 5 de design, 10/12/2026): as telas principais a 375 px não
 * podem passar da borda. Mede a página (rolagem lateral do documento) e cada
 * elemento visível cuja borda direita passa da tela, ignorando o que está
 * dentro de um contêiner que rola de lado de propósito (tabelas, carrosséis,
 * abas) ou que está escondido.
 *
 *   npm run test:e2e -- celular
 */
const TELAS = [
  "/painel",
  "/painel/perfil",
  "/painel/filiados",
  "/painel/filiados/lista",
  "/painel/financeiro",
  "/painel/financeiro/ordens",
  "/painel/financeiro/ordens?visao=lista",
  "/painel/pessoal/funcionarios",
  "/painel/institucional/viagens/solicitacoes",
  "/painel/compras",
  "/painel/compras/contratos",
  "/painel/compras/avaliacoes",
  "/painel/pessoal",
  "/painel/pessoal/ferias",
  "/painel/veiculos",
  "/painel/veiculos/agendamentos",
  "/painel/institucional",
  "/painel/institucional/viagens",
  "/painel/representacao",
  "/painel/ferramentas/tarefas",
  "/painel/ferramentas/agenda",
  "/painel/gestao/auditoria",
  "/painel/saude",
]

type Estouro = { onde: string; direita: number }

async function estouros(page: Page): Promise<{ documento: number; elementos: Estouro[] }> {
  return page.evaluate(() => {
    const largura = document.documentElement.clientWidth
    // Um ancestral que rola ou corta de lado só "desculpa" o estouro se ele
    // mesmo couber na tela (tabela que rola, carrossel, texto truncado). O
    // corte da página inteira (o layout tem overflow-x no html/body/main)
    // esconde o estouro em vez de resolvê-lo: o conteúdo some da tela.
    const rolaDeLado = (el: Element) => {
      if (el === document.documentElement || el === document.body) return false
      const s = getComputedStyle(el)
      const corta = s.overflowX === "auto" || s.overflowX === "scroll" || s.overflowX === "hidden" || s.overflowX === "clip"
      return corta && el.getBoundingClientRect().right <= largura + 1
    }
    const achados: Element[] = []
    const elementos: { onde: string; direita: number }[] = []
    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      const r = el.getBoundingClientRect()
      if (r.width === 0 || r.height === 0 || r.right <= largura + 1) continue
      const s = getComputedStyle(el)
      if (s.visibility === "hidden" || s.position === "fixed") continue
      // Dentro de algo que rola de lado ou corta: é de propósito.
      let pai = el.parentElement
      let contido = false
      while (pai && pai !== document.body) {
        if (rolaDeLado(pai)) {
          contido = true
          break
        }
        pai = pai.parentElement
      }
      if (contido) continue
      // Só o mais externo de cada estouro (os filhos dele estouram junto).
      if (achados.some((a) => a.contains(el))) continue
      achados.push(el)
      const nome = el.tagName.toLowerCase() + (typeof el.className === "string" && el.className ? "." + el.className.split(/\s+/).slice(0, 3).join(".") : "")
      const texto = (el.textContent ?? "").trim().slice(0, 40)
      elementos.push({ onde: `${nome} "${texto}"`, direita: Math.round(r.right) })
    }
    return { documento: document.documentElement.scrollWidth - largura, elementos: elementos.slice(0, 5) }
  })
}

test.describe.serial("celular (375 px)", () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: "pt-BR" })
    page = await ctx.newPage()
    await entrarPorLink(page, DEMO.operador.email, "/painel")
    // O dev server pode estar compilando o /auth/confirm na primeira entrada.
    await page.waitForURL(/\/painel$/, { timeout: 90_000 })
  })

  test.afterAll(async () => {
    await page.context().close()
  })

  for (const tela of TELAS) {
    test(`${tela} não passa da borda`, async () => {
      await page.goto(tela)
      await page.waitForLoadState("networkidle")
      const r = await estouros(page)
      expect(r.documento, `a página rola de lado ${r.documento} px; elementos: ${JSON.stringify(r.elementos)}`).toBeLessThanOrEqual(1)
      expect(r.elementos, "elementos passando da borda direita").toEqual([])
      // Lista em cartões (<Table cartoesNoCelular>): nada rola de lado dentro dela.
      const cartoes = await page.$$eval("table[data-cartoes]", (ts) =>
        (ts as HTMLTableElement[]).map((t) => ({ sobra: t.parentElement!.scrollWidth - t.parentElement!.clientWidth, cabecalhoVisivel: t.tHead ? t.tHead.getBoundingClientRect().height > 1 : false }))
      )
      for (const c of cartoes) {
        expect(c.sobra, "lista em cartões rolando de lado").toBeLessThanOrEqual(1)
        expect(c.cabecalhoVisivel, "cabeçalho da tabela à mostra no modo cartões").toBe(false)
      }
    })
  }
})
