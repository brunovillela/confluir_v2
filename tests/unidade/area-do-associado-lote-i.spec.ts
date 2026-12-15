import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { dirname, join, relative, sep } from "node:path"

import { expect, test } from "playwright/test"

// 15/12/2026 — lote I da análise da Área do associado: portal fora do ar
// (itens 40, 44 e 54). O layout, as guardas e a casca têm "server-only" ou
// importam lucide-react e next/navigation: as checagens são estáticas, lendo
// os arquivos.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")
/** Quantas vezes `parte` aparece em `codigo`. */
const vezes = (codigo: string, parte: string) => codigo.split(parte).length - 1

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

const LAYOUT = "src/app/portal/layout.tsx"
const FORA_DO_AR = "src/components/portal/portal-fora-do-ar.tsx"
const GUARDA = "src/components/portal/guarda-parte.tsx"
const CASCA = "src/components/portal/casca-do-portal.tsx"
const MANUTENCAO = "src/components/portal/manutencao-portal.tsx"

/** O ramo do portal fora do ar no layout (até a casca normal). */
const ramoForaDoAr = () => trecho(ler(LAYOUT), 'if (portal?.estado === "desabilitada") {', "const lateralAberta")

test.describe('item 40: "Continua disponível" mantém Hospedagem e Eventos (decisão de 15/12/2026)', () => {
  test("só a Oposição sai (para quem não tem a ver com ela); Hospedagem e Eventos ficam mesmo desabilitadas", () => {
    const ramo = plano(ramoForaDoAr())
    expect(ramo).toContain(
      'const abertosForaDoAr = ABERTOS_COM_PORTAL_FORA_DO_AR.filter( (a) => a.href !== "/portal/oposicao" || !ocultos.includes(a.href) )'
    )
    expect(ramo).not.toContain("rotasDesabilitadas.includes(a.href)")
  })

  test("o filtro geral por `ocultos` (que somava a ocultação automática) saiu", () => {
    expect(ler(LAYOUT)).not.toContain(".filter((a) => !ocultos.includes(a.href))")
  })

  test("a manutenção e as páginas abertas usam a mesma lista, calculada uma vez", () => {
    const ramo = ramoForaDoAr()
    expect(vezes(ramo, "abertos={abertosForaDoAr}")).toBe(2)
    expect(vezes(ramo, "ABERTOS_COM_PORTAL_FORA_DO_AR.filter(")).toBe(1)
  })

  test("o comentário do cartão diz o que sai e por quê", () => {
    const prop = plano(trecho(ler(MANUTENCAO), "O que continua abrindo", "abertos:"))
    expect(prop).toContain("A Oposição sai para quem não tem a ver com ela")
    expect(prop).toContain("Hospedagem e Eventos ficam sempre, mesmo sem hotel aceitando pedido ou")
    expect(prop).toContain("com a parte desabilitada (decisão de 15/12/2026)")
  })
})

test.describe("item 44: as páginas abertas com o portal fora do ar têm caminho para as outras", () => {
  test("PortalForaDoAr recebe a lista e mostra as OUTRAS rotas abertas abaixo do conteúdo", () => {
    const comp = plano(trecho(ler(FORA_DO_AR), "export function PortalForaDoAr", "export function CabecalhoForaDoAr"))
    expect(comp).toContain("abertos: readonly { href: string; titulo: string }[]")
    expect(comp).toContain("const outros = abertos.filter((a) => !ativo(pathname, a.href))")
    expect(comp).toContain('<nav aria-label="Continua disponível"')
    expect(comp).toContain("{outros.length > 0 && (")
    // Fora da impressão: o comprovante da oposição sai sem a lista.
    expect(comp).toMatch(/<nav aria-label="Continua disponível" className="[^"]*print:hidden/)
    // Área de toque de 44 px, como os links do cartão da manutenção.
    expect(comp).toContain("min-h-11")
  })

  test("abrir ou não a rota continua pela lista inteira (a filtrada só alimenta os links)", () => {
    const comp = plano(trecho(ler(FORA_DO_AR), "export function PortalForaDoAr", "export function CabecalhoForaDoAr"))
    expect(comp).toContain("const aberta = ABERTOS_COM_PORTAL_FORA_DO_AR.some((a) => ativo(pathname, a.href))")
    expect(comp).toContain("if (!aberta) return <>{manutencao}</>")
  })

  test('o cabeçalho leva de volta à manutenção só nas rotas abertas (decisão de 15/12/2026)', () => {
    const cab = plano(trecho(ler(FORA_DO_AR), "export function CabecalhoForaDoAr", "\n}\n"))
    expect(cab).toContain("const aberta = ABERTOS_COM_PORTAL_FORA_DO_AR.some((a) => ativo(pathname, a.href))")
    expect(cab).toContain(
      '{aberta && ( <Button asChild variant="ghost" className="h-11 px-3"> <Link href="/portal/inicio" aria-label="Ver o que continua disponível">'
    )
    // No celular, só o ícone (o cabeçalho já tem o tema e o Sair); o nome
    // acessível vem do aria-label, igual ao rótulo visível do computador.
    expect(cab).not.toContain('<span className="sm:hidden">')
    expect(cab).toContain('<span className="hidden sm:inline">Ver o que continua disponível</span>')
    // A lista no fim das páginas abertas continua indo direto às outras rotas.
    const comp = trecho(ler(FORA_DO_AR), "export function PortalForaDoAr", "export function CabecalhoForaDoAr")
    expect(comp).not.toContain('"/portal/inicio"')
  })

  test('Minha filiação troca o "Voltar ao início" por "Ver o que continua disponível" fora do ar', () => {
    const desfiliacao = plano(ler("src/app/portal/desfiliacao/page.tsx"))
    expect(desfiliacao).toContain(
      '<Link href="/portal/inicio">{foraDoAr ? "Ver o que continua disponível" : "Voltar ao início"}</Link>'
    )
    expect(desfiliacao).not.toContain('{!foraDoAr && ( <Button asChild variant="ghost"> <Link href="/portal/inicio">')
  })

  test('ParteIndisponivel: com o portal fora do ar, o botão diz "Ver o que continua disponível"', () => {
    const guarda = ler(GUARDA)
    const canal = plano(trecho(guarda, "async function canalComOSindicato", "\n}\n"))
    expect(canal).toContain('if (portal?.estado === "desabilitada") return { canal: null, portalForaDoAr: true }')
    const parte = plano(trecho(guarda, "export async function ParteIndisponivel", "\n}\n"))
    // Leitura que falha: como antes (sem canal, com o "Voltar ao Início").
    expect(parte).toContain(".catch(() => ({ canal: null, portalForaDoAr: false, }))")
    expect(parte).toContain('<Button asChild variant="outline"> <Link href="/portal/inicio">')
    expect(parte).toContain('{portalForaDoAr ? "Ver o que continua disponível" : "Voltar ao Início"}')
    // Sempre há um botão: nada de ação vazia.
    expect(parte).not.toContain(") : undefined")
    expect(parte).toContain("acao={acao}")
  })

  test("o manual do portal fala da lista no fim das páginas abertas e do caminho de volta no topo", () => {
    const manual = plano(ler("src/conteudo/portal/visao-geral/index.mdx"))
    expect(manual).toContain("No fim de cada uma dessas páginas, a lista **Continua disponível** leva às outras")
    expect(manual).toContain("**Ver o que continua disponível**, no topo, volta à página de manutenção")
  })
})

test.describe("item 54: o portal fora do ar chega a quem já está com ele aberto", () => {
  test("a casca publica o estado do portal nos dois ramos (o fora do ar e o normal)", () => {
    const layout = ler(LAYOUT)
    expect(layout).toContain('import { EstadoDoPortalNaCasca } from "@/components/portal/casca-do-portal"')
    expect(layout).toContain("const estadoNaCasca = portal?.estado ?? null")
    // Conta as aberturas: o fechamento dobraria uma contagem ingênua.
    expect(vezes(layout, "<EstadoDoPortalNaCasca ")).toBe(2)
    expect(vezes(ramoForaDoAr(), "<EstadoDoPortalNaCasca value={estadoNaCasca}>")).toBe(1)
    const normal = layout.slice(layout.indexOf("const lateralAberta"))
    expect(vezes(normal, "<EstadoDoPortalNaCasca value={estadoNaCasca}>")).toBe(1)
    // Os dois envolvem os filhos (onde moram as guardas).
    expect(plano(ramoForaDoAr())).toMatch(/<EstadoDoPortalNaCasca value=\{estadoNaCasca\}> <PortalForaDoAr/)
    expect(plano(normal)).toMatch(/<EstadoDoPortalNaCasca value=\{estadoNaCasca\}> <GuardaPrimeiroAcesso/)
  })

  test("a atualização da casca é de cliente, guarda o estado pedido e não age fora da casca", () => {
    const casca = ler(CASCA)
    expect(casca.startsWith('"use client"')).toBe(true)
    expect(casca).toContain("createContext<EstadoParte | null>(null)")
    // O layout é de servidor: o contexto vai num componente de cliente.
    expect(casca).toContain("export function EstadoDoPortalNaCasca(")
    expect(casca).toContain("<EstadoDaCasca.Provider value={value}>")
    const atualizar = plano(trecho(casca, "export function AtualizarCascaSePortalMudou", "\n}\n"))
    // O ref guarda o estado já pedido, não um booleano.
    expect(atualizar).toContain("const pedido = useRef<EstadoParte | null>(null)")
    expect(atualizar).toContain(
      "if (daCasca === null || daCasca === estado || pedido.current === estado) return"
    )
    expect(atualizar).toContain("pedido.current = estado")
    expect(atualizar).toContain("router.refresh()")
    expect(atualizar).toContain("[daCasca, estado, router]")
    expect(atualizar).not.toMatch(/useRef\((false|true)\)/)
  })

  test("CascaDoPortal confere se a configuração foi lida antes de comparar", () => {
    const comp = plano(trecho(ler(GUARDA), "export async function CascaDoPortal", "\n}\n"))
    expect(comp).toContain("const cfg = await configDoPortal().catch(() => null)")
    expect(comp).toContain("if (!cfg?.lida) return null")
    expect(comp).toContain("<AtualizarCascaSePortalMudou estado={cfg.partes.portal.estado} />")
  })

  test("o GuardaParte confere o portal em todos os ramos, até no da parte desabilitada", () => {
    const guarda = trecho(ler(GUARDA), "export async function GuardaParte", "\n}\n")
    expect(vezes(guarda, "<CascaDoPortal />")).toBe(4)
    const desabilitada = trecho(guarda, 'if (cfg.estado === "desabilitada") {', 'if (cfg.estado === "suspensa")')
    expect(vezes(desabilitada, "<CascaDoPortal />")).toBe(2)
    expect(desabilitada).not.toContain("return children")
  })

  test("Início, Avisos e Atendimento (CascaDoPrimeiroAcesso), a Ajuda e a Saúde desabilitada também conferem", () => {
    const primeiro = trecho(ler(GUARDA), "export async function CascaDoPrimeiroAcesso", "\n}\n")
    expect(primeiro).toContain("<CascaDoPortal />")
    expect(primeiro).toContain("{p.pendente && <AtualizarCascaSePendente />}")

    const ajuda = ler("src/app/portal/ajuda/layout.tsx")
    expect(ajuda).toContain('import { CascaDoPortal } from "@/components/portal/guarda-parte"')
    expect(ajuda).toContain("<CascaDoPortal />")

    // A Saúde desabilitada devolve o "indisponível" sem passar pelo GuardaParte.
    const saude = ler("src/app/portal/saude/layout.tsx")
    const ramo = trecho(saude, 'if (cfg?.estado === "desabilitada") {', "return <GuardaParte")
    expect(ramo).toContain("<CascaDoPortal />")

    for (const pagina of [
      "src/app/portal/inicio/page.tsx",
      "src/app/portal/avisos/page.tsx",
      "src/app/portal/atendimento/page.tsx",
      "src/app/portal/atendimento/[id]/page.tsx",
    ]) {
      expect(ler(pagina), pagina).toContain("<CascaDoPrimeiroAcesso />")
    }
  })

  test("as páginas abertas com o portal fora do ar (fora de seção) também conferem", () => {
    for (const pagina of [
      "src/app/portal/lgpd/page.tsx",
      "src/app/portal/desfiliacao/page.tsx",
      "src/app/portal/avisos/preferencias/page.tsx",
    ]) {
      const codigo = ler(pagina)
      expect(codigo, pagina).toContain('import { CascaDoPortal } from "@/components/portal/guarda-parte"')
      // No retorno da página, não num ramo: vale em qualquer estado.
      expect(plano(trecho(codigo, "\n  return (\n    <>", "\n  )\n}")), pagina).toContain("<CascaDoPortal />")
    }
  })

  test("a Oposição confere só na casca: o trabalhador não filiado não paga a leitura", () => {
    for (const pagina of [
      "src/app/portal/oposicao/page.tsx",
      "src/app/portal/oposicao/[id]/page.tsx",
      "src/app/portal/oposicao/comprovante/[id]/page.tsx",
    ]) {
      const codigo = ler(pagina)
      expect(codigo, pagina).toContain('import { CascaDoPortal } from "@/components/portal/guarda-parte"')
      expect(vezes(codigo, "<CascaDoPortal />"), pagina).toBe(1)
      expect(trecho(codigo, "if (vis) {", "\n  }\n"), pagina).toContain("<CascaDoPortal />")
    }
  })

  test("toda página dentro da casca confere o portal inteiro (a promessa do manual)", () => {
    const portal = join(raiz, "src", "app", "portal")
    // Fora da casca, ou sem página a mostrar quando o portal muda.
    const FORA = new Map<string, string>([
      ["", "a entrada: quem já está dentro vai ao Início"],
      ["como-entrar", "sem login; quem está dentro vai à Ajuda"],
      ["acompanhamento", "fora da casca: quem é ativo é levado ao Início"],
      ["primeiro-acesso", "suspenso ou fora do ar não pede nada: a página segue adiante"],
    ])
    const confere = (arquivo: string) => {
      const codigo = readFileSync(arquivo, "utf8")
      return codigo.includes("<CascaDoPortal />") || codigo.includes("<CascaDoPrimeiroAcesso />") || codigo.includes("<GuardaParte")
    }
    const paginas: string[] = []
    const andar = (dir: string) => {
      for (const nome of readdirSync(dir)) {
        const p = join(dir, nome)
        if (statSync(p).isDirectory()) andar(p)
        else if (nome === "page.tsx") paginas.push(p)
      }
    }
    andar(portal)
    const faltando: string[] = []
    for (const pagina of paginas) {
      const rota = relative(portal, dirname(pagina)).split(sep).join("/")
      if (FORA.has(rota)) continue
      // A própria página ou um layout de seção acima dela (o do portal não conta).
      let ok = confere(pagina)
      for (let d = dirname(pagina); !ok && d !== portal; d = dirname(d)) {
        const layout = join(d, "layout.tsx")
        ok = existsSync(layout) && confere(layout)
      }
      if (!ok) faltando.push(`/portal/${rota}`)
    }
    expect(faltando).toEqual([])
  })

  test("o manual da gestão diz que o portal inteiro chega sem recarregar", () => {
    const nota = plano(trecho(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"), 'titulo="Quem já está no portal"', "</Aviso>"))
    expect(nota).toContain("O **Portal inteiro** também chega sem recarregar")
    expect(nota).toContain("ao abrir outra seção do portal")
    // O que vale para cada parte continua como era.
    expect(nota).toContain("O menu lateral de quem já estava logado se atualiza ao recarregar a página.")
  })
})
