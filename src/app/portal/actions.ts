"use server"

import { redirect } from "next/navigation"
import { after } from "next/server"

import {
  buscarFiliadoPorCpf,
  type EstadoForm,
  type Filiado,
} from "@/lib/contas"
import { diagnosticarCodigoRecusado, emailDoCodigo } from "@/lib/auth-diagnostico"
import { textoValidade } from "@/lib/auth-email-constantes"
import {
  consumirVinculoPendente,
  identidadeDaConta,
  registrarVinculoPendente,
  vincularIdentidade,
} from "@/lib/auth-identidade"
import { limparCpf, validarCpf } from "@/lib/cpf"
import { sessaoValeParaOCpf } from "@/lib/email-da-senha"
import { emailDaSenhaDoFiliado, recusaQueNaoESenha } from "@/lib/entrada-senha"
import type { User } from "@supabase/supabase-js"
import { situacaoDoPortal } from "@/lib/db/portal-partes"
import { destinoAoEntrar } from "@/lib/db/portal-primeiro-acesso"
import { destinoDoPortal } from "@/lib/portal-destino"
import { mensagemDaSituacao } from "@/lib/portal-partes-constantes"
import { createClient } from "@/lib/supabase/server"
import { bloqueioAtivo, chaveDeLogin, limparFalhasLogin, registrarFalhaLogin } from "@/lib/login-bloqueio"
import { exigirHumano, exigirTokenPresente, tokenHumano } from "@/lib/turnstile"

import { emFiliacaoColetiva, igualarTempo, mensagemFiliacaoNaoAtiva } from "./situacao-entrada"

/**
 * Tempo mínimo das respostas que recusam a entrada (A68): o caminho de um CPF
 * do cadastro confere senha/código no Supabase; o de um CPF desconhecido,
 * quase nada. Sem o piso, a demora contava quem é filiado. Valores por cima
 * do tempo típico do caminho mais lento de cada action. O pedido de código
 * não precisa de piso: tudo o que depende do CPF roda depois da resposta.
 */
const PISO_SENHA_MS = 1000
const PISO_CODIGO_MS = 900

/**
 * Resposta ÚNICA do pedido de código (A68): a mesma para CPF de filiado,
 * desconhecido, sem e-mail ou inativo — e o passo de digitar o código aparece
 * em todos os casos; para quem não recebeu nada, o código só não confere.
 */
const RESPOSTA_PEDIDO =
  "Se o CPF estiver no cadastro com e-mail, enviamos um código para os e-mails do cadastro (o pessoal e o da empresa, se houver): use o de qualquer um. Confira também a caixa de spam. Sem e-mail no cadastro? Procure o sindicato."

/**
 * Resposta ÚNICA a qualquer código recusado (A68). diagnosticarCodigoRecusado
 * separa "incorreto", "vencido", "já usado" e "limite", mas só um CPF do
 * cadastro chega a ter código vencido ou usado: chamando a action direto com
 * CPFs chutados, "este código já foi usado" contra "código incorreto"
 * separava quem é filiado de quem não é. O motivo real fica no log
 * ("[auth/codigo]"); a tela cobre os casos numa frase só.
 */
const CODIGO_NAO_CONFERE = `Código incorreto, vencido ou já usado. Use o do e-mail mais recente — cada novo pedido anula o anterior, e o código vale por ${textoValidade()} e serve uma vez só. Se não der certo, peça um novo código.`

/**
 * Portal inteiro fora do ar (Filiados › Área do associado): a entrada recusa
 * ANTES de olhar o CPF, com a mesma resposta para qualquer um (A68) — as três
 * actions são chamáveis direto, não basta a tela esconder o formulário. O
 * portal suspenso (modo de consulta) entra normalmente. Na dúvida (leitura
 * que falhou), entra.
 */
async function portalForaDoAr(): Promise<string | null> {
  const portal = await situacaoDoPortal().catch(() => null)
  return portal?.estado === "desabilitada" ? mensagemDaSituacao("portal", portal) : null
}

/** Até quantos e-mails do cadastro recebem o código (o mesmo da Oposição). */
const MAX_EMAILS_CODIGO = 3

/**
 * E-mails para onde o código vai — vazio quando nada deve ser enviado. Recebe
 * quem tem filiação ativa e também quem está em processo (filiação, filiação
 * coletiva ou desfiliação em andamento): esse entra na página de
 * acompanhamento (item 24), onde vê a etapa e, na coletiva, desiste dentro do
 * prazo. TODOS os e-mails do cadastro (27/11/2026):
 * com só o primeiro, quem tem o pessoal e o da empresa e olha só o da empresa
 * "não recebia o código". Já vêm na régua de lib/email-cadastro.ts.
 */
async function emailsQueRecebemCodigo(filiado: Filiado | null, cpf: string): Promise<string[]> {
  if (!filiado || filiado.emails.length === 0) return []
  // Em processo (filiação, coletiva ou desfiliação em andamento) também recebe:
  // entra na página de acompanhamento (item 24 da revisão da Filiação).
  if (filiado.ativo || filiado.emProcesso || (await emFiliacaoColetiva(cpf))) {
    return filiado.emails.slice(0, MAX_EMAILS_CODIGO)
  }
  return []
}

/** Porta 2 — filiados: CPF + senha. */
export async function loginFiliadoSenha(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const inicio = Date.now()
  const foraDoAr = await portalForaDoAr()
  if (foraDoAr) return { erro: foraDoAr }
  const cpf = limparCpf(String(formData.get("cpf") ?? ""))
  const senha = String(formData.get("senha") ?? "")

  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  if (!senha) return { erro: "Informe sua senha." }

  // Envio repetido com a sessão já aberta numa conta deste cadastro (como
  // sessaoDaMesmaConta, em lib/entrada-senha.ts): segue para dentro sem gastar
  // outro token. Vale a conta do e-mail de sempre, ou a de outro e-mail do
  // cadastro já vinculada a este CPF (regra em sessaoValeParaOCpf). Só consulta
  // o cadastro quando há sessão — o caminho normal fica igual.
  const supabase = await createClient()
  let filiado: Filiado | null = null
  let user: User | null = null
  const { data: sessao } = await supabase.auth.getUser()
  if (sessao.user) {
    filiado = await buscarFiliadoPorCpf(cpf)
    const emailDaSessao = sessao.user.email?.trim().toLowerCase()
    if (filiado && emailDaSessao) {
      // O vínculo só pesa para e-mail que não é o de sempre.
      const outroDoCadastro =
        emailDaSessao !== filiado.email?.trim().toLowerCase() && filiado.emails.includes(emailDaSessao)
      const cpfDaConta = outroDoCadastro
        ? ((await identidadeDaConta(sessao.user.id).catch(() => null))?.cpf ?? null)
        : null
      const vale = sessaoValeParaOCpf({
        emailDaSessao,
        principal: filiado.email,
        emails: filiado.emails,
        cpfDaConta,
        cpf,
      })
      if (vale) user = sessao.user
    }
  }

  if (!user) {
    // O Supabase confere o token no signInWithPassword: aqui só a presença.
    const erroHumano = exigirTokenPresente(formData)
    if (erroHumano) return { erro: erroHumano }
    // O bloqueio vem ANTES da busca e conta também CPF desconhecido: se só os
    // CPFs do cadastro chegassem a "Muitas tentativas", o próprio bloqueio
    // confirmava quem existe.
    const chave = chaveDeLogin("senha", cpf)
    const bloqueio = await bloqueioAtivo(chave)
    if (bloqueio) return { erro: bloqueio }

    // Cadastro sem e-mail recebe a MESMA resposta (e no mesmo tempo) de CPF
    // inexistente: a mensagem específica confirmava a quem chutasse CPFs que
    // aquele existe. A orientação "sem e-mail no cadastro? procure o sindicato"
    // fica fixa na tela, para todo mundo.
    const recusar = async (): Promise<EstadoForm> => {
      await registrarFalhaLogin(chave)
      await igualarTempo(inicio, PISO_SENHA_MS)
      return { erro: "CPF ou senha incorretos." }
    }

    filiado ??= await buscarFiliadoPorCpf(cpf)
    if (!filiado || !filiado.email) return recusar()
    // A senha é conferida na conta do e-mail que a TEM (lib/email-da-senha.ts):
    // cada e-mail do cadastro é uma conta, e quem criou a senha depois do
    // código do e-mail da empresa a tem na conta desse e-mail — tentar sempre
    // o primeiro dava "CPF ou senha incorretos". Uma tentativa só por envio
    // (o token do captcha é de uso único): a conta vem escolhida antes. Uma
    // leitura só, dentro do piso de tempo das recusas.
    const emailDaSenha = await emailDaSenhaDoFiliado(filiado)
    if (!emailDaSenha) return recusar()

    const { data, error } = await supabase.auth.signInWithPassword({
      email: emailDaSenha,
      password: senha,
      options: { captchaToken: tokenHumano(formData) },
    })
    if (error || !data.user) {
      // Captcha, limite ou rede: diz o que houve, sem contar como senha errada.
      const outroMotivo = recusaQueNaoESenha(error, "portal")
      if (outroMotivo) {
        await igualarTempo(inicio, PISO_SENHA_MS)
        return { erro: outroMotivo }
      }
      return recusar()
    }
    await limparFalhasLogin(chave)
    user = data.user
  }
  if (!filiado) return { erro: "CPF ou senha incorretos." }

  // Só informa o status da filiação a quem provou a senha (anti-enumeração).
  // As saídas encerram só a sessão deste navegador (o padrão global derrubava
  // a pessoa nos outros aparelhos).
  if (!filiado.ativo && !filiado.emProcesso) {
    await supabase.auth.signOut({ scope: "local" })
    return { erro: mensagemFiliacaoNaoAtiva(await emFiliacaoColetiva(cpf)) }
  }

  // Provou a senha da conta cujo e-mail é o do cadastro deste CPF: vincula a
  // identidade (ou confirma a existente). Conta já de OUTRO CPF (e-mail
  // compartilhado, dado legado) é recusada — ver lib/auth-identidade.ts.
  const vinculo = await vincularIdentidade({
    userId: user.id,
    emailVerificado: user.email,
    tipo: "filiado",
    cpf,
    por: "senha",
  })
  if (!vinculo.ok) {
    await supabase.auth.signOut({ scope: "local" })
    return { erro: vinculo.erro }
  }

  // Em processo: só a página de acompanhamento (o portal abre quando ficar Ativo).
  if (!filiado.ativo) redirect("/portal/acompanhamento")

  // Volta ao item que trouxe a pessoa (A30). O campo oculto vem do cliente:
  // valida de novo aqui — só caminhos do portal, nunca outro endereço. Com o
  // primeiro acesso pendente, passa por ele antes, levando o destino junto.
  redirect(await destinoAoEntrar(filiado, destinoDoPortal(formData.get("next")) ?? "/portal/inicio"))
}

/** `pedido`: a tela passa para o passo de digitar o código (sempre, A68). */
export type EstadoPedidoCodigo = EstadoForm & { pedido?: boolean }

/**
 * Porta 2 — filiados: código por e-mail (A1). Passo 1: manda ao e-mail do
 * cadastro um código e, no mesmo e-mail, o botão "Entrar no portal" (o link
 * passa pelo /auth/confirm). O e-mail é sempre o do cadastro do CPF, nunca um
 * digitado.
 */
export async function pedirCodigoFiliado(
  _prev: EstadoPedidoCodigo,
  formData: FormData
): Promise<EstadoPedidoCodigo> {
  // Antes do after(): fora do ar, nenhum código é preparado nem enviado.
  const foraDoAr = await portalForaDoAr()
  if (foraDoAr) return { erro: foraDoAr }
  const cpf = limparCpf(String(formData.get("cpf") ?? ""))
  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  const erroHumano = await exigirHumano(formData)
  if (erroHumano) return { erro: erroHumano }
  // O botão do e-mail passa pelo /auth/confirm e cai no item que trouxe a
  // pessoa (A30); o `next` do formulário é validado de novo aqui.
  const next = destinoDoPortal(formData.get("next")) ?? "/portal/inicio"

  // A busca do CPF, o vínculo pendente e o envio rodam DEPOIS da resposta
  // (`after`, como os avisos de lib/db/avisos.ts): a tela responde no mesmo
  // tempo para qualquer CPF. Com o envio dentro da action, a demora do
  // provedor de e-mail (que varia) contava quem é filiado — um piso fixo não
  // cobria os envios lentos. Nas Server Functions o `after` ainda lê os
  // cabeçalhos da requisição (tenant e origem; ver a doc do `after`).
  after(() => prepararCodigoFiliado(cpf, next))
  return { pedido: true, ok: RESPOSTA_PEDIDO }
}

/**
 * Manda o código ao e-mail do cadastro do CPF, quando há a quem mandar. Roda
 * depois da resposta: nenhuma falha daqui vai para a tela — "acabamos de
 * enviar, aguarde um minuto" ou "não foi possível enviar" só acontecem com
 * CPF do cadastro e diriam quem é filiado. Vão para o log, sem e-mail, sem CPF
 * e sem código. Não exportada: num arquivo "use server", exportar a tornaria
 * chamável pelo navegador.
 */
async function prepararCodigoFiliado(cpf: string, next: string): Promise<void> {
  try {
    const emails = await emailsQueRecebemCodigo(await buscarFiliadoPorCpf(cpf), cpf)
    const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
    for (const email of emails) {
      // O CPF fica como vínculo PENDENTE (e-mail do cadastro ↔ CPF) e vira
      // identidade da conta depois de o código (ou o link) ser aceito — ver
      // lib/auth-identidade.ts. Cada e-mail é uma conta, com o seu código.
      await registrarVinculoPendente({ email, tipo: "filiado", cpf })
      const { erro } = await enviarCodigoAcesso({
        email,
        metadata: { tipo: "filiado" },
        next,
        contexto: "Digite este código na tela de entrada do Portal do Associado.",
        botao: "Entrar no portal",
      })
      if (erro) console.warn("[portal/codigo] código não enviado a um dos e-mails:", erro)
    }
  } catch (e) {
    console.error("[portal/codigo] falha ao preparar o código:", e instanceof Error ? e.message : e)
  }
}

/**
 * Passo 2: confere o código. O e-mail é resolvido DE NOVO pelo CPF, aqui no
 * servidor — o formulário só traz o CPF e o código. Depois do verifyOtp vem o
 * mesmo que o /auth/confirm faz com o link: consumir o vínculo pendente.
 * Falhas contam no bloqueio progressivo por CPF (5 → 15 min, 10 → 1 h), como
 * o segundo fator de /login/verificacao.
 */
export async function confirmarCodigoFiliado(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const inicio = Date.now()
  const foraDoAr = await portalForaDoAr()
  if (foraDoAr) return { erro: foraDoAr }
  const cpf = limparCpf(String(formData.get("cpf") ?? ""))
  // Colado com espaço, hífen ou "Código: …": só os números contam.
  const token = String(formData.get("codigo") ?? "").replace(/\D/g, "")
  if (!validarCpf(cpf)) return { erro: "CPF inválido. Toque em “Usar outro CPF” e digite de novo." }
  if (!/^\d{6,10}$/.test(token)) return { erro: "Digite o código que chegou no e-mail (só os números)." }

  const chave = `codigo:${cpf}`
  const bloqueio = await bloqueioAtivo(chave)
  if (bloqueio) return { erro: bloqueio }

  const filiado = await buscarFiliadoPorCpf(cpf)
  const emails = await emailsQueRecebemCodigo(filiado, cpf)
  if (emails.length === 0) {
    // Nada foi enviado a este CPF: o código nunca confere. A falha conta no
    // mesmo bloqueio e a resposta sai no mesmo tempo de um CPF do cadastro.
    await registrarFalhaLogin(chave)
    await igualarTempo(inicio, PISO_CODIGO_MS)
    return { erro: CODIGO_NAO_CONFERE }
  }

  const supabase = await createClient()
  // O código pode ser de qualquer e-mail do cadastro: acha o dono pelo
  // diagnóstico e, sem ele, tenta um a um (como a Oposição).
  const certo = await emailDoCodigo(emails, token)
  let data: Awaited<ReturnType<typeof supabase.auth.verifyOtp>>["data"] = { user: null, session: null }
  let error: Awaited<ReturnType<typeof supabase.auth.verifyOtp>>["error"] = null
  for (const email of certo ? [certo] : emails) {
    ;({ data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" }))
    if (!error && data.user) break
  }
  if (error || !data.user) {
    await registrarFalhaLogin(chave)
    // O diagnóstico vai só para o log: a tela recebe a resposta única.
    await diagnosticarCodigoRecusado({ erro: error, email: certo ?? emails[0], token, fluxo: "portal_filiado" })
    await igualarTempo(inicio, PISO_CODIGO_MS)
    return { erro: CODIGO_NAO_CONFERE }
  }
  await limparFalhasLogin(chave)

  // Código aceito: o vínculo pendente (registrado no pedido) vira a
  // identidade da conta — o mesmo que /auth/confirm faz com o link.
  const vinculo = await consumirVinculoPendente({
    userId: data.user.id,
    emailVerificado: data.user.email,
  })
  if (vinculo.erro) {
    await supabase.auth.signOut()
    return { erro: vinculo.erro }
  }
  const identidade = vinculo.identidade
  if (!identidade || identidade.tipo !== "filiado") {
    await supabase.auth.signOut()
    return { erro: "Não foi possível concluir o seu acesso. Peça um novo código e tente de novo." }
  }

  // Só agora, com a identidade provada, o status da filiação aparece.
  const quem = identidade.cpf === cpf ? filiado : await buscarFiliadoPorCpf(identidade.cpf)
  if (!quem?.ativo && !quem?.emProcesso) {
    await supabase.auth.signOut()
    return { erro: mensagemFiliacaoNaoAtiva(await emFiliacaoColetiva(identidade.cpf)) }
  }
  // Em processo: só a página de acompanhamento (item 24). Criar senha passa
  // antes pela tela de senha e volta para ela.
  if (!quem.ativo) {
    redirect(
      formData.get("criar_senha") === "1"
        ? `/definir-senha?destino=${encodeURIComponent("/portal/acompanhamento")}`
        : "/portal/acompanhamento"
    )
  }

  // "Esqueci minha senha / criar senha" (A66): entrou pelo código, segue para
  // a tela de senha que já existe (/definir-senha, que exige a sessão aberta).
  // destino explícito: a conta pode ter nascido em outro fluxo (votação,
  // oposição) e o tipo dela levaria o "Continuar" ao painel. Com o primeiro
  // acesso pendente, o "Continuar" vai direto a ele.
  if (formData.get("criar_senha") === "1") {
    // Depois da senha, também o item que trouxe a pessoa (A30), não o Início.
    redirect(
      `/definir-senha?destino=${encodeURIComponent(await destinoAoEntrar(quem, destinoDoPortal(formData.get("next")) ?? "/portal/inicio"))}`
    )
  }

  // Volta ao item que trouxe a pessoa (A30), validado de novo aqui — pelo
  // primeiro acesso, quando ele está pendente.
  redirect(await destinoAoEntrar(quem, destinoDoPortal(formData.get("next")) ?? "/portal/inicio"))
}
