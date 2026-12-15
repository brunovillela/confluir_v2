import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  juntarTitulos,
  marcarParteAlterada,
  partesAlteradas,
  saiDaPagina,
} from "@/lib/area-do-associado-alteracoes"
import { avisoIndisponivel } from "@/lib/mensagens-sistema"
import { definicaoDaParte } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote F2 da análise da Área do associado: o painel do gestor
// (navegação, trava de versão, textos), itens 30, 31, 33, 34 e 35.

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos dos manuais viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")
/** O trecho entre duas marcas (a segunda é procurada depois da primeira). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

const PASTA = "src/app/painel/filiados/area-do-associado"
const PAGINA = `${PASTA}/page.tsx`
const FORMULARIO = `${PASTA}/formulario-parte.tsx`
const GUARDA = `${PASTA}/guarda-alteracoes.tsx`
const CONFERIR = `${PASTA}/conferir-como-associado.tsx`
const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"
const MANUAL_CADASTRO = "src/conteudo/portal/cadastro/index.mdx"
const GRAVACAO = "src/lib/db/portal-partes.ts"

test.describe("item 30: alterações não salvas protegem a navegação interna", () => {
  const aqui = "https://confluir.test/painel/filiados/area-do-associado"

  test("saiDaPagina: âncora, mailto, tel e outra origem não saem", () => {
    expect(saiDaPagina("#parte-hospedagem", aqui)).toBe(false)
    expect(saiDaPagina("/painel/filiados/area-do-associado#grupo-eu", aqui)).toBe(false)
    expect(saiDaPagina("mailto:secretaria@entidade.org.br", aqui)).toBe(false)
    expect(saiDaPagina("tel:+552299999999", aqui)).toBe(false)
    expect(saiDaPagina("https://outro.exemplo/painel", aqui)).toBe(false)
    expect(saiDaPagina("", aqui)).toBe(false)
  })

  test("saiDaPagina: outro caminho ou outra consulta saem", () => {
    expect(saiDaPagina("/painel/filiados", aqui)).toBe(true)
    expect(saiDaPagina("/painel/gestao/auditoria?tabela=portal_partes&registro=1", aqui)).toBe(true)
    expect(saiDaPagina("/painel/filiados/area-do-associado?x=1", aqui)).toBe(true)
    expect(saiDaPagina("https://confluir.test/painel", aqui)).toBe(true)
  })

  test("juntarTitulos junta com vírgula e “e”", () => {
    expect(juntarTitulos([])).toBe("")
    expect(juntarTitulos(["Hospedagem"])).toBe("Hospedagem")
    expect(juntarTitulos(["Hospedagem", "Convênios"])).toBe("Hospedagem e Convênios")
    expect(juntarTitulos(["Portal inteiro", "Hospedagem", "Convênios"])).toBe("Portal inteiro, Hospedagem e Convênios")
  })

  test("o registro devolve os títulos na ordem do catálogo, e desmarcar tira", () => {
    try {
      expect(partesAlteradas()).toEqual([])
      marcarParteAlterada("convenios", true)
      marcarParteAlterada("hospedagem", true)
      expect(partesAlteradas()).toEqual([definicaoDaParte("hospedagem").titulo, definicaoDaParte("convenios").titulo])
      marcarParteAlterada("hospedagem", false)
      expect(partesAlteradas()).toEqual(["Convênios"])
      marcarParteAlterada("atendimento", false)
      expect(partesAlteradas()).toEqual(["Convênios"])
    } finally {
      marcarParteAlterada("convenios", false)
      marcarParteAlterada("hospedagem", false)
    }
    expect(partesAlteradas()).toEqual([])
  })

  test("a guarda escuta no window, na captura, e segura antes de perguntar", () => {
    const guarda = ler(GUARDA)
    expect(guarda).toContain('window.addEventListener("click", aoClicar, { capture: true })')
    expect(guarda).not.toContain("document.addEventListener")
    const iPrevent = guarda.indexOf("evento.preventDefault()")
    const iStop = guarda.indexOf("evento.stopPropagation()")
    const iPergunta = guarda.indexOf("perguntarSaida(pendentes)")
    expect(guarda).toContain("return confirmar({")
    expect(iPrevent).toBeGreaterThan(0)
    expect(iStop).toBeGreaterThan(0)
    expect(iPrevent).toBeLessThan(iPergunta)
    expect(iStop).toBeLessThan(iPergunta)
    expect(guarda).toContain("saiDaPagina(href, window.location.href)")
    expect(guarda).toContain('confirmar: "Sair sem salvar"')
    expect(guarda).toContain('cancelar: "Ficar na página"')
    // Confirmado: o mesmo link de novo; se ele saiu da tela, navega direto.
    expect(guarda).toContain('alvo.dataset.saidaConfirmada = "1"')
    expect(guarda).toContain("alvo.isConnected")
    expect(guarda).toContain("router.push(")
  })

  test("o Sair da conta, no menu lateral, também pergunta", () => {
    const guarda = ler(GUARDA)
    expect(guarda).toContain('window.addEventListener("submit", aoEnviar, { capture: true })')
    const envio = trecho(guarda, "function aoEnviar(", "window.addEventListener(")
    expect(envio).toContain('hasAttribute("data-sair-da-conta")')
    const iPrevent = envio.indexOf("evento.preventDefault()")
    const iStop = envio.indexOf("evento.stopPropagation()")
    const iPergunta = envio.indexOf("perguntarSaida(pendentes)")
    expect(iPrevent).toBeGreaterThan(0)
    expect(iStop).toBeGreaterThan(0)
    expect(iPrevent).toBeLessThan(iPergunta)
    expect(iStop).toBeLessThan(iPergunta)
    // Confirmado, roda a ação direto: o formulário pode ter saído da tela com o menu da conta.
    expect(envio).toContain("await sairDoPainel()")
    expect(envio).not.toContain("requestSubmit")
    // Os dois formulários do Sair (celular e menu da conta) levam a marca.
    const menu = ler("src/components/layout/app-sidebar.tsx")
    expect(menu.match(/<form action=\{sairDoPainel\}/g)?.length).toBe(2)
    expect(menu.match(/<form action=\{sairDoPainel\} data-sair-da-conta>/g)?.length).toBe(2)
  })

  test("o cartão se registra com a mesma condição da marca, e a página monta a guarda", () => {
    const formulario = ler(FORMULARIO)
    expect(formulario).toContain("marcarParteAlterada(chave, alterado && disponivel && lida)")
    expect(formulario).toContain("return () => marcarParteAlterada(chave, false)")
    // O beforeunload continua para fechar ou recarregar.
    expect(formulario).toContain('window.addEventListener("beforeunload", aoSair)')
    expect(ler(PAGINA)).toContain("<GuardaDeSaida />")
  })

  test("o Ver como o associado não abre com cartão alterado", () => {
    const conferir = ler(CONFERIR)
    expect(conferir).toContain("const pendentes = partesAlteradas()")
    expect(conferir).toMatch(/pendentes\.length > 0\) \{\s*e\.preventDefault\(\)/)
    expect(conferir).toContain("A conferência mostra o que está salvo")
  })

  test("o manual diz o que pergunta e o que não pergunta", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain("sair da página por um link ou pelo menu lateral pede confirmação")
    expect(manual).toContain("**Sair sem salvar**")
    expect(manual).toContain("O Voltar do navegador não pergunta.")
    expect(manual).toContain("A conferência mostra o que está **salvo**.")
    expect(manual).toContain("o **Ver como o associado** não abre")
  })
})

test.describe("item 31: a gravação é condicionada à versão lida", () => {
  const codigo = ler(GRAVACAO)
  const salvar = trecho(codigo, "export async function salvarParte(", "\n}\n")

  test("sem upsert: insert para parte nunca gravada e update condicional para a gravada", () => {
    expect(codigo).not.toContain(".upsert(")
    expect(salvar).toContain(".insert({ emp_proprietaria_id: tenant, parte: p.parte, ...valores })")
    expect(salvar).toMatch(/\.update\(valores\)\s*\.eq\("emp_proprietaria_id", tenant\)\s*\.eq\("parte", p\.parte\)/)
    expect(salvar).toContain('.select("id")')
    expect(salvar).toContain('error?.code === "23505"')
  })

  test("linha sem updated_at confere pelo created_at, como a leitura", () => {
    expect(salvar).toContain('gravacao.is("updated_at", null).eq("created_at", gravada.atualizadaEm)')
    expect(salvar).toContain('gravacao.eq("updated_at", gravada.atualizadaEm)')
    expect(codigo).toContain("versaoPelaCriacao: linha.updated_at == null && linha.created_at != null")
  })

  test("a recusa sai de uma função só, na conferência e na corrida", () => {
    expect(codigo.match(/async function recusaPorVersao\(/g)?.length).toBe(1)
    expect(codigo.match(/recusaPorVersao\(def, /g)?.length).toBeGreaterThanOrEqual(2)
    expect(salvar.match(/recusaPelaCorrida\(def, p\.parte\)/g)?.length).toBe(2)
    expect(codigo).toContain("Outra pessoa salvou “${def.titulo}” agora há pouco.")
  })

  test("o comentário registra a janela aceita de Atendimento + O sindicato", () => {
    expect(codigo).toContain("Janela conhecida e aceita")
    expect(codigo).not.toContain("upsert por entidade + parte")
  })
})

test.describe("item 33: Meu cadastro cita a conta bancária e a mudança de emprego", () => {
  test("o cartão do painel cita os dois na descrição e na pausa", () => {
    const def = definicaoDaParte("cadastro")
    expect(def.descricao).toMatch(/contas? bancárias?/)
    expect(def.descricao).toContain("mudança de emprego")
    expect(def.efeitoSuspensa).toMatch(/contas? bancárias?/)
    expect(def.efeitoSuspensa).toContain("mudança de emprego")
  })

  test("a Ajuda do portal ganhou a seção Conta bancária, com os rótulos da tela", () => {
    const manual = ler(MANUAL_CADASTRO)
    expect(manual).toContain("## Conta bancária")
    const secao = plano(trecho(manual, "## Conta bancária", "\n## "))
    const tela = ler("src/app/painel/perfil/dados-bancarios/contas-form.tsx")
    for (const rotulo of ["Incluir conta", "Alterar", "Excluir", "Cancelar pedido"]) {
      expect(secao).toContain(`**${rotulo}**`)
      expect(tela).toContain(rotulo)
    }
    expect(secao).toContain("Financeiro")
  })

  test("a pausa da Ajuda do portal cita a conta e o cartão de mudança de emprego", () => {
    const pausa = plano(trecho(ler(MANUAL_CADASTRO), "## Se a página estiver em pausa", "\n## "))
    expect(pausa).toContain("conta bancária")
    expect(pausa).toContain("**Mudou de emprego ou de lotação?** sai da página")
  })

  test("o índice da Ajuda do portal cita a conta bancária em Meu cadastro", () => {
    const area = trecho(ler("src/lib/ajuda/manifesto-portal.ts"), 'slug: "cadastro"', "artigos:")
    expect(area).toContain("conta bancária")
  })
})

test.describe("item 34: a ajuda dos atalhos diz que a parte suspensa continua na barra", () => {
  test("no cartão do Portal inteiro", () => {
    const atalhos = definicaoDaParte("portal").opcoes.find((o) => o.chave === "atalhos")
    expect(atalhos?.ajuda).toContain("suspensa continua na barra")
    expect(atalhos?.ajuda).toContain("o aviso aparece ao abrir a página")
    expect(atalhos?.ajuda).not.toContain("só os de partes habilitadas")
    // A Hospedagem sem hotel só sai com "Manter no menu" desligado (secoesSemOferta).
    expect(atalhos?.ajuda).toContain("a Hospedagem sem hotel que aceite pedido (com Manter no menu desligado)")
  })

  test("no manual", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).toContain("Atalho de parte suspensa continua na barra")
    expect(manual).not.toContain("só os de partes habilitadas")
    expect(manual).toContain("a Hospedagem sem hotel que aceite pedido (com **Manter no menu** desligado)")
  })
})

test.describe("item 35: sem texto técnico na tela e erro sem concordância errada", () => {
  test("a faixa e o rodapé não falam de banco nem de tabela", () => {
    const pagina = ler(PAGINA)
    const formulario = ler(FORMULARIO)
    for (const arquivo of [pagina, formulario]) {
      expect(arquivo).not.toContain("ainda não tem a tabela")
      expect(arquivo).not.toContain("receber a tabela")
    }
    expect(pagina).toContain('import { avisoIndisponivel } from "@/lib/mensagens-sistema"')
    expect(pagina).toContain('<AlertTitle>{avisoIndisponivel("A Área do associado")}</AlertTitle>')
    expect(formulario).toContain("Salvar fica disponível quando a Área do associado for ativada nesta instalação.")
  })

  test("a gravação usa a frase única e um erro de estado neutro", () => {
    const codigo = ler(GRAVACAO)
    expect(codigo).not.toContain("não pode ficar ${")
    // Lote LM (item 36): a conferência do estado foi para o catálogo puro (conferirPedidoDaParte).
    const catalogo = ler("src/lib/portal-partes-constantes.ts")
    expect(catalogo).not.toContain("não pode ficar ${")
    expect(catalogo).toContain("não admite esse estado. Recarregue a página.")
    expect(codigo).toContain("conferirPedidoDaParte(")
    expect(codigo).not.toContain('"A Área do associado ainda não está ativada')
    expect(codigo.match(/avisoIndisponivel\("A Área do associado"\)/g)?.length).toBe(2)
  })

  test("o manual cita as frases da tela", () => {
    const manual = plano(ler(MANUAL_AREA))
    expect(manual).not.toContain("O banco ainda não tem a tabela")
    expect(manual).toContain("A Área do associado ainda não está ativada nesta instalação")
    expect(manual).toContain("não admite esse estado")
    expect(manual).not.toContain("não pode ficar suspensa")
    expect(avisoIndisponivel("A Área do associado")).toMatch(
      /^A Área do associado ainda não está ativada nesta instalação\./
    )
  })
})
