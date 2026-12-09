"use server"

import { tenantAtual } from "@/lib/tenant"

import { redirect } from "next/navigation"

import { descreveErroAuth, type EstadoForm } from "@/lib/contas"
import { origemAtual } from "@/lib/tenant-url"
import { PERMISSOES_USUARIO_FK } from "@/lib/permissoes"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { bloqueioAtivo, chaveDeLogin, limparFalhasLogin, registrarFalhaLogin } from "@/lib/login-bloqueio"
import { fatorVerificado, ROTA_VERIFICACAO } from "@/lib/mfa"
import { exigirHumano, exigirTokenPresente, tokenHumano } from "@/lib/turnstile"
import { escaparLike } from "@/lib/texto"
import { recusaQueNaoESenha, sessaoDaMesmaConta } from "@/lib/entrada-senha"

/** Porta 1 — funcionários internos: email + senha. */
export async function loginFuncionario(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  const senha = String(formData.get("senha") ?? "")
  const next = String(formData.get("next") ?? "")

  if (!email || !senha) {
    return { erro: "Informe email e senha." }
  }

  const supabase = await createClient()
  // Envio repetido depois de a sessão já ter aberto (ver lib/entrada-senha.ts):
  // segue para dentro em vez de recusar com o token do Turnstile já gasto.
  let user = await sessaoDaMesmaConta(supabase, email)
  if (!user) {
    // O Supabase confere o token no signInWithPassword: aqui só a presença.
    const erroHumano = exigirTokenPresente(formData)
    if (erroHumano) return { erro: erroHumano }
    const chave = chaveDeLogin("senha", email)
    const bloqueio = await bloqueioAtivo(chave)
    if (bloqueio) return { erro: bloqueio }

    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password: senha,
      options: { captchaToken: tokenHumano(formData) },
    })
    if (error || !data.user) {
      const outroMotivo = recusaQueNaoESenha(error, "painel")
      if (outroMotivo) return { erro: outroMotivo }
      await registrarFalhaLogin(chave)
      return { erro: "Email ou senha incorretos. Ainda não criou a sua senha, ou não lembra dela? Use “Esqueci minha senha” para receber o link." }
    }
    await limparFalhasLogin(chave)
    user = data.user
  }

  // Conta autenticada precisa estar vinculada a um funcionário ativo do tenant.
  // As saídas abaixo encerram só a sessão DESTE navegador (scope local): o
  // padrão do signOut é global e derrubava a pessoa nos outros aparelhos.
  const admin = await createAdminClient()
  const { data: usuario } = await admin
    .from("usuarios")
    .select("id, inativo, deletado")
    .eq("auth_user_id", user.id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()

  if (!usuario) {
    await supabase.auth.signOut({ scope: "local" })
    return {
      erro: "Esta conta não está vinculada a um funcionário. Filiados devem usar o Portal do Associado.",
    }
  }
  if (usuario.inativo === true || usuario.deletado === true) {
    await supabase.auth.signOut({ scope: "local" })
    return { erro: "Este cadastro está inativo. Fale com a administração." }
  }

  // `usuarios` contém todas as contas migradas do Bubble — funcionário do
  // sistema é quem tem registro em `permissoes`.
  const { data: permissao } = await admin
    .from("permissoes")
    .select("id")
    .eq(PERMISSOES_USUARIO_FK, usuario.id)
    .maybeSingle()

  if (!permissao) {
    await supabase.auth.signOut({ scope: "local" })
    return {
      erro: "Sua conta não possui perfil de acesso ao painel. Filiados devem usar o Portal do Associado.",
    }
  }

  const destino = next.startsWith("/painel") ? next : "/painel"
  // Conta com aplicativo autenticador: a senha é só a primeira etapa.
  if (fatorVerificado(user)) {
    redirect(`${ROTA_VERIFICACAO}?next=${encodeURIComponent(destino)}`)
  }
  redirect(destino)
}

/**
 * Primeiro acesso — o funcionário já existe em `usuarios` (dados migrados),
 * mas ainda não tem conta no Supabase Auth. Envia convite por email; o
 * clique leva a /definir-senha.
 */
export async function solicitarPrimeiroAcesso(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  if (!email) return { erro: "Informe seu email." }
  const erroHumano = await exigirHumano(formData)
  if (erroHumano) return { erro: erroHumano }

  // Resposta genérica para não revelar quais emails existem no cadastro. Ela
  // já traz a orientação de quem JÁ ativou a conta, porque responder isso só
  // a esses casos entregava quais e-mails são de funcionário.
  const respostaGenerica = {
    ok: "Se o email estiver cadastrado e ainda não ativado, você receberá um convite. Se a conta já foi ativada, use “Esqueci minha senha” na tela de login.",
  }

  const admin = await createAdminClient()
  const { data: usuario } = await admin
    .from("usuarios")
    .select("id, auth_user_id, inativo, deletado, nome_completo")
    .ilike("email", escaparLike(email))
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()

  if (!usuario || usuario.inativo === true || usuario.deletado === true) {
    return respostaGenerica
  }

  // Só funcionários do sistema (com registro em `permissoes`) recebem convite.
  const { data: permissao } = await admin
    .from("permissoes")
    .select("id")
    .eq(PERMISSOES_USUARIO_FK, usuario.id)
    .maybeSingle()
  if (!permissao) return respostaGenerica

  if (usuario.auth_user_id) return respostaGenerica

  const { enviarConvitePrimeiroAcesso } = await import("@/lib/codigo-acesso")
  const { usuarioId, erro } = await enviarConvitePrimeiroAcesso({
    email,
    nome: (usuario.nome_completo as string | null) ?? null,
    metadata: { tipo: "funcionario" },
    origem: await origemAtual(),
  })
  if (!usuarioId) return { erro: erro ?? "Não foi possível enviar o convite." }

  await admin.from("usuarios").update({ auth_user_id: usuarioId }).eq("id", usuario.id)
  if (erro) return { erro }

  return respostaGenerica
}

// Mesma resposta em todos os casos: dizer "e-mail não cadastrado" entregaria quem tem conta.
const RESPOSTA_REDEFINICAO =
  "Se o email estiver cadastrado, você receberá um link para redefinir a senha. Não chegou em alguns minutos? Confira se o e-mail foi digitado certo e veja a caixa de spam."

/** Recuperação de senha (funcionários). */
export async function solicitarRedefinicaoSenha(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const email = String(formData.get("email") ?? "")
    .trim()
    .toLowerCase()
  if (!email) return { erro: "Informe seu email." }
  const erroHumano = await exigirHumano(formData)
  if (erroHumano) return { erro: erroHumano }

  // Canal do app primeiro: o SMTP do Supabase já ficou fora do ar (22/09/2026)
  // e derrubou junto a redefinição de senha.
  const { enviarLinkRedefinicao } = await import("@/lib/codigo-acesso")
  const tentativa = await enviarLinkRedefinicao(email, await origemAtual())
  // Sem conta com este e-mail (digitado errado, em geral): o caminho reserva
  // do Supabase também não acharia ninguém — e falhava por captcha, porque o
  // token já foi gasto acima, deixando no log um "captcha_failed" enganoso.
  if (tentativa.semConta) {
    console.warn(
      "Recuperação de senha pedida para e-mail sem conta:",
      email.replace(/^(.).*(@.*)$/, "$1***$2")
    )
    return { ok: RESPOSTA_REDEFINICAO }
  }
  const supabase = await createClient()
  const { error } = tentativa.enviado
    ? { error: null }
    : await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${await origemAtual()}/auth/confirm?next=/definir-senha`,
        captchaToken: tokenHumano(formData),
      })

  // A resposta ao usuário é DE PROPÓSITO a mesma em todos os casos — dizer
  // "email não cadastrado" entregaria quem tem conta. Mas o erro precisa
  // aparecer em algum lugar: sem este log, uma falha de SMTP vira "enviado" na
  // tela e ninguém fica sabendo (foi o que aconteceu na migração de 01/09,
  // com o SMTP do projeto novo ainda sem credencial válida).
  if (error) {
    console.error(
      "Falha ao enviar recuperação de senha:",
      descreveErroAuth(error)
    )
  }

  return { ok: RESPOSTA_REDEFINICAO }
}
