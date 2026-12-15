/**
 * Regras do Meu cadastro, iguais no navegador e no servidor (achados A70 e
 * A25 da avaliação de 11/10/2026). O formulário confere antes de enviar, para
 * a pessoa ver o erro junto do campo sem esperar a volta; a action confere de
 * novo, porque o que vem do formulário não é confiável.
 *
 * Sem "use server" de propósito: as constantes e funções puras daqui servem
 * aos dois lados.
 */

import { digitosDoCep } from "@/lib/cep"
import { corrigirEmailObvio } from "@/lib/email-cadastro"

/** Campos de texto que o próprio filiado altera (contato e endereço). */
export const CAMPOS_TEXTO = [
  "email_pessoal",
  "email_corporativo",
  "telefone_1",
  "telefone_2",
  "endereco_cep",
  "endereco_logradouro",
  "endereco_numero",
  "endereco_complemento",
  "endereco_bairro",
  "endereco_cidade",
  "endereco_estado",
] as const

export type CampoCadastro = (typeof CAMPOS_TEXTO)[number]

/**
 * Os grupos que a entidade libera ou trava (Filiados › Área do associado ›
 * Meu cadastro › "O que o associado pode alterar"; as chaves são os itens da
 * opção `campos_editaveis`). O que fica travado aparece só para consulta, e a
 * action não grava — mantém o valor do cadastro.
 */
export const GRUPOS_CADASTRO = {
  email_pessoal: ["email_pessoal"],
  email_corporativo: ["email_corporativo"],
  telefones: ["telefone_1", "telefone_2"],
  endereco: [
    "endereco_cep",
    "endereco_logradouro",
    "endereco_numero",
    "endereco_complemento",
    "endereco_bairro",
    "endereco_cidade",
    "endereco_estado",
  ],
} as const satisfies Record<string, readonly CampoCadastro[]>

/** Os campos liberados pelos grupos escolhidos (grupo desconhecido é ignorado). */
export function camposEditaveis(grupos: readonly string[]): Set<CampoCadastro> {
  const campos = new Set<CampoCadastro>()
  for (const [grupo, lista] of Object.entries(GRUPOS_CADASTRO)) {
    if (grupos.includes(grupo)) for (const c of lista) campos.add(c)
  }
  return campos
}

/**
 * Tamanho máximo de cada campo (o banco aceita mais; isto é só bom senso).
 * Folgado o bastante para o que veio do cadastro antigo (em 11/10/2026 o
 * maior complemento tinha 131 caracteres e o maior telefone, 30) — ninguém
 * fica impedido de salvar por um valor que já estava lá.
 */
export const LIMITE_CAMPO: Record<CampoCadastro, number> = {
  email_pessoal: 254,
  email_corporativo: 254,
  telefone_1: 40,
  telefone_2: 40,
  endereco_cep: 20,
  endereco_logradouro: 300,
  endereco_numero: 30,
  endereco_complemento: 300,
  endereco_bairro: 150,
  endereco_cidade: 150,
  endereco_estado: 40,
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function soDigitos(valor: string): string {
  return valor.replace(/\D/g, "")
}

/** E-mail comparável: sem espaços nas pontas e em minúsculas. */
export function normalizarEmail(valor: string | null | undefined): string | null {
  const v = (valor ?? "").trim().toLowerCase()
  return v === "" ? null : v
}

/**
 * E-mail comparável pela régua do login (lib/email-cadastro.ts): erro óbvio
 * de digitação corrigido ("hotmail..com", "gmail.com.", "gmail.com;"); sem
 * conserto, só sem espaços nas pontas e em minúsculas. O e-mail de acesso
 * (filiado.email) já chega corrigido pela régua; comparado com o valor cru da
 * ficha, o salvar enxergava uma troca que ninguém pediu e mandava o código
 * para o endereço errado.
 */
export function emailComparavel(valor: string | null | undefined): string | null {
  return corrigirEmailObvio(valor) ?? normalizarEmail(valor)
}

/**
 * O e-mail que o Meu cadastro grava: a forma corrigida quando o erro de
 * digitação é óbvio (a mesma que o login e o envio do código já usam); fora
 * isso, o que a pessoa digitou, sem mexer nas maiúsculas.
 */
export function emailParaGravar(valor: string): string {
  const corrigido = corrigirEmailObvio(valor)
  return corrigido && corrigido !== valor.trim().toLowerCase() ? corrigido : valor
}

/**
 * Telefone opcional; preenchido, tem DDD + número (10 ou 11 dígitos), como
 * nos contatos de emergência. Cadastros migrados têm muito número sem DDD —
 * a mensagem diz o que falta, porque a pessoa vai precisar corrigir para
 * salvar qualquer outra coisa.
 */
export function erroTelefone(rotulo: string, valor: string): string | null {
  const d = soDigitos(valor)
  if (d === "") return null
  if (d.length < 10) {
    return `${rotulo} está incompleto — informe com DDD, ex.: (22) 99999-9999.`
  }
  if (d.length > 11) {
    return `${rotulo} tem dígitos demais — informe um número só, com DDD, ex.: (22) 99999-9999.`
  }
  if (d.startsWith("0")) {
    return `Informe o DDD de ${rotulo.toLowerCase()} sem o zero na frente, ex.: (22) 99999-9999.`
  }
  return null
}

/** CEP opcional; preenchido, tem 8 dígitos. */
export function erroCep(valor: string): string | null {
  const d = digitosDoCep(valor)
  if (d === "" || d.length === 8) return null
  return "O CEP tem 8 números — confira, ex.: 28.000-000."
}

export function erroEmail(rotulo: string, valor: string): string | null {
  const v = valor.trim()
  if (v === "") return null
  if (v.length > LIMITE_CAMPO.email_pessoal || !EMAIL.test(v)) {
    return `${rotulo} não parece um endereço válido — confira, ex.: nome@exemplo.com.br.`
  }
  return null
}

/**
 * O e-mail de acesso é o que o login usa: o pessoal, e na falta dele o
 * corporativo (buscarFiliadoPorCpf em lib/contas.ts). É também para ele que
 * vão o código de acesso, o link de votação e os avisos. Pela régua do login
 * (emailComparavel): "fulano@hotmail..com" vale como "fulano@hotmail.com".
 */
export function emailDeAcesso(pessoal: string | null | undefined, corporativo: string | null | undefined): string | null {
  return emailComparavel(pessoal) ?? emailComparavel(corporativo)
}

export type TrocaDeAcesso = {
  /** O e-mail de acesso de hoje. */
  atual: string
  /** O que passaria a ser o e-mail de acesso. */
  novo: string | null
  /** O campo a marcar: o que traz o novo endereço ou o que perdeu o atual. */
  campo: "email_pessoal" | "email_corporativo"
}

/**
 * Detecta quando o salvamento TROCA o e-mail de acesso. A troca é feita aqui
 * mesmo, mas só com o código enviado ao endereço novo (a action confere): o
 * login procura a conta pelo e-mail do cadastro, e um endereço errado gravado
 * sem conferência trancaria a pessoa do lado de fora. Voltar ao e-mail da
 * própria conta de acesso (`emailConta`) não é troca — conserta o login.
 *
 * Cadastro sem e-mail nenhum de quem está logado (a secretaria apagou depois
 * do vínculo): o e-mail de acesso passa a ser o da conta.
 *
 * Tudo comparado pela régua do login (emailComparavel): o e-mail salvo com
 * erro óbvio de digitação não conta como troca, e numa troca de verdade o
 * `novo` já sai corrigido — o código vai para o endereço que será gravado.
 */
export function trocaDoEmailDeAcesso(p: {
  atual: string | null | undefined
  emailConta?: string | null
  /** Valores do formulário. */
  pessoal: string
  corporativo: string
  /** O e-mail de acesso de hoje estava no campo pessoal? */
  atualNoPessoal: boolean
}): TrocaDeAcesso | null {
  const conta = emailComparavel(p.emailConta)
  const atual = emailComparavel(p.atual) ?? conta
  if (!atual) return null
  const novo = emailDeAcesso(p.pessoal, p.corporativo)
  if (novo === atual) return null
  if (novo && novo === conta) return null
  return {
    atual,
    novo,
    campo: normalizarEmail(p.pessoal) || p.atualNoPessoal ? "email_pessoal" : "email_corporativo",
  }
}

/**
 * Mensagem da troca do e-mail de acesso — a mesma no formulário e na action.
 * Com um e-mail novo, a troca vale depois do código enviado a ele (revisão da
 * Filiação, item 34); ficar sem e-mail de acesso continua recusado.
 */
export function mensagemTrocaDeAcesso(troca: TrocaDeAcesso): string {
  if (!troca.novo) {
    return `Assim o seu e-mail de acesso deixaria de ser ${troca.atual} e você ficaria sem e-mail para entrar. Mantenha um e-mail de acesso.`
  }
  return `O seu e-mail de acesso vai passar de ${troca.atual} para ${troca.novo}. Ao salvar, enviamos um código para ${troca.novo}: digite-o aqui para confirmar a troca.`
}

/**
 * O associado troca o e-mail de acesso pelo próprio formulário (com o código
 * enviado ao endereço novo)? Sim com o e-mail pessoal livre — é ele que passa
 * na frente —, ou com o corporativo livre e o pessoal vazio. Em pausa, com os
 * dois travados ou com o pessoal travado e preenchido, não: aí a dica manda à
 * secretaria.
 */
export function trocaPeloPortal(p: {
  pausado: boolean
  pessoalLivre: boolean
  corporativoLivre: boolean
  /** O e-mail pessoal gravado (o travado fica como está). */
  pessoalSalvo: string | null | undefined
}): boolean {
  if (p.pausado) return false
  return p.pessoalLivre || (p.corporativoLivre && !(p.pessoalSalvo ?? "").trim())
}

export const ERRO_SEM_EMAIL =
  "Informe ao menos um e-mail: é por ele que chegam o código de acesso, o link de votação e os avisos."
