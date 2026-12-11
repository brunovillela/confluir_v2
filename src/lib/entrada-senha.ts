import "server-only"

import type { AuthError, User } from "@supabase/supabase-js"

import { descreveErroAuth } from "@/lib/contas"
import { emailParaASenha, emailsParaASenha, MAX_EMAILS_SENHA } from "@/lib/email-da-senha"
import { mensagemDaRecusa } from "@/lib/entrada-senha-recusa"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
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
 * Dos e-mails, os que têm conta de acesso com senha (e-mail → id da conta),
 * pela função auth_contas_com_senha (conta banida não conta). null quando não
 * dá para saber (função ainda não aplicada no banco, falha): aí quem chama
 * faz como antes.
 */
export async function contasComSenha(emails: string[]): Promise<Map<string, string> | null> {
  const lista = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))].slice(0, MAX_EMAILS_CONSULTA)
  if (lista.length === 0) return new Map()
  try {
    // .rpc do cliente admin vai pelo service role (src/lib/supabase/admin.ts);
    // a função só aceita o service role.
    const admin = await createAdminClient()
    const { data, error } = await admin.rpc("auth_contas_com_senha", { p_emails: lista })
    if (error) {
      console.warn("[entrada/senha] contas com senha indisponível:", `${error.code ?? ""} ${mensagemErro(error)}`.trim())
      return null
    }
    const linhas = (data ?? []) as { email: string | null; auth_user_id: string | null }[]
    return new Map(
      linhas
        .filter((l) => l.email && l.auth_user_id)
        .map((l) => [String(l.email).trim().toLowerCase(), String(l.auth_user_id)] as const)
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
export async function emailDaSenhaDoFiliado(f: { email: string | null; emails: string[] }): Promise<string | null> {
  const emails = emailsParaASenha(f.email, f.emails, MAX_EMAILS_SENHA)
  if (emails.length <= 1) return f.email
  const comSenha = await contasComSenha(emails)
  return emailParaASenha({ emails, principal: f.email, comSenha })
}
