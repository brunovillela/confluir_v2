import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import { canalParaFalar, ehPedidoDeDesfiliacao, livreDoPrimeiroAcesso } from "@/app/portal/primeiro-acesso/regras"
import { assuntoOferecido } from "@/lib/atendimento-constantes"
import { definicaoDaParte, opcoesPadrao } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote C da análise da Área do associado: o Atendimento fica
// fechado durante o primeiro acesso (itens 70, 50, 41, 60, 14 e 71).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

test.describe("canalParaFalar: por onde falar com o sindicato antes do primeiro acesso (itens 70 e 41)", () => {
  test("Atendimento no ar e sem pendência: o Atendimento", () => {
    expect(canalParaFalar({ atendimento: "habilitada", sindicato: "habilitada", primeiroAcessoPendente: false })).toBe(
      "atendimento"
    )
  })

  test("Atendimento só suspenso continua valendo (a página dele mostra a pausa), como em Eventos", () => {
    expect(canalParaFalar({ atendimento: "suspensa", sindicato: "habilitada", primeiroAcessoPendente: false })).toBe(
      "atendimento"
    )
  })

  test("primeiro acesso pendente: O sindicato, que abre antes dele", () => {
    expect(canalParaFalar({ atendimento: "habilitada", sindicato: "habilitada", primeiroAcessoPendente: true })).toBe(
      "sindicato"
    )
    expect(canalParaFalar({ atendimento: "habilitada", sindicato: "suspensa", primeiroAcessoPendente: true })).toBe(
      "sindicato"
    )
  })

  test("primeiro acesso pendente e O sindicato desabilitado: nenhum (nunca o Atendimento fechado)", () => {
    expect(
      canalParaFalar({ atendimento: "habilitada", sindicato: "desabilitada", primeiroAcessoPendente: true })
    ).toBeNull()
  })

  test("Atendimento desabilitado: O sindicato", () => {
    expect(canalParaFalar({ atendimento: "desabilitada", sindicato: "habilitada", primeiroAcessoPendente: false })).toBe(
      "sindicato"
    )
  })

  test("portal fora do ar: nenhum (os dois levariam à manutenção)", () => {
    expect(
      canalParaFalar({ atendimento: "habilitada", sindicato: "habilitada", primeiroAcessoPendente: false, foraDoAr: true })
    ).toBeNull()
  })
})

test.describe("Votação, Privacidade e dados, comprovante da oposição e Eventos (item 70)", () => {
  test("Votação: com a pendência, o link vai a O sindicato", () => {
    const pagina = ler("src/app/portal/votacao/page.tsx")
    expect(pagina).toContain("canalParaFalar(")
    expect(pagina).toContain("primeiroAcessoDaSessao()")
    expect(pagina).toContain('href="/portal/sindicato"')
    expect(pagina).not.toContain("comAtendimento")
  })

  test("Privacidade e dados: o botão do Atendimento espera o primeiro acesso", () => {
    const pagina = ler("src/app/portal/lgpd/page.tsx")
    const regra = trecho(pagina, "const comAtendimento =", "const cadastroSalva")
    expect(regra).toContain("!primeiroAcesso.pendente")
    expect(pagina).toContain("primeiroAcessoDaSessao()")
    expect(pagina).toContain("Para conferir ou registrar a autorização, fale com a secretaria.")
  })

  test("comprovante da oposição: a mesma régua, e O sindicato desabilitado nunca vira link", () => {
    const pagina = ler("src/app/portal/oposicao/comprovante/[id]/page.tsx")
    expect(pagina).toContain("canalParaFalar(")
    expect(pagina).toContain("partes.sindicato.estado")
    expect(pagina).toContain("vis ? primeiroAcessoDaSessao() : null")
    // Sem canal e sem e-mail, nada de caixa vazia.
    expect(pagina).toMatch(/noPortal \|\| org\?\.emailContato \?/)
    expect(pagina).not.toContain("atendimentoNoPortal")
  })

  test("Eventos usa a regra comum (sem cópia local)", () => {
    const pagina = ler("src/app/portal/eventos/page.tsx")
    expect(pagina).not.toContain("function canalParaCancelar")
    expect(pagina).toContain("canalParaFalar(")
  })

  test("manual de Privacidade e dados fala da secretaria antes do primeiro acesso", () => {
    const manual = ler("src/conteudo/portal/lgpd/index.mdx").replace(/\s+/g, " ")
    expect(manual).toContain("Antes de concluir o primeiro acesso, a página indica falar com a secretaria.")
  })
})

test.describe("Ajuda aberta no primeiro acesso (item 50)", () => {
  test("o artigo de boas-vindas oferece O sindicato junto do Atendimento", () => {
    const manual = ler("src/conteudo/portal/visao-geral/index.mdx")
    const aviso = trecho(manual, 'titulo="Não achou a resposta aqui?"', "</Aviso>").replace(/\s+/g, " ")
    expect(aviso).toContain("(/portal/sindicato)")
    expect(aviso).toContain("primeiro acesso")
    expect(aviso).toContain("(/portal/atendimento?nova=1)")
  })

  test("nenhum bloco do artigo manda só ao Atendimento", () => {
    const manual = ler("src/conteudo/portal/visao-geral/index.mdx")
    for (const bloco of manual.split(/<Aviso\b/)) {
      if (bloco.includes("](/portal/atendimento")) expect(bloco).toContain("/portal/sindicato")
    }
  })
})

test.describe("tela de erro do portal (item 41)", () => {
  test("a casca expõe a pendência do primeiro acesso", () => {
    expect(ler("src/components/portal/guarda-primeiro-acesso.tsx")).toContain(
      "export function useCascaConhecePendencia"
    )
  })

  test("o botão segue canalParaFalar e some sem canal", () => {
    const erro = ler("src/app/portal/error.tsx")
    expect(erro).toContain("useCascaConhecePendencia()")
    expect(erro).toContain("canalParaFalar(")
    expect(erro).toContain("/portal/atendimento?nova=1")
    expect(erro).toContain('useRotaDesabilitada("/portal/sindicato")')
    expect(erro).toMatch(/\{canal && \(/)
    expect(erro).not.toContain('semAtendimento ? "/portal/sindicato" : "/portal/atendimento"')
  })
})

test.describe("desistência pública fora do prazo com o Atendimento pausado (item 60)", () => {
  test("a mesma régua de Minha filiação: pausado, sem o botão e com o porquê", () => {
    const pagina = ler("src/app/desistir/[token]/page.tsx")
    expect(pagina).toContain('bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true })')
    expect(pagina).toMatch(/const pedidoOnline = ofereceOnline && !pausado/)
    expect(pagina).toContain("O pedido pelo portal está pausado agora.")
    // Leitura da configuração que falhou não conta como pausa.
    expect(pagina).toMatch(/const pausado = Boolean\(portal\) && ofereceOnline && pausa !== null/)
    expect(pagina).not.toMatch(/\/portal\/atendimento\?/)
  })
})

test.describe("endereço antigo do pedido de desfiliação pelo Atendimento (item 14)", () => {
  test("a lista com a marca continua passando pelo primeiro acesso (até o redirecionamento)", () => {
    expect(livreDoPrimeiroAcesso("/portal/atendimento?motivo=desfiliacao")).toBe(true)
    expect(livreDoPrimeiroAcesso("/portal/atendimento/abc?motivo=desfiliacao")).toBe(true)
  })

  test("a página leva a marca a Minha filiação, antes do indisponível", () => {
    const pagina = ler("src/app/portal/atendimento/page.tsx")
    const ida = pagina.indexOf('redirect("/portal/desfiliacao")')
    expect(ida).toBeGreaterThanOrEqual(0)
    expect(ida).toBeLessThan(pagina.indexOf('paginaIndisponivel("atendimento")'))
    expect(trecho(pagina, "<NovaSolicitacaoForm", "/>")).not.toContain("motivo=")
    expect(pagina).not.toContain("ignorarPrimeiroAcesso")
  })

  test("a action não abre mais pedido com a marca", () => {
    const acao = trecho(ler("src/app/portal/atendimento/actions.ts"), "export async function abrirAtendimentoAction", "export async function")
    const ida = acao.indexOf('redirect("/portal/desfiliacao")')
    expect(ida).toBeGreaterThanOrEqual(0)
    expect(ida).toBeLessThan(acao.indexOf("requireSessaoPortal("))
    expect(ida).toBeLessThan(acao.indexOf("abrirAtendimento({"))
    expect(acao).not.toContain("bloqueio(desfiliacao)")
    expect(acao).not.toContain("TITULO_DESFILIACAO")
  })

  // O outro endereço antigo, o da página pública de desistência (de 11/10 a
  // 11/12/2026): ?assunto=cadastro&titulo=Desfiliação, sem a marca. O resumo
  // faria da solicitação comum o pedido (ehPedidoDeDesfiliacao).
  test("o resumo do pedido, sem a marca: a página leva a Minha filiação; o envio recusa no campo, sem perder o texto", () => {
    const pagina = ler("src/app/portal/atendimento/page.tsx")
    const idaPagina = pagina.indexOf('redirect("/portal/desfiliacao")')
    const gatilhoPagina = pagina.indexOf("ehPedidoDeDesfiliacao(um(p.titulo))")
    expect(gatilhoPagina).toBeGreaterThanOrEqual(0)
    expect(gatilhoPagina).toBeLessThan(idaPagina)
    expect(idaPagina).toBeLessThan(pagina.indexOf('paginaIndisponivel("atendimento")'))

    // Na action, o resumo digitado não redireciona (o redirect descartaria o
    // que a pessoa escreveu): volta com o aviso no campo e os valores, antes
    // de gravar.
    const acao = trecho(ler("src/app/portal/atendimento/actions.ts"), "export async function abrirAtendimentoAction", "export async function")
    const ida = acao.indexOf('redirect("/portal/desfiliacao")')
    expect(acao.slice(0, ida)).not.toContain("ehPedidoDeDesfiliacao(")
    const recusa = acao.indexOf("if (ehPedidoDeDesfiliacao(titulo))")
    expect(recusa).toBeGreaterThan(acao.indexOf("requireSessaoPortal("))
    expect(recusa).toBeLessThan(acao.indexOf("abrirAtendimento({"))
    const bloco = acao.slice(recusa, acao.indexOf("}\n  }", recusa))
    expect(bloco).toContain('campo: "titulo"')
    expect(bloco).toContain("valores: { assunto: campo(fd, \"assunto\"), titulo: tituloEscrito, texto: escrito(fd, \"texto\") }")
    expect(bloco).toContain("Minha filiação")
  })

  test("o resumo do link antigo é o pedido; os resumos dos outros links não são", () => {
    const antigo = new URLSearchParams({ assunto: "cadastro", titulo: "Desfiliação" }).toString()
    expect(ehPedidoDeDesfiliacao(new URLSearchParams(antigo).get("titulo"))).toBe(true)
    expect(ehPedidoDeDesfiliacao(" Desfiliação ")).toBe(true)
    for (const titulo of [
      "Correção no meu cadastro",
      "Mudança no vínculo com a fonte pagadora",
      "Trocar o e-mail de acesso",
      "Autorização de desconto em folha",
      "Votação não aparece no portal",
      "Informar o sexo no meu cadastro",
      "Contribuição não aparece no portal",
      "Regularizar contribuição",
      "Hospedagem",
      "Cancelar inscrição: Congresso",
    ]) {
      expect(ehPedidoDeDesfiliacao(titulo), titulo).toBe(false)
    }
    expect(ehPedidoDeDesfiliacao(undefined)).toBe(false)
  })

  test("sem a marca, o endereço antigo não abre o portão do primeiro acesso", () => {
    expect(livreDoPrimeiroAcesso("/portal/atendimento?assunto=cadastro&titulo=Desfilia%C3%A7%C3%A3o")).toBe(false)
  })

  test("o formulário de nova solicitação não tem mais o resumo fixo nem a marca", () => {
    const form = trecho(ler("src/app/portal/atendimento/formularios.tsx"), "export function NovaSolicitacaoForm", "export function")
    expect(form).not.toContain("resumoFixo")
    expect(form).not.toContain('name="motivo"')
  })

  test("os manuais não citam mais o botão do Atendimento", () => {
    for (const arquivo of [
      "src/conteudo/portal/atendimento/index.mdx",
      "src/conteudo/portal/contribuicao/desfiliacao.mdx",
    ]) {
      expect(ler(arquivo).replace(/\s+/g, " ")).not.toContain("Abrir solicitação de desfiliação")
    }
    expect(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx")).not.toContain(
      "botão para pedir a desfiliação pelo Atendimento"
    )
  })

  test("a opção virou o formulário; o texto padrão (régua do rito próprio) não muda", () => {
    const opcao = definicaoDaParte("desfiliacao").opcoes.find((o) => o.chave === "solicitacao_online")
    expect(opcao?.rotulo).toBe("Formulário para pedir a desfiliação pelo portal")
    expect(opcoesPadrao("desfiliacao").texto_orientacao).toBe(
      "A desfiliação é pedida à entidade pelo Atendimento: o pedido fica registrado, a entidade comunica a sua empresa para encerrar o desconto e você acompanha a resposta por aqui."
    )
  })
})

test.describe("assunto pré-escolhido pelo link de outra página (item 71)", () => {
  test("o assunto pedido, quando oferecido", () => {
    expect(assuntoOferecido("cadastro", ["cadastro", "outro"])).toBe("cadastro")
  })

  test("fora da lista, só 'Outro assunto'", () => {
    expect(assuntoOferecido("cadastro", ["juridico", "outro"])).toBe("outro")
  })

  test("sem 'Outro assunto', nenhum: nunca a Saúde nem o primeiro da lista", () => {
    expect(assuntoOferecido("cadastro", ["saude", "contribuicao", "reembolso"])).toBeNull()
    expect(assuntoOferecido("cadastro", ["juridico"])).toBeNull()
  })

  test("pedido de saúde nunca cai num assunto comum", () => {
    expect(assuntoOferecido("saude", ["cadastro", "outro"])).toBeNull()
    expect(assuntoOferecido("saude", ["saude", "outro"])).toBe("saude")
  })

  test("a página usa a regra comum e só monta o resumo clínico com a Saúde escolhida", () => {
    const pagina = ler("src/app/portal/atendimento/page.tsx")
    expect(pagina).not.toContain("function assuntoOferecido")
    expect(pagina).toMatch(/import \{[^}]*\bassuntoOferecido\b[^}]*\} from "@\/lib\/atendimento-constantes"/)
    expect(pagina).toMatch(/assuntoInicial === pedido\s*\?\s*await tituloDoPedidoSaude\(/)
  })
})
