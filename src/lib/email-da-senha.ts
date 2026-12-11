/**
 * Em qual conta a entrada por CPF e senha do portal confere a senha (11/12/2026).
 *
 * Cada e-mail do cadastro é uma conta de acesso própria, e o código de acesso
 * vai para até três deles. Quem entra pelo código do e-mail da empresa e cria
 * a senha grava a senha na conta DESSE e-mail — mas a entrada por CPF tentava
 * sempre o primeiro e-mail do cadastro: "CPF ou senha incorretos", e a falha
 * ainda contava para o bloqueio. Só dá para tentar UMA conta por envio (o
 * token do captcha é de uso único), então a escolha vem antes:
 *
 *  1. sem saber quais contas têm senha (consulta indisponível): o e-mail de
 *     sempre — o comportamento de antes;
 *  2. o e-mail de sempre tem senha: ele. Toda entrada que funcionava antes
 *     continua igual — a régua nunca fica pior que a antiga;
 *  3. senão, a única outra conta com senha; com mais de uma, a primeira na
 *     ordem do cadastro;
 *  4. nenhuma com senha: o de sempre (a senha não confere, como antes).
 *
 * O vínculo do CPF (auth_identidades) NÃO entra na escolha: ele vai para a
 * última conta que provou o cadastro — também pelo código, sem senha nenhuma
 * —, então não diz onde está a senha que a pessoa usa. Fica sem resposta o
 * caso de senha antiga no e-mail de sempre e senha nova no outro: aí vale a
 * do de sempre, como antes (resolver pediria guardar qual conta recebeu a
 * senha do portal por último).
 *
 * Função pura (o teste de unidade cobre os casos); quem consulta o banco é
 * emailDaSenhaDoFiliado, em lib/entrada-senha.ts.
 */
export function emailParaASenha(p: {
  /** Os e-mails do cadastro, na ordem (régua de lib/email-cadastro.ts). */
  emails: readonly string[]
  /** O e-mail de acesso de sempre (o primeiro do cadastro). */
  principal: string | null
  /** Dos e-mails, os que têm conta com senha: e-mail (minúsculo) → id da conta. `null`: não deu para saber. */
  comSenha: ReadonlyMap<string, string> | null
}): string | null {
  if (!p.comSenha) return p.principal
  const comSenha = p.comSenha
  const principal = p.principal?.trim().toLowerCase() ?? null
  if (principal && comSenha.has(principal)) return principal
  const outra = [...new Set(p.emails.map((e) => e.trim().toLowerCase()))].find((e) => comSenha.has(e))
  return outra ?? p.principal
}

/**
 * Os e-mails cujas contas a entrada por senha considera: o de sempre (sempre
 * incluído — ele pode vir de um registro que não está entre os primeiros da
 * lista) e os que recebem o código, sem repetir.
 */
export function emailsParaASenha(principal: string | null, emails: readonly string[], maximo: number): string[] {
  const lista = [principal, ...emails.slice(0, maximo)]
    .filter((e): e is string => !!e)
    .map((e) => e.trim().toLowerCase())
  return [...new Set(lista)]
}

/** Até quantos e-mails do cadastro (além do de sempre) a entrada por senha considera: os que recebem o código. */
export const MAX_EMAILS_SENHA = 3

type CadastroDosEmails = { email: string | null; emails: readonly string[] }

/** A conta em que a entrada por CPF confere a senha deste cadastro (as duas funções acima juntas). */
export function contaDaSenha(c: CadastroDosEmails, comSenha: ReadonlyMap<string, string> | null): string | null {
  const escolhido = emailParaASenha({
    emails: emailsParaASenha(c.email, c.emails, MAX_EMAILS_SENHA),
    principal: c.email,
    comSenha,
  })
  return escolhido?.trim().toLowerCase() ?? null
}

/**
 * Meu cadastro mexeu nos e-mails: a senha com que a pessoa entrava por CPF
 * deixa de valer? Sim quando a conta conferida ANTES tinha senha e a conferida
 * DEPOIS é outra — a senha mora na conta de cada e-mail. null: não dá para
 * saber (consulta indisponível). Cobre a troca do e-mail de acesso e também
 * tirar do cadastro o e-mail (secundário) que guardava a senha.
 */
export function senhaDeixaDeValer(p: {
  antes: CadastroDosEmails
  depois: CadastroDosEmails
  comSenha: ReadonlyMap<string, string> | null
}): boolean | null {
  if (!p.comSenha) return null
  const antes = contaDaSenha(p.antes, p.comSenha)
  if (!antes || !p.comSenha.has(antes)) return false
  return contaDaSenha(p.depois, p.comSenha) !== antes
}

/**
 * Para o aviso "senha" (sem troca do e-mail de acesso), cujo texto diz que o
 * e-mail da senha SAIU do cadastro: a conta conferida antes tinha senha e o
 * e-mail dela não está mais entre os que a entrada enxerga. Só trocar os
 * campos de lugar (o e-mail continua no cadastro) não dá esse aviso. null:
 * não dá para saber.
 */
export function contaDaSenhaSaiu(p: {
  antes: CadastroDosEmails
  depois: CadastroDosEmails
  comSenha: ReadonlyMap<string, string> | null
}): boolean | null {
  if (!p.comSenha) return null
  const antes = contaDaSenha(p.antes, p.comSenha)
  if (!antes || !p.comSenha.has(antes)) return false
  return !emailsParaASenha(p.depois.email, p.depois.emails, MAX_EMAILS_SENHA).includes(antes)
}

/** Os e-mails a consultar para senhaDeixaDeValer (os de antes e os de depois). */
export function emailsDaComparacao(antes: CadastroDosEmails, depois: CadastroDosEmails): string[] {
  return [
    ...new Set([
      ...emailsParaASenha(antes.email, antes.emails, MAX_EMAILS_SENHA),
      ...emailsParaASenha(depois.email, depois.emails, MAX_EMAILS_SENHA),
    ]),
  ]
}

/**
 * A sessão já aberta vale pela entrada com CPF e senha (envio repetido), sem
 * conferir a senha de novo? Só quando a conta é, sem dúvida, deste cadastro:
 *  - o e-mail da sessão é o de sempre do cadastro (a regra de antes); ou
 *  - é outro e-mail do cadastro e a conta JÁ está vinculada a este CPF.
 * Fora disso, segue pela senha, com captcha: um e-mail dividido com outro
 * cadastro (o corporativo de um, pessoal de outro) não pode tomar o lugar da
 * senha — o vínculo recusaria e ainda encerraria a sessão de quem a abriu —,
 * e a conta sem vínculo levaria o CPF sem senha nenhuma.
 */
export function sessaoValeParaOCpf(p: {
  emailDaSessao: string | null | undefined
  principal: string | null
  emails: readonly string[]
  /** O CPF a que a conta da sessão está vinculada (null: sem vínculo ou não consultado). */
  cpfDaConta: string | null
  cpf: string
}): boolean {
  const sessao = p.emailDaSessao?.trim().toLowerCase()
  if (!sessao) return false
  if (sessao === p.principal?.trim().toLowerCase()) return true
  const doCadastro = p.emails.some((e) => e.trim().toLowerCase() === sessao)
  return doCadastro && p.cpfDaConta === p.cpf
}

/**
 * Os e-mails que a entrada por CPF enxerga ficaram iguais (o de sempre e os
 * outros, na mesma ordem)? Então a conta escolhida não muda e não há aviso.
 */
export function mesmosEmailsDaSenha(antes: CadastroDosEmails, depois: CadastroDosEmails): boolean {
  const a = emailsParaASenha(antes.email, antes.emails, MAX_EMAILS_SENHA)
  const b = emailsParaASenha(depois.email, depois.emails, MAX_EMAILS_SENHA)
  return a.length === b.length && a.every((e, i) => e === b[i])
}
