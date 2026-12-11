import "server-only"

import type { AuthError, User } from "@supabase/supabase-js"

import { buscarFiliadoPorCpf, descreveErroAuth } from "@/lib/contas"
import { identidadeDaConta } from "@/lib/auth-identidade"
import { cpfConfiavel } from "@/lib/cpf"
import {
  type ContaComSenha,
  emailParaASenha,
  emailsParaASenha,
  MAX_EMAILS_SENHA,
  registroDaSenha,
  TIPOS_FORA_DO_PORTAL,
} from "@/lib/email-da-senha"
import { emailsDeEnvio } from "@/lib/email-cadastro"
import { mensagemDaRecusa } from "@/lib/entrada-senha-recusa"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import type { createClient } from "@/lib/supabase/server"

/**
 * Peças comuns às entradas por senha (painel, portal, hotel) — 06/11/2026.
 *
 * O caso que motivou: num aparelho novo, a pessoa via "Email ou senha
 * incorretos" e, ao recarregar a página, já estava dentro. A senha estava
 * certa: o primeiro envio abriu a sessão, e um segundo envio do mesmo
 * formulário (toque repetido enquanto o painel carregava) chegava com o token
 * do Turnstile já gasto — o Supabase recusava pelo captcha e a tela traduzia
 * QUALQUER recusa como senha errada (e ainda contava para o bloqueio).
 */

type Cliente = Awaited<ReturnType<typeof createClient>>

/**
 * A sessão aberta neste navegador, quando é da MESMA conta que está tentando
 * entrar. Aí o envio repetido segue para dentro, sem gastar outro token nem
 * pedir a senha ao Supabase de novo — quem tem a sessão já provou a senha.
 * Sem sessão, o getUser nem vai à rede.
 */
export async function sessaoDaMesmaConta(supabase: Cliente, email: string): Promise<User | null> {
  const { data } = await supabase.auth.getUser()
  const atual = data.user
  if (!atual?.email) return null
  return atual.email.trim().toLowerCase() === email.trim().toLowerCase() ? atual : null
}

/**
 * Recusa do Supabase que NÃO é senha errada: devolve a mensagem certa para a
 * tela (e registra o erro real no log). Devolve null quando é mesmo senha
 * errada — aí quem chama mostra o "incorretos" de sempre e conta a falha.
 * Captcha, limite de requisições e falha de rede não contam para o bloqueio.
 */
export function recusaQueNaoESenha(error: AuthError | null, onde: string): string | null {
  if (!error) return null
  const mensagem = mensagemDaRecusa(error)
  // O erro real vai para o log: é o que mostra, na Vercel, por que entrou "recusado".
  if (mensagem) console.error(`Entrada por senha recusada sem ser a senha (${onde}):`, descreveErroAuth(error))
  return mensagem
}

/** O teto da função auth_contas_com_senha (a lista maior volta vazia). */
const MAX_EMAILS_CONSULTA = 10

/**
 * Dos e-mails, os que têm conta de acesso com senha, pela função
 * auth_contas_com_senha (conta banida ou não confirmada não conta): o id da
 * conta e se é a conta em que ESTE CPF gravou a senha por último no tenant
 * (auth_senhas_portal). null quando não dá para saber (falha): aí quem chama
 * faz como antes. A função precisa estar com o tenant e o CPF
 * (20261211144037) — a migração vai ao banco antes deste código.
 */
export async function contasComSenha(emails: string[], cpf: string): Promise<Map<string, ContaComSenha> | null> {
  const lista = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_EMAILS_CONSULTA)
  if (lista.length === 0) return new Map()
  try {
    // .rpc do cliente admin vai pelo service role (src/lib/supabase/admin.ts);
    // a função só aceita o service role.
    const admin = await createAdminClient()
    const { data, error } = await admin.rpc("auth_contas_com_senha", {
      p_emails: lista,
      p_emp: await tenantAtual(),
      p_cpf: cpf,
    })
    if (error) {
      console.warn("[entrada/senha] contas com senha indisponível:", `${error.code ?? ""} ${mensagemErro(error)}`.trim())
      return null
    }
    const linhas = (data ?? []) as { email: string | null; auth_user_id: string | null; senha_do_cpf?: boolean | null }[]
    return new Map(
      linhas
        .filter((l) => l.email && l.auth_user_id)
        .map(
          (l) =>
            [
              String(l.email).trim().toLowerCase(),
              { id: String(l.auth_user_id), ultimaSenha: l.senha_do_cpf === true },
            ] as const
        )
    )
  } catch (e) {
    console.warn("[entrada/senha] contas com senha falhou:", e instanceof Error ? e.message : e)
    return null
  }
}

/**
 * O e-mail da conta em que a entrada do portal confere a senha do filiado
 * (regra em lib/email-da-senha.ts). Com um e-mail só no cadastro, nem
 * consulta: é ele. Uma leitura só — quem chama já iguala o tempo das recusas.
 */
export async function emailDaSenhaDoFiliado(f: {
  cpf: string
  email: string | null
  emails: string[]
}): Promise<string | null> {
  const emails = emailsParaASenha(f.email, f.emails, MAX_EMAILS_SENHA)
  if (emails.length <= 1) return f.email
  const comSenha = await contasComSenha(emails, f.cpf)
  return emailParaASenha({ emails, principal: f.email, comSenha })
}

/**
 * Os CPFs (válidos, só dígitos) cujo cadastro no tenant tem este e-mail, pela
 * régua do envio do código (lib/email-cadastro.ts) — a mesma com que a
 * entrada monta os e-mails do CPF (buscarFiliadoPorCpf). A função
 * auth_cadastros_do_email acha as fichas pelo "esqueleto" do e-mail (só
 * letras, números e @), que a correção de digitação não muda; a conferência
 * exata é aqui. null: não deu para ler.
 */
async function cpfsDoEmail(email: string): Promise<Set<string> | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("auth_cadastros_do_email", {
    p_emp: await tenantAtual(),
    p_email: email,
  })
  if (error) {
    console.warn("[entrada/senha] cadastros do e-mail indisponíveis:", `${error.code ?? ""} ${mensagemErro(error)}`.trim())
    return null
  }
  const linhas = (data ?? []) as { cpf: string | null; email_pessoal: string | null; email_corporativo: string | null }[]
  return new Set(
    linhas
      .filter((f) => emailsDeEnvio([f.email_pessoal, f.email_corporativo]).includes(email))
      .map((f) => cpfConfiavel(f.cpf))
      .filter((c): c is string => !!c)
  )
}

/** A conta deste e-mail está entre as que a entrada por CPF considera para o CPF? */
async function entradaConsidera(cpf: string, email: string): Promise<boolean> {
  const filiado = await buscarFiliadoPorCpf(cpf)
  return !!filiado && emailsParaASenha(filiado.email, filiado.emails, MAX_EMAILS_SENHA).includes(email)
}

/**
 * Depois de gravar a senha (/definir-senha e /acesso/senha, as duas telas
 * que gravam senha), guarda esta conta como a da última senha do CPF no
 * tenant: a entrada por CPF passa a conferir ESTA conta (regra em
 * lib/email-da-senha.ts) — também quando ela veio do "Esqueci minha senha"
 * pelo código de outro e-mail e o de sempre ainda guarda uma senha antiga.
 * Quando grava e quando devolve os CPFs à regra de antes: registroDaSenha
 * (função pura, com os casos de e-mail dividido e de conta de fora do
 * portal). Só mexe no CPF cuja entrada enxerga esta conta: gravar uma conta
 * que a entrada ignora apagaria o registro que vale. Nunca falha quem chama:
 * sem o registro, vale a regra de antes.
 */
export async function registrarSenhaGravada(user: Pick<User, "id" | "email" | "user_metadata">): Promise<void> {
  try {
    const email = user.email?.trim().toLowerCase()
    if (!email) return
    const identidade = await identidadeDaConta(user.id)
    const tipoDaConta = typeof user.user_metadata?.tipo === "string" ? user.user_metadata.tipo : null
    // Conta do painel ou do hotel: nem consulta os cadastros.
    if (identidade?.tipo !== "filiado" && tipoDaConta && TIPOS_FORA_DO_PORTAL.has(tipoDaConta)) return
    const acao = registroDaSenha({
      identidade: identidade ? { tipo: identidade.tipo, cpf: identidade.cpf } : null,
      tipoDaConta,
      cpfsDoEmail: await cpfsDoEmail(email),
    })
    if (!acao) return
    const admin = await createAdminClient()
    const emp = await tenantAtual()
    // Tabela sem policy: a escrita vai pelo service role (admin.ts); só a
    // função auth_contas_com_senha lê.
    if ("gravar" in acao) {
      if (!(await entradaConsidera(acao.gravar, email))) return
      const { error } = await admin
        .from("auth_senhas_portal")
        .upsert(
          { emp_proprietaria_id: emp, cpf: acao.gravar, auth_user_id: user.id, gravada_em: new Date().toISOString() },
          { onConflict: "emp_proprietaria_id,cpf" }
        )
      if (error) console.warn("[entrada/senha] conta da última senha não gravada:", mensagemErro(error))
      return
    }
    const limpar: string[] = []
    for (const cpf of acao.limpar) if (await entradaConsidera(cpf, email)) limpar.push(cpf)
    if (limpar.length === 0) return
    const { error } = await admin.from("auth_senhas_portal").delete().eq("emp_proprietaria_id", emp).in("cpf", limpar)
    if (error) console.warn("[entrada/senha] conta da última senha não apagada:", mensagemErro(error))
  } catch (e) {
    console.warn("[entrada/senha] conta da última senha falhou:", e instanceof Error ? e.message : e)
  }
}
