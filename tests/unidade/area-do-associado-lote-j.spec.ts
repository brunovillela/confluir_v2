import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { expect, test } from "playwright/test"

import { avisoAtendimentoParado } from "@/app/portal/acompanhamento/avisos"
import { definicaoDaParte } from "@/lib/portal-partes-constantes"

// 15/12/2026 — lote J da análise da Área do associado: navegação, celular e
// acessibilidade (itens 42, 45, 47, 11 e 12). As páginas têm "server-only"
// ou importam o banco: as checagens são estáticas, lendo os arquivos; o
// catálogo das partes é puro e entra direto.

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

/** Os .tsx de uma pasta, com as subpastas. */
function tsxDe(pasta: string): string[] {
  const saida: string[] = []
  for (const e of readdirSync(join(raiz, pasta), { withFileTypes: true })) {
    const caminho = join(pasta, e.name)
    if (e.isDirectory()) saida.push(...tsxDe(caminho))
    else if (e.name.endsWith(".tsx")) saida.push(caminho)
  }
  return saida
}

/**
 * A tag de abertura de um <Button>. O `=>` vem antes na alternativa: assim a
 * seta de um `onClick={() => …}` não fecha a tag antes da hora.
 */
const TAG_BUTTON = /<Button\b(?:=>|[^>])*>/g

const GUARDA = "src/components/portal/guarda-parte.tsx"
const AVISO_PRIMEIRO_ACESSO = "src/components/portal/aviso-primeiro-acesso.tsx"
const INICIO = "src/app/portal/inicio/page.tsx"
const MINHA_SITUACAO = "src/components/portal/inicio/minha-situacao.tsx"
const ALERT = "src/components/ui/alert.tsx"
const DESIGN = "DESIGN.md"
const LOGIN_FORM = "src/app/portal/portal-login-form.tsx"
const ENTRADA = "src/app/portal/page.tsx"
const RESERVA = "src/app/portal/hospedagem/reserva/[id]/page.tsx"
const CADASTRO = "src/app/portal/cadastro/page.tsx"
const MANUAL_CADASTRO = "src/conteudo/portal/cadastro/index.mdx"
const MANUAL_CONTRIBUICAO = "src/conteudo/portal/contribuicao/index.mdx"
const ACOMPANHAMENTO = "src/app/portal/acompanhamento/page.tsx"
const ATENDIMENTO_PAINEL = "src/app/painel/filiados/atendimentos/atendimento-painel.tsx"
const AREA_PAGINA = "src/app/painel/filiados/area-do-associado/page.tsx"
const AREA_CONTEXTO = "src/app/painel/filiados/area-do-associado/contexto.ts"
const MANUAL_AREA = "src/conteudo/ajuda/filiados/area-do-associado.mdx"
const MANUAL_ATENDIMENTOS = "src/conteudo/ajuda/filiados/atendimentos.mdx"

test.describe("item 42: avisos fixos não interrompem o leitor de tela", () => {
  test("a faixa de pausa da parte é nota", () => {
    const aviso = trecho(ler(GUARDA), "export function AvisoParteSuspensa", "\nexport ")
    expect(aviso).toContain('<Alert variant="warning" role="note">')
  })

  test("o aviso do primeiro acesso (Hospedagem e Eventos) é nota", () => {
    expect(ler(AVISO_PRIMEIRO_ACESSO)).toContain('<Alert variant="info" role="note">')
  })

  test("o Recado do sindicato no Início é nota", () => {
    const recado = trecho(ler(INICIO), "{partes.recado && (", "</Alert>")
    expect(recado).toContain('role="note"')
    expect(recado).toContain("Recado do sindicato")
  })

  test("os dois avisos de Minha situação, que chegam pelo Suspense, são status", () => {
    const codigo = ler(MINHA_SITUACAO)
    expect(trecho(codigo, 'sit.chave === "atraso" && (', "</Alert>")).toContain('<Alert variant="error" role="status">')
    expect(trecho(codigo, 'sit.chave === "faltas" && (', "</Alert>")).toContain('<Alert variant="warning" role="status">')
  })

  test('o Alert continua com role="alert" por padrão (os erros de envio dependem dele)', () => {
    const alerta = trecho(ler(ALERT), "function Alert(", "function AlertTitle")
    // O papel padrão vem antes do {...props}: quem passa `role` troca.
    expect(alerta).toMatch(/role="alert"[\s\S]*\{\.\.\.props\}/)
  })

  test("o DESIGN.md diz qual papel usar", () => {
    const secao = plano(trecho(ler(DESIGN), "**Como avisar que deu certo (ou não)**", "**Confirmação e erro**"))
    expect(secao).toContain('O `Alert` sai com `role="alert"`')
    expect(secao).toContain('leva `role="note"`')
    expect(secao).toContain('leva `role="status"`')
  })
})

test.describe("item 45: a tela de entrada tem título de página", () => {
  test("a entrada normal: Portal do Associado é título de nível 1", () => {
    expect(plano(ler(LOGIN_FORM))).toContain('<CardTitle role="heading" aria-level={1}> Portal do Associado </CardTitle>')
  })

  test("com o portal fora do ar: o mesmo título, e Fale com o sindicato no nível 2", () => {
    const pagina = plano(ler(ENTRADA))
    expect(pagina).toContain('<CardTitle role="heading" aria-level={1}> Portal do Associado </CardTitle>')
    expect(pagina).toContain('<p role="heading" aria-level={2} className="text-sm font-medium"> Fale com o sindicato </p>')
  })
})

test.describe("item 47: botões sm do portal com 44 px no toque", () => {
  test("a busca da tag não para na seta de um onClick", () => {
    const tags = '<Button onClick={() => feito()} size="sm">Ok</Button>'.match(TAG_BUTTON)
    expect(tags).toEqual(['<Button onClick={() => feito()} size="sm">'])
  })

  test('todo <Button size="sm"> do portal compensa a área de toque (ou é link de texto)', () => {
    const faltando: string[] = []
    for (const arquivo of [...tsxDe("src/app/portal"), ...tsxDe("src/components/portal")]) {
      const codigo = ler(arquivo)
      for (const m of codigo.matchAll(TAG_BUTTON)) {
        const tag = m[0]
        if (!tag.includes('size="sm"')) continue
        // pointer-coarse:min-h-11 à vista ou pela constante ACAO (convenios-lista.tsx).
        if (tag.includes("pointer-coarse:min-h-11") || /\bACAO\b/.test(tag) || tag.includes('variant="link"')) continue
        const linha = codigo.slice(0, m.index).split("\n").length
        faltando.push(`${relative(raiz, join(raiz, arquivo)).split("\\").join("/")}:${linha}`)
      }
    }
    expect(faltando).toEqual([])
  })

  test("Concluir o primeiro acesso é ação principal: tamanho padrão", () => {
    expect(ler(AVISO_PRIMEIRO_ACESSO)).not.toContain('size="sm"')
    const reserva = trecho(ler(RESERVA), "ehBloqueioDoPrimeiroAcesso(suspensao) ? (", "Concluir o primeiro acesso")
    expect(reserva).toContain("<Button asChild>")
    expect(reserva).not.toContain('size="sm"')
  })

  test("o DESIGN.md diz que os 44 px valem no tamanho padrão", () => {
    const botoes = plano(trecho(ler(DESIGN), "- **Botões**", "\n\n"))
    expect(botoes).toContain("44 px no tamanho padrão")
    expect(botoes).toContain("pointer-coarse:min-h-11")
  })
})

test.describe("item 11: Meu cadastro, um caminho para a mudança de emprego", () => {
  test("o cartão aparece sem pausa ou com a mudança já informada", () => {
    const pagina = ler(CADASTRO)
    const cartao = trecho(pagina, "{(!pausado || mudancaPendente) && (", "</Card>")
    expect(cartao).toContain("Mudou de emprego ou de lotação?")
    expect(cartao).toContain("Você informou uma mudança em")
    // O cartão inteiro não fica mais preso ao !pausado.
    expect(plano(pagina)).not.toMatch(/\{!pausado && \( <Card> <CardHeader> <CardTitle[^>]*>Mudou de emprego/)
  })

  test("o formulário só aparece sem pausa", () => {
    const cartao = plano(trecho(ler(CADASTRO), "{(!pausado || mudancaPendente) && (", "</Card>"))
    expect(cartao).toContain(") : !pausado ? ( <MudancaEmpregoForm")
    expect(vezes(ler(CADASTRO), "<MudancaEmpregoForm")).toBe(1)
  })

  test("sem pausa, o texto do vínculo manda emprego e lotação ao cartão; o Atendimento fica para aposentadoria e matrícula", () => {
    const pagina = ler(CADASTRO)
    const semPausa = plano(trecho(pagina, "{pausado ? (", "</p>").split(") : (")[1] ?? "")
    expect(semPausa).toContain("Se aposentou ou a matrícula está diferente? Avise a secretaria")
    expect(semPausa).toContain("Mudou de emprego ou de lotação?")
    // Com mudança em conferência, o cartão não tem formulário (a action
    // recusa outro pedido): o texto manda ver o cartão, não informar.
    expect(semPausa).toContain(
      '{mudancaPendente ? "Veja o cartão logo abaixo." : esperaPrimeiroAcesso ? "Informe no cartão logo abaixo, depois do primeiro acesso." : "Informe no cartão logo abaixo."}'
    )
    expect(semPausa).not.toContain("Mudou de lotação, se aposentou")
    // Em pausa, o texto de sempre (o cartão não recebe pedido novo).
    const emPausa = plano(trecho(pagina, "{pausado ? (", ") : ("))
    expect(emPausa).toContain("Mudou de lotação, se aposentou ou a matrícula está diferente?")
  })

  test("o catálogo diz que a mudança já informada continua à vista", () => {
    const efeito = definicaoDaParte("cadastro").efeitoSuspensa ?? ""
    expect(efeito).toContain("mudança de emprego")
    expect(efeito).toContain("a mudança já informada continua à vista")
    expect(efeito).not.toContain("cartão de mudança de emprego some")
  })

  test("os manuais separam os dois caminhos e contam o que fica na pausa", () => {
    const manual = ler(MANUAL_CADASTRO)
    const quem = plano(trecho(manual, '<Passo titulo="Quem altera esses dados">', "</Passo>"))
    expect(quem).toContain("Se aposentou ou a matrícula está diferente? Use **Avisar que algo mudou**")
    expect(quem).toContain("Use o cartão **Mudou de emprego ou de lotação?**")
    expect(quem).not.toContain("Mudou de lotação, se aposentou")
    const pausa = plano(trecho(manual, "## Se a página estiver em pausa", "\n## "))
    expect(pausa).toContain("a que você já informou continua à vista")
    // A volta da página não libera outro pedido: é a entidade terminar de conferir.
    expect(pausa).not.toContain("espere a volta da página")
    expect(pausa).toContain("enquanto a entidade confere essa, não dá para informar outra")
    const mudou = plano(trecho(manual, "## Mudou de emprego ou de lotação?", "\n## "))
    expect(mudou).toContain("só dá para informar outra mudança depois que ela terminar")
    const faq = plano(trecho(ler(MANUAL_CONTRIBUICAO), '**"Mudei de empresa, de lotação ou me aposentei."**', "\n- **"))
    expect(faq).toContain("Use o cartão **Mudou de emprego ou de lotação?**")
    expect(faq).toContain("Se aposentou? Use o botão **Avisar que algo mudou**")
  })
})

test.describe("item 12: Acompanhamento e textos da equipe com o Atendimento desabilitado", () => {
  test('o cartão "Fale com a entidade" só promete e-mail quando dá para escrever', () => {
    const pagina = ler(ACOMPANHAMENTO)
    expect(vezes(pagina, "chega por e-mail")).toBe(1)
    expect(trecho(pagina, "{podeAtendimento && (", "</CardHeader>")).toContain("chega por e-mail")
  })

  test("as conversas continuam à vista, com o aviso no alto do cartão (decisão de 15/12/2026)", () => {
    const pagina = plano(ler(ACOMPANHAMENTO))
    expect(pagina).toContain("{recentes.length > 0 && (")
    // O aviso vem antes da lista de conversas, como aviso fixo (role="note").
    const aviso = pagina.indexOf('<Alert variant="warning" role="note">')
    expect(aviso).toBeGreaterThan(0)
    expect(aviso).toBeLessThan(pagina.indexOf("{recentes.length > 0 && ("))
    expect(pagina).toContain("<AlertTitle>{parado.titulo}</AlertTitle>")
    expect(pagina).toContain("const parado = podeAtendimento ? null : avisoAtendimentoParado({")
  })

  test("o aviso diz que o atendimento não está habilitado e, sem ele, que a resposta não chega por e-mail", () => {
    const desabilitado = avisoAtendimentoParado({ parada: "parte_desabilitada", temConversas: true })
    expect(desabilitado.titulo).toBe("O atendimento pelo portal não está habilitado.")
    expect(desabilitado.texto).toContain("só para leitura")
    expect(desabilitado.texto).toContain("não chega por e-mail")
    expect(desabilitado.texto).toContain("canais no fim deste cartão")
    // Fora do ar também não manda e-mail; em pausa, os avisos seguem e o texto não fala de e-mail.
    expect(avisoAtendimentoParado({ parada: "portal_fora_do_ar", temConversas: true }).texto).toContain("não chega por e-mail")
    const pausa = avisoAtendimentoParado({ parada: "parte_suspensa", temConversas: true, recado: "Volta na segunda", volta: "21/12/2026" })
    expect(pausa.titulo).toBe("O atendimento pelo portal está pausado.")
    expect(pausa.texto).not.toContain("e-mail")
    expect(pausa.texto).toContain("Volta na segunda. Previsão de retorno: 21/12/2026.")
    expect(pausa.texto).toContain("quando a pausa acabar")
    // Sem conversa: nada de "conversas abaixo".
    const semConversa = avisoAtendimentoParado({ parada: "parte_desabilitada", temConversas: false })
    expect(semConversa.texto).not.toContain("conversas")
    expect(semConversa.texto).toContain("Não dá para fazer pedido por aqui.")
    // Outro motivo (sem assuntos configurados): o título genérico.
    expect(avisoAtendimentoParado({ parada: null, temConversas: false }).titulo).toBe(
      "O atendimento pelo portal não está disponível agora."
    )
  })

  test("o catálogo abre a exceção do acompanhamento, sem jargão técnico", () => {
    const efeito = definicaoDaParte("atendimento").efeitoDesabilitada ?? ""
    expect(efeito).toContain("página de acompanhamento")
    expect(efeito).not.toMatch(/SQL|migra|tabela|Supabase/i)
  })

  test("o aviso da solicitação, os avisos da Área do associado e o comentário citam a página de acompanhamento", () => {
    expect(plano(ler(ATENDIMENTO_PAINEL))).toContain("vê a conversa na página de acompanhamento")
    expect(vezes(ler(AREA_PAGINA), "continua vendo a conversa na página de acompanhamento")).toBe(2)
    expect(plano(trecho(ler(AREA_CONTEXTO), "Solicitações do Atendimento ainda abertas", "*/"))).toContain(
      "página de acompanhamento"
    )
  })

  test("os manuais da equipe trazem a mesma ressalva", () => {
    const area = plano(trecho(ler(MANUAL_AREA), "- **Atendimento** — quando há solicitações em aberto", "\n- **"))
    expect(area).toContain("continua vendo a conversa na página de acompanhamento")
    const atendimentos = plano(
      trecho(ler(MANUAL_ATENDIMENTOS), "Com o Atendimento **desabilitado** em Área do associado", "\n\n")
    )
    expect(atendimentos).toContain("continua vendo a conversa na página de acompanhamento")
  })
})
