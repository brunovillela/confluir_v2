import "server-only"

import { linkConfirmacaoEmail, linkCriarSenha, textoValidade } from "@/lib/auth-email-constantes"
import { enviarEmail } from "@/lib/email"
import {
  botaoEmail,
  caixaAviso,
  caixaCodigo,
  escaparHtml,
  paragrafo,
  textoSuave,
  tituloEmail,
} from "@/lib/email-layout"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import { tenantAtual } from "@/lib/tenant"
import { origemAtual } from "@/lib/tenant-url"
import { mensagemErro, textoDoErro } from "@/lib/erro-amigavel"

/**
 * CÓDIGO DE ACESSO PELO CANAL DO APP.
 *
 * Por que (22/09/2026): o código de 6 dígitos saía pelo SMTP configurado no
 * Supabase. Esse canal reteve 15 de 15 códigos das caixas da Microsoft durante
 * uma votação e, no fim do dia, parou de enviar de vez ("Error sending magic
 * link email"), derrubando junto convite, redefinição de senha e link do
 * portal. O e-mail do próprio app, que vai pela API do provedor, continuou
 * entregando.
 *
 * Então o código passa a ser GERADO no Supabase (admin.generateLink, que não
 * envia nada) e ENVIADO por nós, na moldura do Confluir. É o mesmo código de
 * sempre: quem confere continua sendo o `verifyOtp`. Se o nosso envio falhar,
 * cai no caminho antigo (o Supabase manda) — assim nenhum canal é ponto único.
 */

export type ResultadoCodigo = { ok?: true; erro?: string }

/**
 * Manda o código de acesso para `email`, criando a conta se ela não existir.
 * `metadata` vai para o user_metadata SÓ na criação da conta, e só o que não
 * é identidade (o `tipo`, usado para escolher a tela de destino).
 *
 * Conta que já existe NÃO tem nada mexido aqui — isto roda ANTES de o código
 * ser conferido, ou seja, a pedido de quem quer que tenha digitado o e-mail.
 * Sobrescrever nesse ponto permitia a qualquer pessoa, sem login, trocar o
 * CPF/tipo da conta de um funcionário ou filiado (achado S2 da avaliação de
 * 03/10). A IDENTIDADE (CPF) nunca passa por aqui: ela é um vínculo pendente
 * registrado pelo chamador e consumido após o código — lib/auth-identidade.ts.
 */
export async function enviarCodigoAcesso(destino: {
  email: string
  metadata?: Record<string, unknown>
  /** Para onde o botão do e-mail leva depois de confirmar. */
  next?: string
  /** Frase que explica o que está sendo liberado. */
  contexto?: string
  /**
   * Rótulo do botão que entra direto (ex.: "Entrar no portal"). Com ele, o
   * e-mail mostra o código em destaque e, logo abaixo, o botão como a outra
   * forma de entrar (A1: a tela do portal pede o código). Sem ele, o link vai
   * discreto, como alternativa ("Se preferir…").
   */
  botao?: string
  /**
   * Só o código, sem link nenhum. Filtros de segurança das empresas abrem os
   * links do e-mail antes da pessoa e gastam o acesso de uso único — na
   * Halliburton, 29 de 30 cliques foram de robô. O código digitado não passa
   * por eles. Usado na Oposição (onda 1, item 6).
   */
  semLink?: boolean
}): Promise<ResultadoCodigo> {
  const email = destino.email.trim().toLowerCase()
  const admin = await createAdminClient()

  // 0. Cadência por e-mail (item 0+b): 1 código por minuto, 5 por hora. A
  //    resposta é a mesma para qualquer e-mail — não diz se ele existe.
  const cadencia = await conferirCadencia(admin, email)
  if (cadencia) return { erro: cadencia }

  // 1. A conta precisa existir para gerar o código (o link mágico é de conta
  //    existente). Tenta criar; "já registrado" significa que existe — sem
  //    listar usuários (listUsers só via os 1.000 primeiros).
  const { cpf: _identidadeNaoVaiNoMetadata, ...metadataSemIdentidade } = destino.metadata ?? {}
  void _identidadeNaoVaiNoMetadata
  const criada = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: metadataSemIdentidade,
  })
  if (criada.error && !contaJaExiste(criada.error)) {
    return { erro: "Não foi possível preparar o seu acesso. Tente de novo." }
  }

  // 2. Gera o código SEM enviar (generateLink não dispara e-mail).
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email })
  const codigo = data?.properties?.email_otp
  if (error || !codigo) return await pelaSupabase(email)

  // 3. Manda pelo canal do app.
  const origem = await origemAtual()
  const link = destino.semLink
    ? undefined
    : linkConfirmacaoEmail(origem, data?.properties, destino.next ?? "/portal")
  // Código e botão são o MESMO acesso de uso único: o que for usado primeiro
  // vale, e o outro deixa de funcionar — o aviso diz isso quando há botão.
  const botao = destino.botao ? escaparHtml(destino.botao) : null
  const atalho =
    link && botao
      ? [
          paragrafo(`Ou toque em <strong>${botao}</strong> para entrar direto, sem digitar nada:`),
          botaoEmail(link, botao),
        ].join("\n")
      : link
        ? paragrafo(
            `Se preferir, <a href="${link}" style="font-weight:600;">clique aqui para entrar direto</a>.`
          )
        : ""
  const usoUnico =
    link && botao
      ? "serve uma vez só: vale o código <strong>ou</strong> o botão, o que você usar primeiro"
      : "serve uma vez só"
  const corpo = [
    tituloEmail("Seu código de acesso"),
    paragrafo(
      destino.contexto ??
        "Use o código abaixo para entrar. Ele foi pedido agora, na tela do Confluir."
    ),
    caixaCodigo(codigo),
    atalho,
    caixaAviso(
      `O código vale por <strong>${textoValidade()}</strong> e ${usoUnico}. <strong>Ninguém do sindicato vai pedir este código</strong> — não o repasse a quem quer que seja.`
    ),
    textoSuave("Não foi você quem pediu? Ignore este e-mail; nada acontece sem o código."),
  ].join("\n")

  const enviado = await enviarEmail({
    processo: "acesso.codigo",
    email,
    assunto: "Confluir | Seu código de acesso",
    html: corpo,
  })
  if (enviado) return { ok: true }

  // 4. Nosso canal falhou: tenta o do Supabase, para não ficar sem saída.
  return await pelaSupabase(email)
}

const CADENCIA_MINIMO_SEGUNDOS = 60
const CADENCIA_MAXIMO_POR_HORA = 5

/**
 * Registra o envio e devolve a mensagem de recusa quando o e-mail já pediu
 * código há menos de 1 min ou 5 vezes na última hora. Tabela ausente
 * (supabase/auth-codigos-cadencia.sql ainda não rodou) ou erro de leitura
 * não trancam ninguém: a cadência só vale quando dá para conferir.
 */
async function conferirCadencia(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  email: string
): Promise<string | null> {
  const emp = await tenantAtual()
  const desde = new Date(Date.now() - 3600_000).toISOString()
  const { data, error } = await admin
    .from("auth_codigos_envios")
    .select("enviado_em")
    .eq("emp_proprietaria_id", emp)
    .eq("email", email)
    .gte("enviado_em", desde)
    .order("enviado_em", { ascending: false })
  if (error) return null
  const envios = data ?? []
  if (envios.length >= CADENCIA_MAXIMO_POR_HORA) {
    return "Muitos códigos pedidos para este e-mail em pouco tempo. Aguarde uma hora e tente de novo."
  }
  const ultimo = envios[0] ? new Date(String(envios[0].enviado_em)).getTime() : 0
  if (Date.now() - ultimo < CADENCIA_MINIMO_SEGUNDOS * 1000) {
    return "Acabamos de enviar um código para este e-mail. Aguarde um minuto antes de pedir outro."
  }
  await admin.from("auth_codigos_envios").insert({ emp_proprietaria_id: emp, email })
  return null
}

/** `createUser` recusou porque o e-mail já tem conta (e não por outro motivo). */
function contaJaExiste(erro: { code?: string; status?: number; message?: string }): boolean {
  return (
    erro.code === "email_exists" ||
    erro.status === 422 ||
    /already (been )?registered|already exists/i.test(textoDoErro(erro))
  )
}

/**
 * Caminho antigo: o próprio Supabase manda o código pelo SMTP dele. A conta
 * já existe neste ponto (criada acima), então não há metadata a passar.
 */
async function pelaSupabase(email: string): Promise<ResultadoCodigo> {
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: { shouldCreateUser: false },
  })
  return error ? { erro: "Não foi possível enviar o código. Tente de novo." } : { ok: true }
}

/**
 * Link de redefinição de senha pelo canal do app (mesmo motivo do código
 * acima). O link é gerado por admin.generateLink, que não envia nada, e sai
 * na moldura do Confluir. Erro nenhum vaza para a tela: quem chama devolve
 * sempre a mesma resposta, para não entregar quem tem conta.
 */
export async function enviarLinkRedefinicao(
  email: string,
  origem: string
): Promise<{ enviado: boolean; motivo?: string; semConta?: boolean }> {
  const admin = await createAdminClient()
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email: email.trim().toLowerCase(),
  })
  if (error || !data?.properties) {
    // E-mail sem conta (muitas vezes digitado errado): não há o que enviar.
    const semConta =
      (error as { code?: string } | null)?.code === "user_not_found" ||
      (error as { status?: number } | null)?.status === 404 ||
      /not found/i.test(textoDoErro(error))
    return { enviado: false, motivo: mensagemErro(error), semConta }
  }
  const link = linkCriarSenha(origem, data.properties)
  if (!link) return { enviado: false, motivo: "link não gerado" }

  const corpo = [
    tituloEmail("Redefinir a sua senha"),
    paragrafo("Recebemos um pedido para trocar a senha do seu acesso ao Confluir."),
    paragrafo(`<a href="${link}" style="font-weight:600;">Clique aqui para criar uma nova senha</a>.`),
    caixaAviso(
      `Este link vale por <strong>${textoValidade()}</strong> e funciona uma vez só. Abra-o no mesmo aparelho em que pediu.`
    ),
    textoSuave("Não foi você quem pediu? Ignore este e-mail: a senha atual continua valendo."),
  ].join("\n")

  const enviado = await enviarEmail({
    processo: "acesso.redefinicao_senha",
    email,
    assunto: "Confluir | Redefinição de senha",
    html: corpo,
  })
  return { enviado, motivo: enviado ? undefined : "provedor recusou o envio" }
}

/**
 * Convite de primeiro acesso pelo canal do app. Cria a conta (sem e-mail do
 * Supabase) e manda o link de definição de senha na moldura do Confluir.
 * Devolve o id da conta, que o chamador guarda no cadastro.
 */
export async function enviarConvitePrimeiroAcesso(dados: {
  email: string
  nome?: string | null
  metadata?: Record<string, unknown>
  origem: string
}): Promise<{ usuarioId?: string; erro?: string }> {
  const email = dados.email.trim().toLowerCase()
  const admin = await createAdminClient()

  // generateLink "invite" cria a conta e devolve o link — sem enviar nada.
  const { data, error } = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: dados.metadata ?? {} },
  })
  if (error || !data?.user) {
    return { erro: "Não foi possível criar o acesso. Tente novamente." }
  }
  const link = linkCriarSenha(dados.origem, data.properties)
  if (!link) return { erro: "Não foi possível montar o link do convite." }

  const corpo = [
    tituloEmail("Seu acesso ao Confluir"),
    paragrafo(
      dados.nome
        ? `Olá, ${dados.nome.trim().split(/\s+/)[0]}. Criamos o seu acesso ao Confluir.`
        : "Criamos o seu acesso ao Confluir."
    ),
    paragrafo(`<a href="${link}" style="font-weight:600;">Clique aqui para criar a sua senha</a> e entrar.`),
    caixaAviso(
      `Este link vale por <strong>${textoValidade()}</strong> e funciona uma vez só. Se vencer, use "Esqueci minha senha" na tela de entrada, com este mesmo e-mail.`
    ),
    textoSuave("Não esperava este convite? Fale com a secretaria antes de criar a senha."),
  ].join("\n")

  const enviado = await enviarEmail({ processo: "acesso.convite_primeiro_acesso", email, nome: dados.nome, assunto: "Confluir | Seu acesso", html: corpo })
  return enviado
    ? { usuarioId: data.user.id }
    : { usuarioId: data.user.id, erro: "A conta foi criada, mas o e-mail do convite não saiu." }
}

/**
 * Link de acesso (criar/redefinir a senha) SEM enviar nada — para reenviar o
 * convite ou copiá-lo e mandar por outro meio. Conta nova: "invite" (cria a
 * conta). Conta existente (convite já usado, ou senha esquecida): "recovery",
 * que leva à mesma tela de definir senha.
 */
export async function gerarLinkDeAcesso(dados: {
  email: string
  metadata?: Record<string, unknown>
  origem: string
  /** Para onde ir depois de salvar a senha (ex.: "/hotel/inicio"). */
  destino?: string
}): Promise<{ link?: string; usuarioId?: string; erro?: string }> {
  const email = dados.email.trim().toLowerCase()
  const admin = await createAdminClient()
  const convite = await admin.auth.admin.generateLink({
    type: "invite",
    email,
    options: { data: dados.metadata ?? {} },
  })
  const gerado = convite.error
    ? await admin.auth.admin.generateLink({ type: "recovery", email })
    : convite
  if (gerado.error || !gerado.data?.properties) {
    return { erro: "Não foi possível gerar o link de acesso. Tente novamente." }
  }
  const link = linkCriarSenha(dados.origem, gerado.data.properties, dados.destino)
  if (!link) return { erro: "Não foi possível montar o link de acesso." }
  return { link, usuarioId: gerado.data.user?.id }
}

/** Reenvia o e-mail de acesso (mesma moldura do convite) com um link novo. */
export async function reenviarEmailDeAcesso(dados: {
  email: string
  nome?: string | null
  metadata?: Record<string, unknown>
  origem: string
  destino?: string
}): Promise<{ usuarioId?: string; erro?: string }> {
  const { link, usuarioId, erro } = await gerarLinkDeAcesso(dados)
  if (erro || !link) return { erro: erro ?? "Link não gerado." }
  const corpo = [
    tituloEmail("Seu acesso ao Confluir"),
    paragrafo(
      dados.nome
        ? `Olá, ${dados.nome.trim().split(/\s+/)[0]}. Este é o seu link de acesso ao Confluir.`
        : "Este é o seu link de acesso ao Confluir."
    ),
    paragrafo(`<a href="${link}" style="font-weight:600;">Clique aqui para criar a sua senha</a> e entrar.`),
    caixaAviso(
      `Este link vale por <strong>${textoValidade()}</strong> e funciona uma vez só. Links enviados antes deixam de valer.`
    ),
    textoSuave("Não esperava este e-mail? Fale com a secretaria antes de criar a senha."),
  ].join("\n")
  const enviado = await enviarEmail({
    processo: "acesso.reenvio",
    email: dados.email,
    nome: dados.nome,
    assunto: "Confluir | Seu acesso",
    html: corpo,
  })
  return enviado ? { usuarioId } : { usuarioId, erro: "O provedor de e-mail recusou o envio — copie o link e envie por outro meio." }
}
