import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  emailComparavel,
  emailParaGravar,
  trocaDoEmailDeAcesso,
  trocaPeloPortal,
} from "@/app/portal/cadastro/validacao"
import { textoSemPendencias } from "@/app/portal/primeiro-acesso/regras"

// 15/12/2026 — lote H da análise da Área do associado: detalhes do primeiro
// acesso (itens 19, 20, 21, 22, 23 e 48).

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")
/** Quebras de linha e recuos viram um espaço só. */
const plano = (s: string) => s.replace(/\s+/g, " ")

/** O trecho do código entre `inicio` e o próximo `fim` (ou o fim do arquivo). */
function trecho(codigo: string, inicio: string, fim: string): string {
  const i = codigo.indexOf(inicio)
  expect(i, `não achou: ${inicio}`).toBeGreaterThanOrEqual(0)
  const j = codigo.indexOf(fim, i + inicio.length)
  return codigo.slice(i, j < 0 ? undefined : j)
}

const FORM = "src/app/portal/cadastro/cadastro-form.tsx"
const ACOES_CADASTRO = "src/app/portal/cadastro/actions.ts"
const PAGINA = "src/app/portal/primeiro-acesso/page.tsx"

test.describe("item 19: e-mail salvo com erro óbvio de digitação não vira troca do e-mail de acesso", () => {
  test("a régua do login: erro óbvio corrigido, maiúsculas e espaços ignorados", () => {
    expect(emailComparavel(" Fulano@Gmail.COM ")).toBe("fulano@gmail.com")
    expect(emailComparavel("fulano@hotmail..com")).toBe("fulano@hotmail.com")
    expect(emailComparavel("fulano@gmail.com.")).toBe("fulano@gmail.com")
    expect(emailComparavel("fulano@gmail.com;")).toBe("fulano@gmail.com")
    // Sem conserto: só normalizado (a validação do campo é que recusa).
    expect(emailComparavel("errado")).toBe("errado")
    expect(emailComparavel("")).toBeNull()
    expect(emailComparavel(null)).toBeNull()
  })

  test("o salvo com erro óbvio, sem mexer, não é troca", () => {
    const base = { corporativo: "", atualNoPessoal: true }
    expect(trocaDoEmailDeAcesso({ ...base, atual: "fulano@hotmail.com", pessoal: "fulano@hotmail..com" })).toBeNull()
    expect(trocaDoEmailDeAcesso({ ...base, atual: "fulano@gmail.com", pessoal: "fulano@gmail.com." })).toBeNull()
    expect(trocaDoEmailDeAcesso({ ...base, atual: "fulano@gmail.com", pessoal: "fulano@gmail.com;" })).toBeNull()
    expect(trocaDoEmailDeAcesso({ ...base, atual: "fulano@gmail.com", pessoal: " Fulano@Gmail.com " })).toBeNull()
    // No corporativo também, e sem e-mail no cadastro (vale o da conta).
    expect(
      trocaDoEmailDeAcesso({ atual: "ana@empresa.com.br", pessoal: "", corporativo: "ana@empresa..com.br", atualNoPessoal: false })
    ).toBeNull()
    expect(
      trocaDoEmailDeAcesso({ atual: null, emailConta: "fulano@gmail.com", pessoal: "fulano@gmail.com.", corporativo: "", atualNoPessoal: false })
    ).toBeNull()
  })

  test("a troca de verdade continua detectada, e o novo já sai corrigido", () => {
    const base = { atual: "fulano@gmail.com", corporativo: "", atualNoPessoal: true }
    expect(trocaDoEmailDeAcesso({ ...base, pessoal: "outro@gmail.com" })).toEqual({
      atual: "fulano@gmail.com",
      novo: "outro@gmail.com",
      campo: "email_pessoal",
    })
    // O código vai para o endereço que será gravado (emailParaGravar).
    expect(trocaDoEmailDeAcesso({ ...base, pessoal: "novo@gmail..com" })?.novo).toBe("novo@gmail.com")
    expect(trocaDoEmailDeAcesso({ ...base, pessoal: "" })?.novo).toBeNull()
  })

  test("o que se grava: a forma corrigida só quando o erro é óbvio", () => {
    expect(emailParaGravar("fulano@hotmail..com")).toBe("fulano@hotmail.com")
    expect(emailParaGravar("Fulano@Gmail.com;")).toBe("fulano@gmail.com")
    // Sem erro de digitação, fica como a pessoa escreveu (maiúsculas inclusive).
    expect(emailParaGravar("Fulano@Gmail.com")).toBe("Fulano@Gmail.com")
    expect(emailParaGravar("errado")).toBe("errado")
  })

  test("a action grava a forma corrigida e compara pela régua; o formulário acha o campo de acesso por ela", () => {
    const acoes = ler(ACOES_CADASTRO)
    expect(acoes).toContain("emailParaGravar(v)")
    expect(acoes).toContain("emailComparavel(antes?.email_pessoal) === acessoHoje")
    expect(acoes).not.toContain("normalizarEmail(")
    const form = ler(FORM)
    expect(form).toContain("const acesso = emailComparavel(emailAcessoHoje)")
    expect(form).toContain("emailComparavel(contato.email_pessoal) === acesso")
    expect(form).toContain("emailComparavel(contato.email_corporativo) === acesso")
    expect(form).not.toContain("normalizarEmail(")
  })
})

test.describe("item 20: o aceite do termo só vale com o registro no livro de aceites", () => {
  test("a action grava o livro antes do cadastro e para se ele falhar", () => {
    const corpo = trecho(
      ler("src/app/portal/lgpd/actions.ts"),
      "export async function registrarAceiteLgpd",
      "export async function alterarComunicadosPortal"
    )
    const livro = corpo.indexOf("registrarAceiteTermo(")
    const recusa = corpo.indexOf("if (livro.erro)")
    const cadastro = corpo.indexOf("atualizarRegistrosDoCpf(")
    expect(livro).toBeGreaterThan(0)
    expect(recusa).toBeGreaterThan(livro)
    expect(cadastro).toBeGreaterThan(recusa)
    expect(corpo).toContain("Não foi possível registrar o aceite agora. Tente de novo daqui a pouco.")
  })

  test("o registro no livro devolve o erro e o manda ao Sentry, sem os detalhes do banco", () => {
    const funcao = trecho(ler("src/lib/db/lgpd.ts"), "export async function registrarAceiteTermo", "export type AceiteRegistrado")
    expect(funcao).toContain("Promise<{ erro?: string }>")
    expect(funcao).toContain("Sentry.captureException(")
    expect(funcao).toContain('etapa: "aceite-livro"')
    expect(funcao).toContain("return { erro:")
    // Tabela ausente continua sem travar.
    expect(funcao).toContain("if (!error || esquemaAusente(error)) return {}")
    expect(funcao).not.toContain("details")
    expect(funcao).not.toContain("console.warn")
  })

  test("a página lê a versão aceita do termo primeiro no cadastro", () => {
    expect(ler("src/app/portal/lgpd/page.tsx")).toMatch(
      /const idLgpdAceito = aceiteLgpd\s*\?\s*\(consentimentos\.lgpdId \?\? aceites\.find\(/
    )
  })

  test("o manual cita a mensagem nova", () => {
    expect(plano(ler("src/conteudo/portal/lgpd/index.mdx"))).toContain(
      "Não foi possível registrar o aceite agora. Tente de novo daqui a pouco."
    )
  })
})

test.describe("item 21: e-mail ou CEP salvo fora do padrão aparece com a dica ao abrir", () => {
  test("o formulário tem as dicas do e-mail e do CEP e as passa aos campos", () => {
    const form = ler(FORM)
    expect(form).toContain("function dicaEmail(")
    expect(form).toContain("function dicaCep(")
    expect(form).toContain('dica={dicaEmail("email_pessoal")}')
    expect(form).toContain('dica={dicaEmail("email_corporativo")}')
    expect(form).toContain("dica={dicaCep()}")
    expect(form).not.toMatch(/dica=\{travadoPelaEntidade\("email_/)
    // O CEP travado já tem a nota no topo do bloco Endereço.
    expect(trecho(form, "function dicaCep(", "\n  }\n")).not.toContain("notaTravado")
  })

  test("o passo diz \"Complete ou corrija\"", () => {
    const pagina = ler(PAGINA)
    expect(pagina).toContain("Complete ou corrija: {oQueFalta(pend.dados)}.")
    expect(pagina).not.toContain("Falta {oQueFalta")
    expect(plano(ler("src/conteudo/portal/visao-geral/index.mdx"))).toContain(
      'o passo diz "Complete ou corrija", e o campo aparece com uma dica embaixo'
    )
  })
})

test.describe("item 22: a dica dos e-mails diz que a troca é feita ali, com código", () => {
  test("quando o formulário troca o e-mail de acesso", () => {
    const livre = { pausado: false, pessoalLivre: true, corporativoLivre: true, pessoalSalvo: "a@b.com" }
    expect(trocaPeloPortal(livre)).toBe(true)
    // Só o corporativo livre: só com o pessoal vazio (o pessoal passa na frente).
    expect(trocaPeloPortal({ ...livre, pessoalLivre: false, pessoalSalvo: "" })).toBe(true)
    expect(trocaPeloPortal({ ...livre, pessoalLivre: false, pessoalSalvo: null })).toBe(true)
    expect(trocaPeloPortal({ ...livre, pessoalLivre: false, pessoalSalvo: "a@b.com" })).toBe(false)
    expect(trocaPeloPortal({ ...livre, pessoalLivre: false, corporativoLivre: false, pessoalSalvo: "" })).toBe(false)
    expect(trocaPeloPortal({ ...livre, pausado: true })).toBe(false)
  })

  test("o formulário escolhe o texto pela regra, e a secretaria fica para quando não dá", () => {
    const form = ler(FORM)
    expect(form).toContain("trocaPeloPortal({")
    expect(form).toContain("Para trocá-lo, digite o novo e-mail aqui: enviamos um código para ele confirmar a troca.")
    expect(form).toContain("peça à secretaria")
  })

  test("os comentários e o manual não dizem mais que a troca não se faz pelo portal", () => {
    const validacao = plano(ler("src/app/portal/cadastro/validacao.ts"))
    expect(validacao).not.toContain("A troca ainda não * pode ser feita por aqui")
    expect(validacao).toContain("A troca é feita aqui * mesmo, mas só com o código enviado ao endereço novo")
    expect(plano(ler(ACOES_CADASTRO))).not.toContain("O e-mail de acesso não muda por aqui")
    const manual = plano(ler("src/conteudo/portal/cadastro/index.mdx"))
    expect(manual).not.toContain("peça a troca à secretaria pelo Atendimento")
    expect(manual).not.toContain("passaria de … para …")
    expect(manual).toContain("Mantenha um e-mail de acesso.")
  })
})

test.describe("item 23: o Ver como filiado só afirma o que foi conferido", () => {
  test("nada pedido: o mesmo selo do painel", () => {
    expect(textoSemPendencias({ termo: false, itens: [] }).titulo).toBe("Não pede nada agora")
    // Nada pedido também quando o aceite do termo está desmarcado (a conta
    // nem lê o termo): a frase não afirma que falta publicá-lo.
    const nada = textoSemPendencias({ termo: false, itens: [] }).descricao
    expect(nada).toContain("não pede o aceite do termo (desmarcado nas opções ou sem termo publicado com texto)")
    expect(nada).not.toContain("mas sem termo publicado com texto")
  })

  test("pedido e cumprido: a lista do que foi pedido", () => {
    const termo = textoSemPendencias({ termo: true, itens: [] })
    expect(termo.titulo).toBe("Nada pendente")
    expect(termo.descricao).toContain("(o termo de privacidade)")
    const itens = textoSemPendencias({ termo: false, itens: ["email", "telefone"] })
    expect(itens.titulo).toBe("Nada pendente")
    expect(itens.descricao).toContain("(um e-mail e um telefone)")
    expect(itens.descricao).not.toContain("termo")
    const tudo = textoSemPendencias({ termo: true, itens: ["email", "endereco"] })
    expect(tudo.descricao).toContain("(o termo de privacidade, um e-mail e o endereço completo)")
  })

  test("a conta diz o que pediu e marca o cadastro que não veio", () => {
    const conta = ler("src/lib/db/portal-primeiro-acesso.ts")
    expect(conta).toContain("pede: { termo: false, itens: [] },")
    expect(conta).toContain("pede: { termo: querTermo && termoId !== null, itens },")
    expect(conta).toContain("if (registro === null && (termoId !== null || doFormulario.length > 0)) incompleto = true")
  })

  test("a página usa a regra, e o comentário de SemPendencias voltou para cima dela", () => {
    const pagina = ler(PAGINA)
    expect(pagina).toContain("textoSemPendencias(pede)")
    expect(pagina).toContain("pede={pend.pede}")
    expect(pagina).not.toContain("já aceitou o termo de privacidade em vigor e tem os dados obrigatórios preenchidos")
    expect(pagina).toContain("(ou o cadastro não foi encontrado pelo CPF)")
    const doc = pagina.indexOf('Só no "Ver como filiado": o associado não tem nada pendente')
    expect(doc).toBeGreaterThan(pagina.indexOf("function EmailTrocado"))
    expect(doc).toBeLessThan(pagina.indexOf("function SemPendencias"))
  })

  test("o manual da gestão cita \"Não pede nada agora\"", () => {
    expect(plano(ler("src/conteudo/ajuda/filiados/area-do-associado.mdx"))).toContain("**Não pede nada agora**")
  })
})

test.describe("item 48: depois de um passo concluído, o foco vai ao passo seguinte", () => {
  test("a página foca o primeiro passo só com o passo concluído validado, de novo a cada passo", () => {
    const pagina = ler(PAGINA)
    expect(pagina).toContain("(PASSOS_FEITOS as readonly string[]).includes(bruto)")
    const bloco = trecho(pagina, "{feito && (", "{preview && <NotaDaGestao />}")
    expect(bloco).toContain("<FocoNoPasso key={feito} alvo={ID_PASSO_PENDENTE} />")
    expect(pagina).toContain("id={alvoDoFoco ? ID_PASSO_PENDENTE : undefined}")
    expect(pagina).toContain("tabIndex={alvoDoFoco ? -1 : undefined}")
    // O alvo é o primeiro passo na tela: o termo, ou os dados sem o termo.
    expect(pagina).toContain("alvoDoFoco={!pend.termo}")
  })

  test("o componente é de cliente, foca ao montar e não lê a URL", () => {
    const foco = ler("src/app/portal/primeiro-acesso/foco-no-passo.tsx")
    expect(foco.startsWith('"use client"')).toBe(true)
    // Corpo do efeito entre chaves: o efeito não devolve o que a API devolver.
    expect(foco).toMatch(/useEffect\(\(\) => \{\s*document\.getElementById\(alvo\)\?\.focus\(\)\s*\}/)
    expect(foco).not.toContain("useSearchParams")
  })
})
