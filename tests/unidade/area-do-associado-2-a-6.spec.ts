import { readFileSync } from "node:fs"
import { join } from "node:path"

import { expect, test } from "playwright/test"

import {
  avisoDoEmail,
  comAvisoDoEmail,
  hrefPrimeiroAcesso,
  livreDoPrimeiroAcesso,
  MOTIVO_DESFILIACAO,
  TEXTO_AVISO_EMAIL,
  voltarAoPrimeiroAcesso,
} from "@/app/portal/primeiro-acesso/regras"
import {
  type ContaComSenha,
  contaDaSenha,
  contaDaSenhaSaiu,
  emailParaASenha,
  emailsDaComparacao,
  emailsParaASenha,
  mesmosEmailsDaSenha,
  registroDaSenha,
  senhaDeixaDeValer,
  sessaoValeParaOCpf,
} from "@/lib/email-da-senha"
import { inscricaoQueSeCancela, podeDesistirDe } from "@/lib/eventos-constantes"

// 11/12/2026 — itens 2 a 6 da análise da Área do associado (10/12).

/** Contas com senha, nenhuma marcada como a da última senha do CPF (o caso de antes). */
function contas(pares: [string, string][]): Map<string, ContaComSenha> {
  return new Map(pares.map(([e, id]) => [e, { id, ultimaSenha: false }]))
}

const raiz = process.cwd()
const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8")

test.describe("entrada por CPF e senha: em qual conta conferir (item 4)", () => {
  const PESSOAL = "ana@pessoal.com"
  const EMPRESA = "ana@empresa.com"
  const emails = [PESSOAL, EMPRESA]

  test("sem saber quais contas têm senha, faz como antes (o e-mail de sempre)", () => {
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha: null })).toBe(PESSOAL)
  })

  test("nenhuma conta com senha: o de sempre (a senha não confere, como antes)", () => {
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha: new Map() })).toBe(PESSOAL)
  })

  test("a senha criada depois do código do e-mail da empresa vale na entrada por CPF", () => {
    const comSenha = contas([[EMPRESA, "conta-empresa"]])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha })).toBe(EMPRESA)
  })

  test("o de sempre com senha é sempre o escolhido: o que entrava antes continua entrando", () => {
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha: contas([[PESSOAL, "p"]]) })).toBe(PESSOAL)
    const duas = contas([
      [PESSOAL, "p"],
      [EMPRESA, "c"],
    ])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha: duas })).toBe(PESSOAL)
  })

  test("o de sempre sem senha e duas outras com: a primeira na ordem do cadastro", () => {
    const comSenha = contas([
      ["b@x.com", "b"],
      ["c@x.com", "c"],
    ])
    expect(emailParaASenha({ emails: ["a@x.com", "b@x.com", "c@x.com"], principal: "a@x.com", comSenha })).toBe("b@x.com")
  })

  test("maiúsculas e espaços não atrapalham", () => {
    const comSenha = contas([[EMPRESA, "conta-empresa"]])
    expect(emailParaASenha({ emails: [" Ana@Pessoal.com", "ANA@empresa.com "], principal: PESSOAL, comSenha })).toBe(EMPRESA)
  })

  test("o de sempre entra na consulta mesmo fora dos primeiros da lista", () => {
    expect(emailsParaASenha("c@emp.com", ["p1@x.com", "p2@x.com", "p3@x.com", "c@emp.com"], 3)).toEqual([
      "c@emp.com",
      "p1@x.com",
      "p2@x.com",
      "p3@x.com",
    ])
    expect(emailsParaASenha(" A@x.com", ["a@x.com", "b@x.com"], 3)).toEqual(["a@x.com", "b@x.com"])
  })

  test("sessão aberta: o de sempre vale; outro e-mail do cadastro só já vinculado a este CPF", () => {
    const base = { principal: PESSOAL, emails, cpf: "11122233344" }
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: " Ana@Pessoal.com", cpfDaConta: null })).toBe(true)
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: EMPRESA, cpfDaConta: "11122233344" })).toBe(true)
    // E-mail dividido com outro cadastro: a conta é de outro CPF — vai pela senha.
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: EMPRESA, cpfDaConta: "99988877766" })).toBe(false)
    // Conta sem vínculo: não leva o CPF sem senha.
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: EMPRESA, cpfDaConta: null })).toBe(false)
    // Fora do cadastro, mesmo vinculada: não.
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: "x@y.com", cpfDaConta: "11122233344" })).toBe(false)
    expect(sessaoValeParaOCpf({ ...base, emailDaSessao: null, cpfDaConta: null })).toBe(false)
  })

  test("a entrada tenta uma conta só, a escolhida; a sessão aberta vale em qualquer conta do cadastro", () => {
    const acao = ler("src/app/portal/actions.ts")
    expect(acao).toContain("const emailDaSenha = await emailDaSenhaDoFiliado(filiado)")
    expect(acao).toMatch(/signInWithPassword\(\{\s*email: emailDaSenha,/)
    expect(acao.split("signInWithPassword(").length - 1).toBe(1)
    expect(acao).toMatch(/const vale = sessaoValeParaOCpf\(/)
    // O ramo da sessão não consulta as contas com senha (nem o vínculo do CPF).
    const ramoSessao = acao.slice(acao.indexOf("if (sessao.user)"), acao.indexOf("if (!user)"))
    expect(ramoSessao).not.toMatch(/emailDaSenhaDoFiliado|contasComSenha/)
  })
})

test.describe("Esqueci minha senha: vale a última senha gravada pelo CPF", () => {
  const PESSOAL = "ana@pessoal.com"
  const EMPRESA = "ana@empresa.com"
  const emails = [PESSOAL, EMPRESA]
  const conta = (id: string, ultimaSenha = false) => ({ id, ultimaSenha })

  test("senha antiga no de sempre e nova (a última do CPF) no da empresa: vale a nova", () => {
    const comSenha = new Map([
      [PESSOAL, conta("p")],
      [EMPRESA, conta("c", true)],
    ])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha })).toBe(EMPRESA)
  })

  test("a última senha no de sempre: ele, mesmo com outra conta com senha", () => {
    const comSenha = new Map([
      [PESSOAL, conta("p", true)],
      [EMPRESA, conta("c")],
    ])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha })).toBe(PESSOAL)
  })

  test("sem registro da última senha: a regra de antes (o de sempre com senha)", () => {
    const comSenha = new Map([
      [PESSOAL, conta("p")],
      [EMPRESA, conta("c")],
    ])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha })).toBe(PESSOAL)
  })

  test("conta da última senha fora dos e-mails considerados: não vale, regra de antes", () => {
    const comSenha = new Map([
      [PESSOAL, conta("p")],
      ["ana@antigo.com", conta("x", true)],
    ])
    expect(emailParaASenha({ emails, principal: PESSOAL, comSenha })).toBe(PESSOAL)
    // E pela régua do cadastro: o 5º e-mail não entra na consulta.
    const cadastro = { email: PESSOAL, emails: [PESSOAL, "b@x.com", "c@x.com", "d@x.com", "ana@antigo.com"] }
    expect(contaDaSenha(cadastro, comSenha)).toBe(PESSOAL)
  })

  test("o aviso de Meu cadastro segue a mesma escolha", () => {
    const comSenha = new Map([
      [PESSOAL, conta("p")],
      [EMPRESA, conta("c", true)],
    ])
    expect(contaDaSenha({ email: PESSOAL, emails }, comSenha)).toBe(EMPRESA)
    // Tirar o e-mail da empresa, que guardava a senha nova: deixa de valer.
    expect(senhaDeixaDeValer({ antes: { email: PESSOAL, emails }, depois: { email: PESSOAL, emails: [PESSOAL] }, comSenha })).toBe(
      true
    )
  })

  test("as duas telas que gravam senha registram a conta, depois da senha aceita", () => {
    const telas = ["src/lib/actions/sessao.ts", "src/app/acesso/senha/actions.ts"]
    // Só estas duas gravam senha (updateUser com password) — tela nova que
    // grave senha precisa registrar a conta também.
    const gravam = [
      ...ler("src/lib/actions/sessao.ts").matchAll(/updateUser\(\{\s*password/g),
      ...ler("src/app/acesso/senha/actions.ts").matchAll(/updateUser\(\{\s*password/g),
    ]
    expect(gravam).toHaveLength(2)
    for (const arquivo of telas) {
      const fonte = ler(arquivo)
      const grava = fonte.search(/updateUser\(\{\s*password/)
      const registra = fonte.search(/await registrarSenhaGravada\(/)
      expect(registra, arquivo).toBeGreaterThan(grava)
    }
  })

  test("o registro é por CPF no tenant e nunca muda o resultado da tela", () => {
    const entrada = ler("src/lib/entrada-senha.ts")
    const registrar = entrada.slice(entrada.indexOf("export async function registrarSenhaGravada"))
    expect(registrar).toMatch(/catch \(e\)/)
    expect(registrar).toContain('onConflict: "emp_proprietaria_id,cpf"')
    // Conta do painel ou do hotel (sem vínculo de filiado): nem consulta.
    expect(registrar).toContain(
      'if (identidade?.tipo !== "filiado" && tipoDaConta && TIPOS_FORA_DO_PORTAL.has(tipoDaConta)) return'
    )
    expect(registrar).toContain("cpfsDoEmail: await cpfsDoEmail(email)")
    // Grava e limpa só o CPF cuja entrada enxerga esta conta.
    expect(entrada).toContain(
      "return !!filiado && emailsParaASenha(filiado.email, filiado.emails, MAX_EMAILS_SENHA).includes(email)"
    )
    expect(registrar).toContain("if (!(await entradaConsidera(acao.gravar, email))) return")
    expect(registrar).toContain("for (const cpf of acao.limpar) if (await entradaConsidera(cpf, email)) limpar.push(cpf)")
    // Os cadastros do e-mail pela mesma régua da entrada, com CPF válido.
    const cpfs = entrada.slice(entrada.indexOf("async function cpfsDoEmail"), entrada.indexOf("export async function registrarSenhaGravada"))
    expect(cpfs).toContain("emailsDeEnvio([f.email_pessoal, f.email_corporativo]).includes(email)")
    expect(cpfs).toContain(".map((f) => cpfConfiavel(f.cpf))")
    // A consulta da entrada leva o tenant e o CPF.
    expect(entrada).toMatch(/p_emp: await tenantAtual\(\),\s*p_cpf: cpf,/)
    expect(entrada).toContain("const comSenha = await contasComSenha(emails, f.cpf)")
    expect(ler("src/app/portal/cadastro/actions.ts")).toContain("await contasComSenha(emailsDaComparacao(filiado, depois), filiado.cpf)")
  })

  test("a anonimização apaga o registro do CPF; tabela e funções só do servidor", () => {
    const sql = ler("supabase/migrations/20261211144037_auth_contas_com_senha_marca.sql")
    expect(sql).toContain("create or replace function public.anonimizar_filiacao(")
    expect(sql).toContain("delete from auth_senhas_portal where emp_proprietaria_id = p_emp and cpf = v_digitos;")
    expect(sql).toMatch(/revoke all on table public\.auth_senhas_portal from public, anon, authenticated;/)
    expect(sql).toMatch(/revoke all on function public\.auth_contas_com_senha\(text\[\], uuid, text\) from public, anon, authenticated;/)
    expect(sql).toMatch(/revoke all on function public\.auth_cadastros_do_email\(uuid, text\) from public, anon, authenticated;/)
    // A conferência de isolamento sabe que a tabela é só do servidor.
    expect(ler("scripts/conferir-isolamento.mjs")).toContain('"auth_senhas_portal",')
  })

  test("a migração tem todo corpo de função entre $$ (um $ sozinho quebra a aplicação)", () => {
    const sql = ler("supabase/migrations/20261211144037_auth_contas_com_senha_marca.sql")
    const abre = sql.match(/^\s*as \$\$\s*$/gim) ?? []
    const fecha = sql.match(/^\$\$;\s*$/gm) ?? []
    expect(abre).toHaveLength(3)
    expect(fecha).toHaveLength(3)
    // Nenhum delimitador de um cifrão só.
    expect(sql).not.toMatch(/^\s*as \$\s*$/im)
    expect(sql).not.toMatch(/^\$;\s*$/m)
    expect(sql.split("$$").length - 1).toBe(6)
  })

  test("de que CPF é a senha gravada: só sem dúvida", () => {
    const X = "11122233344"
    const Y = "99988877766"
    const filiadoX = { tipo: "filiado" as const, cpf: X }
    const so = (cpf: string) => new Set([cpf])
    // Conta do painel, do hotel, da apuração, de mesário (sem vínculo de filiado): nada.
    for (const tipo of ["funcionario", "hotel", "apurador", "mesario"]) {
      expect(registroDaSenha({ identidade: null, tipoDaConta: tipo, cpfsDoEmail: so(X) })).toBeNull()
    }
    // Conta do portal sem vínculo (o vínculo foi para outro e-mail pelo código), e-mail de um cadastro: grava.
    expect(registroDaSenha({ identidade: null, tipoDaConta: "filiado", cpfsDoEmail: so(X) })).toEqual({ gravar: X })
    // Vínculo de filiado e e-mail só deste cadastro: grava (mesmo conta do painel já usada no portal).
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: "funcionario", cpfsDoEmail: so(X) })).toEqual({ gravar: X })
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: null, cpfsDoEmail: so(X) })).toEqual({ gravar: X })
    // Conta que não se sabe se é do portal (antiga sem tipo, de eleitor), sem vínculo: o CPF volta à regra de antes.
    expect(registroDaSenha({ identidade: null, tipoDaConta: null, cpfsDoEmail: so(X) })).toEqual({ limpar: [X] })
    expect(registroDaSenha({ identidade: null, tipoDaConta: "eleitor", cpfsDoEmail: so(X) })).toEqual({ limpar: [X] })
    // Não deu para ler ou o e-mail saiu do cadastro: nada (fica o registro que vale).
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: "filiado", cpfsDoEmail: null })).toBeNull()
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: "filiado", cpfsDoEmail: new Set() })).toBeNull()
    expect(registroDaSenha({ identidade: null, tipoDaConta: null, cpfsDoEmail: new Set() })).toBeNull()
    // E-mail dividido: ninguém grava; os dois voltam à regra de antes.
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: "filiado", cpfsDoEmail: new Set([X, Y]) })).toEqual({
      limpar: [X, Y],
    })
    expect(registroDaSenha({ identidade: null, tipoDaConta: "filiado", cpfsDoEmail: new Set([X, Y]) })).toEqual({
      limpar: [X, Y],
    })
    // Vínculo de outro CPF (de filiado ou não): não grava para o dono do e-mail.
    expect(registroDaSenha({ identidade: filiadoX, tipoDaConta: "filiado", cpfsDoEmail: so(Y) })).toEqual({ limpar: [Y] })
    expect(
      registroDaSenha({ identidade: { tipo: "nao_filiado", cpf: X }, tipoDaConta: "nao_filiado", cpfsDoEmail: so(Y) })
    ).toEqual({ limpar: [Y] })
    // Não filiado que se filiou (mesmo CPF), conta da oposição: grava.
    expect(
      registroDaSenha({ identidade: { tipo: "nao_filiado", cpf: X }, tipoDaConta: "nao_filiado", cpfsDoEmail: so(X) })
    ).toEqual({ gravar: X })
  })

  test("Meu cadastro só desaconselha criar a senha na conta que a entrada não enxerga", () => {
    const pagina = ler("src/app/portal/cadastro/page.tsx")
    expect(pagina).toContain("!emailsParaASenha(filiado.email, filiado.emails, MAX_EMAILS_SENHA).includes(emailDaConta)")
    expect(pagina).toContain("{contaForaDaEntrada ? (")
  })
})

test.describe("Meu cadastro: a senha deixa de valer quando os e-mails mudam (item 4)", () => {
  const A = "a@x.com"
  const B = "b@x.com"
  const C = "c@empresa.com"

  test("trocou o e-mail de acesso e a senha estava no anterior: deixa de valer", () => {
    const comSenha = contas([[A, "a"]])
    expect(senhaDeixaDeValer({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B] }, comSenha })).toBe(true)
  })

  test("o anterior continua no cadastro (passou para o outro campo): a senha segue valendo", () => {
    const comSenha = contas([[A, "a"]])
    expect(
      senhaDeixaDeValer({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B, A] }, comSenha })
    ).toBe(false)
  })

  test("tirou do cadastro o e-mail da empresa, que guardava a senha: deixa de valer, sem troca do de acesso", () => {
    const comSenha = contas([[C, "c"]])
    expect(
      senhaDeixaDeValer({ antes: { email: A, emails: [A, C] }, depois: { email: A, emails: [A] }, comSenha })
    ).toBe(true)
  })

  test("quem não entrava com senha não recebe aviso; sem a consulta, não dá para saber", () => {
    expect(senhaDeixaDeValer({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B] }, comSenha: new Map() })).toBe(false)
    expect(senhaDeixaDeValer({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B] }, comSenha: null })).toBeNull()
  })

  test("aviso 'senha' só quando o e-mail da senha saiu, não quando os campos trocam de lugar", () => {
    // Tirou do cadastro o da empresa, que guardava a senha.
    expect(contaDaSenhaSaiu({ antes: { email: A, emails: [A, C] }, depois: { email: A, emails: [A] }, comSenha: contas([[C, "c"]]) })).toBe(true)
    // Trocou os campos de lugar, as duas com senha: a conferida muda, mas nada saiu.
    const duas = contas([
      [A, "a"],
      [C, "c"],
    ])
    expect(contaDaSenhaSaiu({ antes: { email: A, emails: [A, C] }, depois: { email: C, emails: [C, A] }, comSenha: duas })).toBe(false)
    expect(senhaDeixaDeValer({ antes: { email: A, emails: [A, C] }, depois: { email: C, emails: [C, A] }, comSenha: duas })).toBe(true)
    // Sem senha antes, ou sem a consulta.
    expect(contaDaSenhaSaiu({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B] }, comSenha: new Map() })).toBe(false)
    expect(contaDaSenhaSaiu({ antes: { email: A, emails: [A] }, depois: { email: B, emails: [B] }, comSenha: null })).toBeNull()
  })

  test("mesmos e-mails que a entrada enxerga, na mesma ordem: sem consulta nem aviso", () => {
    expect(mesmosEmailsDaSenha({ email: A, emails: [A, C] }, { email: " a@X.com", emails: ["A@x.com", C] })).toBe(true)
    // Um e-mail que só existia num registro antigo saiu do cadastro.
    expect(mesmosEmailsDaSenha({ email: A, emails: [A, C] }, { email: A, emails: [A] })).toBe(false)
    expect(mesmosEmailsDaSenha({ email: A, emails: [A, B, C] }, { email: A, emails: [A, C, B] })).toBe(false)
    expect(mesmosEmailsDaSenha({ email: A, emails: [A] }, { email: B, emails: [B] })).toBe(false)
  })

  test("a consulta leva os e-mails de antes e de depois, sem repetir", () => {
    expect(emailsDaComparacao({ email: A, emails: [A, C] }, { email: B, emails: [B, C] })).toEqual([A, C, B])
  })

  test("a action só consulta quando os e-mails mudaram, e o botão da senha some na conta que saiu", () => {
    const acao = ler("src/app/portal/cadastro/actions.ts")
    expect(acao).toContain("if (!depois || !mesmosEmailsDaSenha(filiado, depois))")
    // Releitura que falhou = não sei: sem o aviso "senha".
    expect(acao).toMatch(/const perde = depois\s*\?/)
    expect(acao).toContain('else if (depois && contaDaSenhaSaiu({ antes: filiado, depois, comSenha })) aviso = "senha"')
    expect(ler("src/app/portal/cadastro/page.tsx")).toMatch(/\{contaForaDoCadastro\s*\?\s*"Você entrou pelo e-mail que saiu/)
  })
})

test.describe("aviso da troca do e-mail de acesso (item 4)", () => {
  test("só os avisos conhecidos valem", () => {
    expect(avisoDoEmail("email")).toBe("email")
    expect(avisoDoEmail("email-senha")).toBe("email-senha")
    expect(avisoDoEmail("senha")).toBe("senha")
    expect(avisoDoEmail("1")).toBeNull()
    expect(avisoDoEmail(["email"])).toBeNull()
  })

  test("o aviso com senha diz que a senha deixou de valer e como criar outra", () => {
    expect(TEXTO_AVISO_EMAIL["email-senha"]).toMatch(/Se você entrava com CPF e senha, essa senha deixa de valer/)
    expect(TEXTO_AVISO_EMAIL.email).not.toMatch(/senha/)
    expect(TEXTO_AVISO_EMAIL.senha).toMatch(/saiu do cadastro e deixa de valer/)
  })

  test("o aviso segue o caminho do primeiro acesso e não muda outros destinos", () => {
    const volta = voltarAoPrimeiroAcesso(hrefPrimeiroAcesso("/portal/eventos", "dados"))
    expect(volta).toBeTruthy()
    expect(comAvisoDoEmail(volta!, "email-senha")).toBe(
      "/portal/primeiro-acesso?next=%2Fportal%2Feventos&feito=dados&aviso=email-senha"
    )
    expect(comAvisoDoEmail("/portal/primeiro-acesso", "email")).toBe("/portal/primeiro-acesso?aviso=email")
    expect(comAvisoDoEmail("/portal/oposicao/x?feito=dados", "email")).toBe("/portal/oposicao/x?feito=dados")
  })
})

test.describe("cancelar inscrição com Eventos desabilitada (item 5)", () => {
  const base = {
    presencas: 0,
    inscricaoId: "i1",
    situacao: "confirmada",
    evento: { situacao: "publicado" },
    passado: false,
    inscrito: true,
  }

  test("a regra da página e do Início é a mesma", () => {
    expect(podeDesistirDe(base)).toBe(true)
    expect(inscricaoQueSeCancela(base)).toBe(true)
    expect(inscricaoQueSeCancela({ ...base, passado: true })).toBe(false)
    expect(inscricaoQueSeCancela({ ...base, presencas: 1 })).toBe(false)
    expect(inscricaoQueSeCancela({ ...base, situacao: "recusada" })).toBe(false)
    expect(inscricaoQueSeCancela({ ...base, evento: { situacao: "cancelado" } })).toBe(false)
    expect(inscricaoQueSeCancela({ ...base, inscricaoId: null })).toBe(false)
    expect(inscricaoQueSeCancela({ ...base, situacao: "lista_espera" })).toBe(true)
  })

  test("a página e o Início usam a regra comum", () => {
    expect(ler("src/app/portal/eventos/page.tsx")).toMatch(/lista\.filter\(inscricaoQueSeCancela\)/)
    expect(ler("src/components/portal/inicio/compromissos.tsx")).toMatch(/!comEventos && !inscricaoQueSeCancela\(e\)/)
  })

  test("o indisponível só diz que dá para cancelar logo abaixo quando algo ali se cancela", () => {
    expect(ler("src/app/portal/eventos/page.tsx")).toMatch(/aindaSeCancela=\{/)
    const hospedagem = ler("src/app/portal/hospedagem/page.tsx")
    expect(hospedagem).toMatch(/proximas\.some\(\(r\) => r\.podeCancelar\)/)
    expect(hospedagem).toMatch(/aindaSeCancela: algoSeCancela/)
  })

  test("Início com a Hospedagem desabilitada: nota conforme o prazo, e os pedidos em aberto", () => {
    const inicio = ler("src/components/portal/inicio/compromissos.tsx")
    expect(inicio).toMatch(/r\.podeCancelar \? NOTA_HOSPEDAGEM : NOTA_HOSPEDAGEM_QR/)
    expect(inicio).toMatch(/esperasQueSeCancelam\(/)
    expect(ler("src/app/portal/hospedagem/page.tsx")).toMatch(/esperasQueSeCancelam\(esperas, reservas, hoje\)/)
  })

  test("a lista que só cancela oferece a foto que o Início diz faltar", () => {
    const pagina = ler("src/app/portal/eventos/page.tsx")
    const lista = pagina.slice(pagina.indexOf("async function InscricoesQueSeCancelam"))
    expect(lista).toMatch(/e\.fotoObrigatoria && !e\.temFoto && e\.inscricaoToken/)
    expect(lista).toContain("falta enviar a foto</Badge>")
  })

  test("da página pública da inscrição, a volta chega à lista mesmo com Eventos desabilitada", () => {
    const pagina = ler("src/app/inscricao/[token]/page.tsx")
    expect(pagina).toContain('eventos === "so-a-inscricao"')
    expect(pagina).toContain("`/portal/eventos#inscricao-${insc.id}`")
    // "Sua inscrição também fica no portal" só com Eventos no ar.
    expect(pagina).toContain('{voltarAoPortal && eventos === "sim" ? (')
  })

  test("textos que acompanham o prazo e a quantidade", () => {
    const inicio = ler("src/components/portal/inicio/compromissos.tsx")
    expect(inicio).toContain("pedidos.length === 1 ? NOTA_HOSPEDAGEM_PEDIDOS : NOTA_HOSPEDAGEM_PEDIDOS_VARIOS")
    const reserva = ler("src/app/portal/hospedagem/reserva/[id]/page.tsx")
    expect(reserva).toMatch(/reserva\.podeCancelar\s*\?\s*"o QR Code e o cancelamento continuam aqui\."\s*:\s*"o QR Code continua aqui\."/)
  })
})

test.describe("pedido de desfiliação (itens 2, 3 e 6)", () => {
  test("o assunto do pedido vem do servidor e não depende da lista de assuntos", () => {
    expect(ler("src/app/portal/desfiliacao/actions.ts")).toMatch(/assuntoDoSistema: true/)
    expect(ler("src/lib/db/portal-atendimentos.ts")).toMatch(/!p\.assuntoDoSistema && !regras\.assuntos\.includes/)
  })

  test("acompanhar o pedido passa pelo primeiro acesso pendente", () => {
    expect(livreDoPrimeiroAcesso(`/portal/atendimento/abc?motivo=${MOTIVO_DESFILIACAO}`)).toBe(true)
    expect(ler("src/app/portal/desfiliacao/page.tsx")).toMatch(
      /\/portal\/atendimento\/\$\{pedidoAberto\.atendimentoId\}\?motivo=\$\{MOTIVO_DESFILIACAO\}/
    )
  })

  test("a desistência fora do prazo leva a Minha filiação, que abre antes do primeiro acesso", () => {
    const pagina = ler("src/app/desistir/[token]/page.tsx")
    expect(pagina).toMatch(/const MINHA_FILIACAO = "\/portal\/desfiliacao"/)
    expect(pagina).not.toMatch(/\/portal\/atendimento\?/)
    expect(livreDoPrimeiroAcesso("/portal/desfiliacao")).toBe(true)
  })
})
