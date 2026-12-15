import { expect, test, type Page } from "playwright/test"

import { DEMO, entrarPorLink, limparContaDeTeste } from "./_helpers"

/**
 * Celular (onda 5 de design, 10/12/2026): as telas principais do painel e do
 * portal (TELAS_PORTAL, abaixo) a 375 px não podem passar da borda. Mede a página (rolagem lateral do documento) e cada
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
      await conferirBordas(page)
    })
  }
})

/** A tela aberta não passa da borda: a página, os elementos e as listas em cartões. */
async function conferirBordas(page: Page): Promise<void> {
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
}

/**
 * Portal do associado a 375 px (15/12/2026): o portal é usado sobretudo no
 * celular. Entra como a Camila do demo, do jeito de portal.spec.ts: pede o
 * código pelo CPF (o pedido grava o vínculo pendente entre o e-mail e o CPF)
 * e só então segue o link do e-mail. Os dois arquivos mexem na mesma conta:
 * limpa antes e depois (`workers: 1` evita a corrida).
 *
 * Cada tela confere a URL e o título (h1) antes de medir: com o primeiro
 * acesso pendente, as telas fechadas mostrariam o portão "Antes de começar",
 * e o teste mediria o portão várias vezes sem perceber. O primeiro acesso tem
 * teste próprio, que roda antes das telas fechadas (sem o banco não dá para
 * saber o estado do demo). Com pendência, só ele é medido, e as telas
 * fechadas falham dizendo que o primeiro acesso está pendente. Sem pendência,
 * a página leva adiante e só as telas fechadas são medidas.
 *
 * Fica de fora a página "indisponível": medi-la pediria desabilitar uma parte
 * no demo, que é compartilhado.
 */
const TELAS_PORTAL: { rota: string; h1: string | RegExp }[] = [
  { rota: "/portal/inicio", h1: "Olá, Camila" },
  { rota: "/portal/carteirinha", h1: "Carteirinha" },
  { rota: "/portal/contribuicao", h1: "Minha contribuição" },
  { rota: "/portal/cadastro", h1: "Meu cadastro" },
  { rota: "/portal/hospedagem", h1: "Hospedagem" },
  // "Eventos e agenda" com a Agenda habilitada.
  { rota: "/portal/eventos", h1: /^Eventos( e agenda)?$/ },
  { rota: "/portal/votacao", h1: "Votação" },
  { rota: "/portal/atendimento", h1: "Atendimento" },
]

test.describe.serial("portal a 375 px", () => {
  let page: Page

  test.beforeAll(async ({ browser }) => {
    await limparContaDeTeste(DEMO.camila.email)
    const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: "pt-BR" })
    page = await ctx.newPage()
    // As duas abas da entrada ficam montadas: o campo do código vai pelo id.
    await page.goto("/portal")
    await page.locator("#cpf-codigo").fill(DEMO.camila.cpf)
    await page.getByRole("button", { name: "Receber código por e-mail" }).click()
    await expect(page.getByText(/Se o CPF estiver no cadastro com e-mail/)).toBeVisible()
    await entrarPorLink(page, DEMO.camila.email, "/portal/inicio")
    // Com o primeiro acesso pendente, a entrada leva a ele: as telas fechadas dizem isso abaixo.
    await page.waitForURL(/\/portal\/(inicio|primeiro-acesso)/, { timeout: 90_000 })
  })

  test.afterAll(async () => {
    // A limpeza vale mesmo se a entrada falhou antes de abrir a página.
    await limparContaDeTeste(DEMO.camila.email)
    await page?.context().close()
  })

  // Antes das telas fechadas: no modo serial, a falha de uma pula as
  // seguintes, e com pendência o Início falha de propósito.
  test("/portal/primeiro-acesso não passa da borda (quando há pendência)", async () => {
    await page.goto("/portal/primeiro-acesso")
    await page.waitForLoadState("networkidle")
    // Sem pendência a página leva ao Início: não há o que medir.
    if (new URL(page.url()).pathname !== "/portal/primeiro-acesso") {
      test.info().annotations.push({
        type: "sem medida",
        description: "a Camila do demo não tem o primeiro acesso pendente; a página levou adiante",
      })
      return
    }
    await expect(page.getByRole("heading", { level: 1, name: "Antes de começar" })).toBeVisible()
    await conferirBordas(page)
  })

  for (const { rota, h1 } of TELAS_PORTAL) {
    test(`${rota} não passa da borda`, async () => {
      await page.goto(rota)
      await page.waitForLoadState("networkidle")
      expect(new URL(page.url()).pathname, "a tela levou a outro endereço").toBe(rota)
      const portao = await page.getByRole("heading", { level: 1, name: "Antes de começar" }).count()
      expect(portao, "a Camila do demo está com o primeiro acesso pendente; conclua-o no demo").toBe(0)
      await expect(page.getByRole("heading", { level: 1, name: h1 })).toBeVisible()
      await conferirBordas(page)
    })
  }
})
