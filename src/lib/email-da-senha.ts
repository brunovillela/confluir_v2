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
 *  2. a conta em que ESTE CPF gravou a senha por último (o servidor guarda
 *     uma por CPF no tenant: registrarSenhaGravada, em lib/entrada-senha.ts,
 *     chamada pelas duas telas que gravam senha). É a senha que a pessoa
 *     acabou de escolher — inclusive pelo "Esqueci minha senha" com o código
 *     de outro e-mail, quando o de sempre ainda guarda uma senha antiga. Só
 *     vale se a conta ainda tem senha e o e-mail dela ainda está entre os
 *     considerados (emailsParaASenha);
 *  3. sem ela: o e-mail de sempre, se tem senha. Até alguém gravar uma senha
 *     depois desta mudança, toda entrada que funcionava antes continua igual;
 *  4. senão, a única outra conta com senha; com mais de uma, a primeira na
 *     ordem do cadastro;
 *  5. nenhuma com senha: o de sempre (a senha não confere, como antes).
 *
 * A marca é do CPF, não da conta: um e-mail dividido com outro cadastro não
 * leva a entrada de um para a conta do outro. E o vínculo do CPF
 * (auth_identidades) NÃO escolhe a conta: ele vai para a última conta que
 * provou o cadastro — também pelo código, sem senha nenhuma —, então não diz
 * onde está a senha que a pessoa usa.
 *
 * Funções puras (o teste de unidade cobre os casos); quem consulta o banco é
 * emailDaSenhaDoFiliado, em lib/entrada-senha.ts.
 */
export function emailParaASenha(p: {
  /** Os e-mails do cadastro, na ordem (régua de lib/email-cadastro.ts). */
  emails: readonly string[]
  /** O e-mail de acesso de sempre (o primeiro do cadastro). */
  principal: string | null
  /** Dos e-mails, os que têm conta com senha (chave: e-mail em minúsculas). `null`: não deu para saber. */
  comSenha: ContasComSenha | null
}): string | null {
  if (!p.comSenha) return p.principal
  const comSenha = p.comSenha
  const principal = p.principal?.trim().toLowerCase() ?? null
  const lista = [...new Set([principal, ...p.emails.map((e) => e.trim().toLowerCase())])].filter(
    (e): e is string => !!e
  )
  const daUltimaSenha = lista.find((e) => comSenha.get(e)?.ultimaSenha)
  if (daUltimaSenha) return daUltimaSenha
  if (principal && comSenha.has(principal)) return principal
  const outra = lista.find((e) => comSenha.has(e))
  return outra ?? p.principal
}

/** Uma conta com senha entre os e-mails do cadastro. */
export type ContaComSenha = {
  /** Id da conta de acesso. */
  id: string
  /** É a conta em que este CPF gravou a senha por último. */
  ultimaSenha: boolean
}

/** Contas com senha, por e-mail (minúsculo). */
export type ContasComSenha = ReadonlyMap<string, ContaComSenha>

/** O que fazer com a conta da última senha depois que uma conta gravou senha. */
export type RegistroDaSenha =
  | { gravar: string }
  | { limpar: string[] }
  | null

/**
 * Contas de fora do portal (user_metadata.tipo na criação): painel, hotel,
 * apuração e mesário. A senha delas não mexe na entrada do portal.
 */
export const TIPOS_FORA_DO_PORTAL: ReadonlySet<string> = new Set(["funcionario", "hotel", "apurador", "mesario"])

/** Contas que o portal cria (o código de acesso e a oposição). */
const TIPOS_DO_PORTAL: ReadonlySet<string> = new Set(["filiado", "nao_filiado"])

/**
 * Uma conta acabou de gravar senha: de que CPF ela passa a ser a conta da
 * última senha? A conta é de quem provou o cadastro, mas o e-mail pode ser
 * dividido e a conta pode não ser do portal — então só grava quando não há
 * dúvida, e quando há, devolve os CPFs à regra de antes:
 *  - conta de fora do portal (painel, hotel, apuração, mesário) sem vínculo
 *    de filiado: nada — a senha do painel não mexe na entrada do portal;
 *  - não deu para ler os cadastros do e-mail, ou o e-mail não está em
 *    cadastro nenhum (saiu dele): nada (fica o registro que vale);
 *  - e-mail de UM cadastro e a conta é do portal e dele (vínculo de filiado
 *    desse CPF, ou criada pelo portal sem vínculo de outro CPF): grava;
 *  - e-mail de mais de um cadastro, cadastro de outro CPF que não o do
 *    vínculo, ou conta que não se sabe se é do portal (antiga, sem tipo, de
 *    eleitor): não dá para dizer que a senha nova é a do portal deste CPF —
 *    mas ela mudou numa conta que a entrada pode conferir, então os CPFs do
 *    e-mail perdem o registro e voltam à regra de antes.
 * Quem chama ainda confere que o e-mail está entre os que a entrada considera
 * para cada CPF (emailsParaASenha). Função pura; quem lê e grava é
 * registrarSenhaGravada (lib/entrada-senha.ts).
 */
export function registroDaSenha(p: {
  /** O vínculo da conta no tenant (lib/auth-identidade.ts); null: sem vínculo. */
  identidade: { tipo: "filiado" | "nao_filiado"; cpf: string } | null
  /** user_metadata.tipo da conta (gravado na criação); null: sem tipo. */
  tipoDaConta: string | null
  /** Os CPFs (só dígitos, válidos) cujo cadastro tem o e-mail da conta; null: não deu para ler. */
  cpfsDoEmail: ReadonlySet<string> | null
}): RegistroDaSenha {
  const vinculoDeFiliado = p.identidade?.tipo === "filiado"
  if (!vinculoDeFiliado && p.tipoDaConta && TIPOS_FORA_DO_PORTAL.has(p.tipoDaConta)) return null
  if (!p.cpfsDoEmail || p.cpfsDoEmail.size === 0) return null
  const cpfs = [...p.cpfsDoEmail]
  if (cpfs.length > 1) return { limpar: cpfs }
  const [unico] = cpfs
  // O vínculo (de filiado ou não) aponta outro CPF: a conta não é deste cadastro.
  if (p.identidade && p.identidade.cpf !== unico) return { limpar: cpfs }
  const doPortal = vinculoDeFiliado || (!!p.tipoDaConta && TIPOS_DO_PORTAL.has(p.tipoDaConta))
  return doPortal ? { gravar: unico } : { limpar: cpfs }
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
export function contaDaSenha(c: CadastroDosEmails, comSenha: ContasComSenha | null): string | null {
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
  comSenha: ContasComSenha | null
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
  comSenha: ContasComSenha | null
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
