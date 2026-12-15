"use server"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"

import type { User } from "@supabase/supabase-js"

import { destinoDaOposicao, emailDoRecorte, garantirCadastroNaoFiliado, requireSessaoTrabalhador } from "@/lib/auth"
import { consumirVinculoPendente, MARCA_PENDENCIA_EMAIL_AGUARDA, registrarVinculoPendente } from "@/lib/auth-identidade"
import {
  buscarFiliadoPorCpf,
  mascararEmail,
  mascararEmailMedio,
  type EstadoForm,
} from "@/lib/contas"
import { limparCpf, validarCpf } from "@/lib/cpf"
import { hojeSP } from "@/lib/db/comum"
import {
  cienciaRegistrada,
  dadosConferidos,
  gravarCiencia,
  gravarDadosConferidos,
  marcaDaPessoa,
  orientacoesDaCampanha,
} from "@/lib/db/oposicao-ciencia"
import { nomeEntidade } from "@/lib/db/organizacao"
import { assinarCartaPeloConfluir, solicitarCodigoCarta } from "@/lib/db/oposicao-assinatura"
import { registrarInicioDoVideo, segundosDesdeOInicioDoVideo } from "@/lib/db/oposicao-video"
import { pendenciasDaOposicao } from "@/lib/db/portal-primeiro-acesso"
import {
  avisarOposicaoRegistrada,
  ERRO_DESISTENCIA_AGUARDANDO,
  minhaOposicao,
  obterCampanhaPublica,
  registrarDesistencia,
  registrarEvento,
  registrarOposicao,
  subirDocumentoAssinado,
  opcoesFontes,
  vinculosAtivos,
} from "@/lib/db/oposicao"
import { estadoPrazo, exigeDocumentoComRegras, FOLGA_VIDEO_S, formatarTempoVideo } from "@/lib/oposicao-constantes"
import { COOKIE_ORIGEM, origemValida } from "@/lib/oposicao-origem"
import { diagnosticarCodigoRecusado, emailDoCodigo } from "@/lib/auth-diagnostico"
import { textoValidade } from "@/lib/auth-email-constantes"
import { createClient } from "@/lib/supabase/server"
import { mensagemDosEnvios } from "@/lib/oposicao-envio-codigo"
import { exigirHumano } from "@/lib/turnstile"

function texto(fd: FormData, campo: string): string {
  return String(fd.get(campo) ?? "").trim()
}

/**
 * "Não é você? Sair" e o "Sair" da tela do trabalhador: encerra a sessão e
 * volta à entrada da Oposição — a do portal (/portal) é só para filiados.
 */
export async function sairDaOposicao(): Promise<void> {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect("/portal/oposicao")
}

/** IP e user-agent da requisição, para a trilha de auditoria. */
async function rastro(): Promise<{ ip: string | null; ua: string | null }> {
  const h = await headers()
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip") ||
    null
  return { ip, ua: h.get("user-agent") }
}

// ── Acesso por CÓDIGO no e-mail (OTP), espelhando o /votar ───────────────────
// Filiado: identifica-se pelo CPF (o código vai aos e-mails do cadastro).
// Trabalhador não-filiado: informa nome, CPF e e-mail (o código vai a esse
// e-mail). O e-mail é verificado pelo OTP; o CPF é a autodeclaração do opositor.
//
// Onda 1 da avaliação da oposição (27/10/2026):
//  - o e-mail leva SÓ o código (semLink): o robô do filtro da empresa não
//    gasta mais o acesso abrindo o link antes da pessoa (A2);
//  - as respostas não diziam se um CPF é de filiado (A7) — filiação sindical
//    é dado sensível. Desde 30/10/2026, por decisão do Bruno, a aba do
//    filiado mostra para quais e-mails o código foi (máscara média) e diz
//    quando o CPF não tem cadastro com e-mail; a do não filiado continua sem
//    recusar filiado antes do código;
//  - o código vai a TODOS os e-mails do cadastro do filiado, não só ao
//    primeiro (A5);
//  - o desfiliado também recebe pela aba do filiado e entra como trabalhador
//    (A4, ver getSessaoTrabalhador);
//  - o e-mail do trabalhador é conferido como na votação (A9).

/** Até quantos e-mails do cadastro recebem o código do filiado. */
const MAX_EMAILS_FILIADO = 3

const CONTEXTO_CODIGO = "Use o código abaixo para registrar a sua oposição à contribuição."

/**
 * Estado da aba do trabalhador: além de erro/ok, a conferência do e-mail.
 * `sugestao` = parece erro de digitação; `alerta` = domínio que costuma
 * barrar as nossas mensagens (empresa), com a opção de seguir mesmo assim.
 */
export type EstadoAcessoOposicao = EstadoForm & {
  sugestao?: { email: string; digitado: string }
  alerta?: { email: string; texto: string }
  /** O e-mail para o qual o código foi (a tela mostra a dica da caixa). */
  email?: string
  /**
   * Filiado sem e-mail: a entidade escolheu que o e-mail aguarde a equipe
   * (15/12/2026) — o passo do código confirma por `confirmarCodigoFiliadoSemEmail`.
   */
  aguarda?: boolean
}

/** Filiado pede o código: CPF → e-mails do cadastro. Resposta igual para qualquer CPF. */
export async function enviarCodigoFiliado(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const cpf = limparCpf(texto(fd, "cpf"))
  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  const erroHumano = await exigirHumano(fd)
  if (erroHumano) return { erro: erroHumano }
  const filiado = await buscarFiliadoPorCpf(cpf)
  // Ativo ou não: o desfiliado entra e segue como não filiado. Decisão do
  // Bruno (30/10/2026): a tela diz para quais e-mails o código foi, com
  // máscara média — a pessoa reconhece o e-mail, e quem digita um CPF alheio
  // fica sabendo que há cadastro (antes a resposta era igual para todos, A7).
  const emails = (filiado?.emails ?? []).slice(0, MAX_EMAILS_FILIADO)
  if (emails.length === 0) {
    return {
      erro: 'Não encontramos cadastro de filiado com e-mail para este CPF. Se você não é filiado, use "Não sou filiado". Se é, procure o sindicato para atualizar o e-mail do cadastro.',
    }
  }
  // Cada e-mail é uma conta; o vínculo pendente (e-mail ↔ CPF) vira a
  // identidade só depois de o código daquele e-mail ser conferido.
  return await enviarAosEmailsDoCadastro(cpf, emails)
}

export async function confirmarCodigoFiliado(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const cpf = limparCpf(texto(fd, "cpf"))
  const token = texto(fd, "token")
  if (!/^\d{6,10}$/.test(token)) return { erro: "Código inválido." }
  const filiado = validarCpf(cpf) ? await buscarFiliadoPorCpf(cpf) : null
  const emails = (filiado?.emails ?? []).slice(0, MAX_EMAILS_FILIADO)
  // CPF sem cadastro: a mesma mensagem de código errado (A7).
  if (emails.length === 0) {
    // Sem este log, a recusa passava em branco (15/12/2026: ficha com e-mail
    // estragado recusava todo código, até o certo, e nada aparecia nos logs).
    console.error(
      "[auth/codigo] código recusado:",
      JSON.stringify({ motivo: "ficha_sem_email_valido", fluxo: "oposicao_filiado", filiado: Boolean(filiado) })
    )
    return { erro: `Código inválido ou expirado. Os códigos valem ${textoValidade()}; se precisar, peça um novo.` }
  }
  const supabase = await createClient()
  // Em qual dos e-mails está este código? Sem o diagnóstico, tenta um a um.
  const certo = await emailDoCodigo(emails, token)
  const tentativas = certo ? [certo] : emails
  let usuario: User | null = null
  let ultimoErro: Parameters<typeof diagnosticarCodigoRecusado>[0]["erro"] = null
  for (const email of tentativas) {
    const r = await supabase.auth.verifyOtp({ email, token, type: "email" })
    if (!r.error && r.data.user) {
      usuario = r.data.user
      break
    }
    ultimoErro = r.error
  }
  if (!usuario) {
    return {
      erro: await diagnosticarCodigoRecusado({
        erro: ultimoErro,
        email: tentativas[0],
        token,
        fluxo: "oposicao_filiado",
      }),
    }
  }
  const vinculo = await consumirVinculoPendente({
    userId: usuario.id,
    emailVerificado: usuario.email,
  })
  if (vinculo.erro) {
    await supabase.auth.signOut()
    return { erro: vinculo.erro }
  }
  redirect(destinoDaOposicao(texto(fd, "voltar")))
}

/**
 * Conferência do e-mail digitado, antes do "sou humano" (que vale uma vez
 * só): domínio que não recebe e-mail, erro de digitação e domínio de empresa
 * que costuma barrar as nossas mensagens. Null = pode mandar.
 */
async function conferirEmail(email: string, forcar: boolean): Promise<EstadoAcessoOposicao | null> {
  const [{ dominioRecebeEmail, dominiosCorporativosAbertos, PROVEDORES_PESSOAIS, sugerirDominio }, { situacaoDoDominio }] =
    await Promise.all([import("@/lib/db/votacao-link-unico"), import("@/lib/db/votacao-teste-entrega")])
  const [usuario, dominio] = email.split("@")
  const corporativos = await dominiosCorporativosAbertos()
  const sugerido = sugerirDominio(dominio, [...PROVEDORES_PESSOAIS, ...corporativos])
  if (!(await dominioRecebeEmail(dominio))) {
    return sugerido
      ? { erro: `O endereço “${dominio}” não recebe e-mails.`, sugestao: { email: `${usuario}@${sugerido}`, digitado: email } }
      : { erro: `O endereço “${dominio}” não recebe e-mails. Confira o que foi digitado depois do @.` }
  }
  if (forcar) return null
  if (sugerido) return { sugestao: { email: `${usuario}@${sugerido}`, digitado: email } }
  if (PROVEDORES_PESSOAIS.includes(dominio)) return null
  if ((await situacaoDoDominio(dominio)) === "nao_chega") {
    return {
      alerta: {
        email,
        texto: `As nossas mensagens costumam ser barradas pelo filtro de “${dominio}”. Use um e-mail pessoal (Gmail, por exemplo) — ou siga com este, sabendo que o código pode não chegar.`,
      },
    }
  }
  if (corporativos.has(dominio)) {
    return {
      alerta: {
        email,
        texto: `“${dominio}” parece ser e-mail de empresa, e filtros de empresa costumam reter o código. Prefira um e-mail pessoal — ou siga com este.`,
      },
    }
  }
  return null
}

/** Trabalhador não-filiado pede o código: nome + CPF + e-mail. */
export async function enviarCodigoTrabalhador(
  _prev: EstadoAcessoOposicao,
  fd: FormData
): Promise<EstadoAcessoOposicao> {
  const cpf = limparCpf(texto(fd, "cpf"))
  const nome = texto(fd, "nome")
  const email = texto(fd, "email").toLowerCase()
  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  // O nome vai para a pendência do e-mail: a marca do e-mail que aguarda a
  // equipe só é montada pelo envio do filiado sem e-mail, nunca digitada.
  if (!nome || nome.startsWith(MARCA_PENDENCIA_EMAIL_AGUARDA)) return { erro: "Informe seu nome completo." }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { erro: "Informe um e-mail válido." }
  }
  const conferencia = await conferirEmail(email, texto(fd, "forcar") === "1")
  if (conferencia) return conferencia
  const erroHumano = await exigirHumano(fd)
  if (erroHumano) return { erro: erroHumano }
  // Nada aqui diz se o CPF é de filiado (A7). Filiado que usa um e-mail do
  // cadastro entra como filiado; com outro e-mail, a recusa vem só depois do
  // código, sem afirmar a filiação (lib/auth-identidade.ts).
  // CPF e nome (autodeclarados, como sempre) ficam como vínculo PENDENTE do
  // e-mail e só viram identidade da conta depois de o código ser conferido.
  // Conta existente não tem nada mexido neste ponto (achado S2).
  await registrarVinculoPendente({ email, tipo: "nao_filiado", cpf, nome })
  const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
  const { erro } = await enviarCodigoAcesso({
    email,
    metadata: { tipo: "nao_filiado" },
    next: "/portal/oposicao",
    contexto: CONTEXTO_CODIGO,
    semLink: true,
  })
  if (erro) return { erro }
  return { ok: `Código enviado para ${mascararEmail(email)}.`, email }
}

export async function confirmarCodigoTrabalhador(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const email = texto(fd, "email").toLowerCase()
  const token = texto(fd, "token")
  if (!/^\d{6,10}$/.test(token)) return { erro: "Código inválido." }

  const supabase = await createClient()
  const { data: verificado, error } = await supabase.auth.verifyOtp({
    email,
    token,
    type: "email",
  })
  if (error || !verificado.user) return { erro: await diagnosticarCodigoRecusado({ erro: error, email, token, fluxo: "oposicao_trabalhador" }) }

  // Código conferido: o vínculo pendente (registrado quando o código foi
  // pedido) vira a identidade da conta. CPF e nome vêm DELE, não do
  // formulário desta etapa; a conta já vinculada a outro CPF é recusada.
  const vinculo = await consumirVinculoPendente({
    userId: verificado.user.id,
    emailVerificado: verificado.user.email,
  })
  if (vinculo.erro) {
    await supabase.auth.signOut()
    return { erro: vinculo.erro }
  }
  if (!vinculo.identidade) {
    await supabase.auth.signOut()
    return { erro: "O pedido do código expirou. Peça um novo código." }
  }
  if (vinculo.identidade.tipo === "filiado") redirect(destinoDaOposicao(texto(fd, "voltar")))

  // Cadastro do trabalhador — pelo CPF da IDENTIDADE da conta; o nome e o
  // e-mail informados agora prevalecem.
  const cadastro = await garantirCadastroNaoFiliado({
    cpf: vinculo.identidade.cpf,
    nome: vinculo.identidade.nome ?? texto(fd, "nome"),
    email,
    atualizar: true,
  })
  if (!cadastro) return { erro: "Não foi possível concluir o seu acesso. Tente de novo." }
  redirect(destinoDaOposicao(texto(fd, "voltar")))
}

// ── Entrada pelo CPF (22/11/2026) ────────────────────────────────────────────
// A pessoa digita o CPF e o sistema escolhe o caminho (lib/db/oposicao-acesso-cpf):
// filiado ativo com e-mail recebe o código já neste passo; filiado ativo sem
// e-mail e trabalhador seguem para o formulário de cada um.

export type EstadoEntradaCpf = EstadoAcessoOposicao & {
  rota?: "filiado" | "filiado_sem_email" | "trabalhador"
  /** O CPF que decidiu o caminho (os passos seguintes o levam escondido). */
  cpf?: string
}

/** A campanha da qual a entrada veio (/portal/oposicao/<id>), para a regra do filiado sem e-mail. */
function campanhaDoVoltar(voltar: string): string | null {
  return /^\/portal\/oposicao\/([0-9a-f-]{36})(?:[/?]|$)/i.exec(voltar)?.[1] ?? null
}

/**
 * Manda o código a cada e-mail do cadastro e diz a verdade sobre cada um
 * (27/11/2026): antes a tela afirmava "o código foi para os e-mails" mesmo
 * quando um deles falhava (limite de pedidos, provedor) — a pessoa esperava
 * num e-mail que não tinha recebido nada.
 */
async function enviarAosEmailsDoCadastro(cpf: string, emails: string[]): Promise<{ ok?: string; erro?: string }> {
  const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
  const enviados: string[] = []
  const falhas: { email: string; erro: string }[] = []
  for (const email of emails) {
    await registrarVinculoPendente({ email, tipo: "filiado", cpf })
    const { erro } = await enviarCodigoAcesso({
      email,
      metadata: { tipo: "filiado" },
      next: "/portal/oposicao",
      contexto: CONTEXTO_CODIGO,
      semLink: true,
    })
    if (erro) {
      console.warn("[oposicao] código do filiado não enviado a um dos e-mails:", erro)
      falhas.push({ email, erro })
    } else enviados.push(email)
  }
  return mensagemDosEnvios(enviados, falhas, mascararEmailMedio)
}

export async function identificarCpf(_prev: EstadoEntradaCpf, fd: FormData): Promise<EstadoEntradaCpf> {
  const cpf = limparCpf(texto(fd, "cpf"))
  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  const erroHumano = await exigirHumano(fd)
  if (erroHumano) return { erro: erroHumano }
  const { emailSemCadastroAguarda, rotaDoCpf } = await import("@/lib/db/oposicao-acesso-cpf")
  const r = await rotaDoCpf(cpf)
  if (r.rota === "filiado") return { rota: "filiado", cpf, ...(await enviarAosEmailsDoCadastro(cpf, r.emails)) }
  // O texto do formulário diz o que acontece com o e-mail; a decisão que vale
  // é a lida de novo no envio do código.
  if (r.rota === "filiado_sem_email") return { rota: r.rota, cpf, aguarda: (await emailSemCadastroAguarda()) === true }
  return { rota: r.rota, cpf }
}

/** Filiado ativo sem e-mail no cadastro: nome + nascimento + e-mail novo, conferidos com a ficha. */
export async function enviarCodigoFiliadoSemEmail(
  _prev: EstadoAcessoOposicao,
  fd: FormData
): Promise<EstadoAcessoOposicao> {
  const cpf = limparCpf(texto(fd, "cpf"))
  const nome = texto(fd, "nome")
  const nascimento = texto(fd, "nascimento")
  const email = texto(fd, "email").toLowerCase()
  if (!validarCpf(cpf)) return { erro: "CPF inválido." }
  if (nome.split(/\s+/).filter((p) => p.length > 1).length < 2) return { erro: "Informe o nome completo, com sobrenome." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return { erro: "Informe a data de nascimento." }
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { erro: "Informe um e-mail válido." }
  const conferencia = await conferirEmail(email, texto(fd, "forcar") === "1")
  if (conferencia) return conferencia
  const { conferirFiliadoSemEmail, emailSemCadastroAguarda, liberarFiliadoSemEmail, regraFiliadoSemEmail } =
    await import("@/lib/db/oposicao-acesso-cpf")
  // A opção da entidade (Área do associado › Contribuição assistencial), lida
  // antes do "sou humano" para uma falha não gastar a verificação da pessoa.
  // Sem conseguir lê-la, não se escolhe por ela: o padrão é o lado que abre o
  // cadastro (sem a configuração instalada, vale o padrão).
  const aguarda = await emailSemCadastroAguarda()
  if (aguarda === null) return { erro: "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco." }
  const erroHumano = await exigirHumano(fd)
  if (erroHumano) return { erro: erroHumano }
  const regra = await regraFiliadoSemEmail(campanhaDoVoltar(texto(fd, "voltar")))
  if (aguarda) {
    // O e-mail aguarda a equipe: nada é gravado agora. Nome e nascimento são
    // conferidos aqui e de novo depois do código, que prova a posse do e-mail.
    const conferido = await conferirFiliadoSemEmail({ cpf, nome, nascimento, regra })
    if ("erro" in conferido) return { erro: conferido.erro }
    // O Arquivar da equipe segura: e-mail já arquivado para esta ficha (ou
    // ficha com e-mails demais aguardando) não manda código. O e-mail que
    // aguarda para OUTRA ficha só é recusado depois do código (quem lê a
    // resposta então é o dono dele: a recusa não revela a filiação de ninguém).
    const { recusaDoEmailAguardando } = await import("@/lib/db/filiacao-pedidos-portal")
    const recusa = await recusaDoEmailAguardando({ filiacaoId: conferido.ficha.id, email, antesDoCodigo: true })
    if (recusa) return { erro: recusa }
    // Pendência "não filiado" com a marca de origem e a ficha conferida: só a
    // confirmação deste fluxo a aceita; o consumo comum a ignora, e o CPF
    // ativo sem esse e-mail no cadastro nunca vira acesso (lib/auth-identidade.ts).
    await registrarVinculoPendente({
      email,
      tipo: "nao_filiado",
      cpf,
      nome: `${MARCA_PENDENCIA_EMAIL_AGUARDA}${conferido.ficha.id}`,
    })
    const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
    const envio = await enviarCodigoAcesso({
      email,
      metadata: { tipo: "nao_filiado" },
      next: "/portal/oposicao",
      contexto: CONTEXTO_CODIGO,
      semLink: true,
    })
    if (envio.erro) return { erro: envio.erro }
    return { ok: `Código enviado para ${mascararEmail(email)}.`, email, aguarda: true }
  }
  const liberado = await liberarFiliadoSemEmail({ cpf, nome, nascimento, email, regra })
  if (liberado.erro) return { erro: liberado.erro }
  await registrarVinculoPendente({ email, tipo: "filiado", cpf })
  const { enviarCodigoAcesso } = await import("@/lib/codigo-acesso")
  const { erro } = await enviarCodigoAcesso({
    email,
    metadata: { tipo: "filiado" },
    next: "/portal/oposicao",
    contexto: CONTEXTO_CODIGO,
    semLink: true,
  })
  if (erro) return { erro }
  return { ok: `E-mail cadastrado. Código enviado para ${mascararEmail(email)}.`, email }
}

/**
 * Filiado sem e-mail, com o e-mail aguardando a equipe (opção da entidade,
 * 15/12/2026): confere o código do e-mail INFORMADO (que não está na ficha),
 * repete a conferência de nome e nascimento e registra o pedido para a
 * equipe confirmar. A conta não ganha identidade: só a Oposição a reconhece
 * (lib/auth.ts, getSessaoTrabalhador) enquanto o pedido estiver pendente.
 *
 * Revisão de 15/12: a porta só abre com a opção desligada; a pendência tem de
 * ser a do envio deste fluxo (marca de origem + a ficha conferida); e o código
 * vem ANTES da conferência — sem um código válido, que só sai pelo envio com
 * o "sou humano", nada aqui responde sobre nome e nascimento. Qualquer recusa
 * depois do código encerra a sessão e descarta a pendência.
 */
export async function confirmarCodigoFiliadoSemEmail(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const cpf = limparCpf(texto(fd, "cpf"))
  const nome = texto(fd, "nome")
  const nascimento = texto(fd, "nascimento")
  const email = texto(fd, "email").toLowerCase()
  const token = texto(fd, "token")
  const voltar = texto(fd, "voltar")
  if (!/^\d{6,10}$/.test(token)) return { erro: "Código inválido." }
  if (!validarCpf(cpf) || !nome || !/^\d{4}-\d{2}-\d{2}$/.test(nascimento) || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return { erro: "Dados incompletos. Volte e peça o código de novo." }
  }
  const expirou = `O pedido do código expirou. Os códigos valem ${textoValidade()}; peça um novo.`
  const { conferirFiliadoSemEmail, emailSemCadastroAguarda, regraFiliadoSemEmail } = await import(
    "@/lib/db/oposicao-acesso-cpf"
  )
  // No padrão da entidade (o e-mail vai direto para o cadastro), esta porta não existe.
  if ((await emailSemCadastroAguarda()) !== true) return { erro: expirou }
  const { vinculoPendenteDoEmail, descartarVinculoPendente, identidadeDaConta, removerIdentidadeNaoFiliado } =
    await import("@/lib/auth-identidade")
  const pendente = await vinculoPendenteDoEmail(email)
  const fichaDoEnvio = pendente?.nome?.startsWith(MARCA_PENDENCIA_EMAIL_AGUARDA)
    ? pendente.nome.slice(MARCA_PENDENCIA_EMAIL_AGUARDA.length)
    : null
  if (!pendente || pendente.cpf !== cpf || pendente.tipo !== "nao_filiado" || !fichaDoEnvio) return { erro: expirou }

  const supabase = await createClient()
  const { data: verificado, error } = await supabase.auth.verifyOtp({ email, token, type: "email" })
  if (error || !verificado.user) {
    return { erro: await diagnosticarCodigoRecusado({ erro: error, email, token, fluxo: "oposicao_filiado" }) }
  }
  const usuario = verificado.user
  const recusar = async (erro: string): Promise<EstadoForm> => {
    await supabase.auth.signOut()
    await descartarVinculoPendente(email)
    return { erro }
  }
  const campanhaId = campanhaDoVoltar(voltar)
  const conferido = await conferirFiliadoSemEmail({ cpf, nome, nascimento, regra: await regraFiliadoSemEmail(campanhaId) })
  if ("erro" in conferido) return recusar(conferido.erro)
  if (conferido.ficha.id !== fichaDoEnvio) return recusar("Não foi possível concluir o seu acesso. Peça o código de novo.")
  // Conta que já tem identidade: a deste CPF como filiado já entra (veio de um
  // acesso anterior); a "não filiado" deste mesmo CPF é a autodeclaração de
  // antes da filiação e cede; a de outro CPF recusa, como em todo acesso.
  const atual = await identidadeDaConta(usuario.id)
  if (atual?.tipo === "filiado" && atual.cpf === cpf) {
    await descartarVinculoPendente(email)
    redirect(destinoDaOposicao(voltar))
  }
  if (atual && !(atual.tipo === "nao_filiado" && atual.cpf === cpf)) {
    return recusar("Este e-mail já é usado por outro cadastro. Use outro e-mail seu ou procure o sindicato.")
  }
  if (atual) await removerIdentidadeNaoFiliado(usuario.id, cpf)

  const { registrarEmailAguardando } = await import("@/lib/db/filiacao-pedidos-portal")
  const registro = await registrarEmailAguardando({
    filiacaoId: conferido.ficha.id,
    dados: {
      email,
      contaId: usuario.id,
      soPeloNome: conferido.soPeloNome,
      nascimentoInformado: conferido.soPeloNome && conferido.ficha.semNascimento ? nascimento : null,
      campanhaId,
    },
  })
  if (registro.recusa) return recusar(registro.recusa)
  if (registro.erro) return recusar("Não foi possível concluir o seu acesso. Tente de novo.")
  await descartarVinculoPendente(email)
  redirect(destinoDaOposicao(voltar))
}

// ── Fluxo da oposição ────────────────────────────────────────────────────────

async function campanhaNoPrazo(
  campanhaId: string
): Promise<
  | { erro: string }
  | { campanha: NonNullable<Awaited<ReturnType<typeof obterCampanhaPublica>>> }
> {
  const campanha = await obterCampanhaPublica(campanhaId)
  if (!campanha || campanha.situacao !== "aberta") {
    return { erro: "Campanha indisponível." }
  }
  // Sem as decisões jurídicas tomadas, a campanha não recebe oposição.
  if (!campanha.regrasCompletas) return { erro: "Campanha indisponível." }
  if (estadoPrazo(campanha.prazo_inicio, campanha.prazo_fim, hojeSP()) !== "aberto") {
    return { erro: "Fora do prazo desta campanha." }
  }
  return { campanha }
}

/** O canal do link por onde a pessoa chegou (cookie do portal), ou null. */
async function origemDoAcesso(): Promise<string | null> {
  return origemValida((await cookies()).get(COOKIE_ORIGEM)?.value)
}

/**
 * "Li e quero prosseguir" (30/10/2026): a pessoa leu as instruções da
 * campanha e o aviso de privacidade. O hash do texto que a tela mostrou tem
 * de ser o de agora — se a campanha mudou no meio, a tela recarrega com o
 * texto novo. A marca vai num cookie; o registro que vale é o da oposição.
 */
export async function registrarCiencia(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoTrabalhador()
  const campanhaId = texto(fd, "campanha_id")
  const r = await campanhaNoPrazo(campanhaId)
  if ("erro" in r) return { erro: r.erro }
  if (texto(fd, "li") !== "on") {
    return { erro: "Marque que leu as instruções e o aviso de privacidade para prosseguir." }
  }
  const orientacoes = orientacoesDaCampanha(r.campanha, sessao.perfil === "filiado", await nomeEntidade(), {
    emailAguardando: sessao.emailAguardando,
  })
  if (texto(fd, "hash") !== orientacoes.hash) {
    return { erro: "As instruções da campanha foram atualizadas. Recarregue a página e leia a versão nova." }
  }
  await gravarCiencia(campanhaId, sessao.cpf, orientacoes.hash)
  // Funil da campanha (onda 3): quem leu, pela marca anônima — sem CPF na trilha.
  const r1 = await rastro()
  await registrarEvento(
    null,
    "ciencia_registrada",
    `pessoa:${marcaDaPessoa(campanhaId, sessao.cpf)} perfil:${sessao.perfil} origem:${(await origemDoAcesso()) ?? "nenhuma"}`,
    r1.ip,
    r1.ua,
    { campanhaId }
  )
  redirect(`/portal/oposicao/${campanhaId}`)
}

/** Filiado: "Meus dados estão corretos" — só sem nada faltando. */
export async function confirmarDados(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoTrabalhador()
  const campanhaId = texto(fd, "campanha_id")
  if (sessao.perfil !== "filiado") redirect(`/portal/oposicao/${campanhaId}`)
  const r = await campanhaNoPrazo(campanhaId)
  if ("erro" in r) return { erro: r.erro }
  // E-mail aguardando a equipe: o cadastro não é mostrado nem alterado por
  // aqui (opção da entidade, 15/12/2026) — nada a exigir dele.
  const erro = sessao.emailAguardando ? null : await erroDosDados(sessao.cpf)
  if (erro) return { erro }
  await gravarDadosConferidos(campanhaId, sessao.cpf)
  const r2 = await rastro()
  await registrarEvento(null, "dados_conferidos", `pessoa:${marcaDaPessoa(campanhaId, sessao.cpf)} perfil:filiado`, r2.ip, r2.ua, { campanhaId })
  redirect(`/portal/oposicao/${campanhaId}`)
}

/** O que impede o filiado de seguir: termo geral a aceitar ou dado faltando. */
async function erroDosDados(cpf: string): Promise<string | null> {
  const p = await pendenciasDaOposicao(cpf).catch((e) => {
    console.error("[oposicao] pendências do filiado:", e)
    return null
  })
  if (!p) return "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco."
  if (p.termo) return "Aceite o termo de privacidade da entidade para continuar."
  if (p.faltam.length) return "Complete e salve os seus dados (e-mail, telefone e endereço) para continuar."
  return null
}

export async function confirmarOposicao(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoTrabalhador()
  const campanhaId = texto(fd, "campanha_id")

  const r = await campanhaNoPrazo(campanhaId)
  if ("erro" in r) return { erro: r.erro }
  const campanha = r.campanha

  if (texto(fd, "declaracao") !== "on") {
    return { erro: "Marque a confirmação da oposição para prosseguir." }
  }
  // Os passos de antes, conferidos no servidor: a leitura das instruções (do
  // texto de agora) e, do filiado, os dados completos e conferidos.
  const orientacoes = orientacoesDaCampanha(campanha, sessao.perfil === "filiado", await nomeEntidade(), {
    emailAguardando: sessao.emailAguardando,
  })
  const cienciaEm = await cienciaRegistrada(campanhaId, sessao.cpf, orientacoes.hash)
  if (!cienciaEm) {
    return { erro: "Leia as instruções da campanha e clique em “Li e quero prosseguir” antes de confirmar. Recarregue a página." }
  }
  if (sessao.perfil === "filiado") {
    const erroDados = sessao.emailAguardando ? null : await erroDosDados(sessao.cpf)
    if (erroDados) return { erro: erroDados }
    if (!(await dadosConferidos(campanhaId, sessao.cpf))) {
      return { erro: "Confira os seus dados antes de confirmar. Recarregue a página." }
    }
  }
  // Vídeo com tempo mínimo exigido (08/11/2026): conferido no servidor desde
  // o primeiro play — editar a página não pula a espera.
  const filiadoVideo = sessao.perfil === "filiado"
  const videoTempo = filiadoVideo ? campanha.video_filiado_tempo : campanha.video_nao_filiado_tempo
  const temVideo = Boolean(filiadoVideo ? campanha.video_filiado_url : campanha.video_nao_filiado_url) || Boolean(videoTempo)
  const minimoVideo = campanha.regras.video_minimo === "exigir" && videoTempo && videoTempo > 0 ? videoTempo : 0
  const desdeOPlay = temVideo ? await segundosDesdeOInicioDoVideo(campanhaId, sessao.cpf, emailDoRecorte(sessao)) : null
  if (minimoVideo > 0) {
    if (desdeOPlay == null) {
      return { erro: "Assista ao vídeo da campanha antes de confirmar: toque no play. Recarregue a página." }
    }
    if (desdeOPlay + FOLGA_VIDEO_S < minimoVideo) {
      return {
        erro: `Assista ao vídeo até o fim do tempo indicado (${formatarTempoVideo(minimoVideo)}) antes de confirmar. Faltam ${formatarTempoVideo(minimoVideo - desdeOPlay) || "alguns segundos"}.`,
      }
    }
  }
  // A fonte vem de um <select>, mas o valor é do navegador (A144): só vale
  // uma fonte DESTA campanha — editar a página não registra a oposição numa
  // empresa onde a pessoa não trabalha (a entidade envia as listas por fonte).
  let empregadorId: string | null = texto(fd, "empregador_id") || null
  if (campanha.fontes.length) {
    if (!empregadorId) return { erro: "Selecione sua fonte pagadora." }
    if (!campanha.fontes.some((f) => f.id === empregadorId)) {
      return { erro: "Selecione uma fonte pagadora desta campanha." }
    }
  } else if (empregadorId) {
    // Campanha sem fontes marcadas: o filiado escolhe entre os vínculos ativos
    // do cadastro (A103), para a carta não sair com a fonte em branco. Fora
    // deles, nada é gravado.
    // O não filiado escolhe entre as fontes da entidade (M5). Fora das
    // opções oferecidas, nada é gravado.
    // Com o e-mail aguardando a equipe, o cadastro não aparece: as fontes são
    // as oferecidas a quem não é filiado (a mesma lista da tela).
    const permitidas =
      sessao.perfil === "filiado" && !sessao.emailAguardando
        ? (await vinculosAtivos(sessao.cpf)).map((v) => v.fonteId)
        : (await opcoesFontes()).map((f) => f.id)
    if (!permitidas.includes(empregadorId)) empregadorId = null
  }

  const respostas = campanha.perguntas.map((p) => ({
    perguntaId: p.id,
    resposta: texto(fd, `pergunta_${p.id}`),
  }))
  // Prova do não filiado (decisão jurídica): matrícula obrigatória.
  if (
    sessao.perfil !== "filiado" &&
    campanha.regras.prova_nao_filiado === "matricula" &&
    !texto(fd, "matricula")
  ) {
    return { erro: "Informe a sua matrícula na fonte pagadora." }
  }
  const exigeDoc = exigeDocumentoComRegras(
    campanha.modo_formalizacao,
    sessao.perfil === "filiado",
    campanha.regras
  )
  const { ip, ua } = await rastro()

  const { id, protocolo, confirmadoEm, erro } = await registrarOposicao(
    {
      campanhaId,
      cpf: sessao.cpf,
      nome: sessao.nome,
      email: sessao.email,
      perfil: sessao.perfil,
      filiacaoId: sessao.perfil === "filiado" ? sessao.refId : null,
      empregadorId,
      matricula: texto(fd, "matricula").slice(0, 40) || null,
      respostas,
      ip,
      userAgent: ua,
      ciencia: { texto: orientacoes.texto, em: cienciaEm },
    },
    exigeDoc,
    emailDoRecorte(sessao)
  )
  if (erro || !id) return { erro: erro ?? "Falha ao registrar." }
  // Filiado sem e-mail que entrou conferido só pelo nome (22/11/2026): a
  // marca vai para a trilha da oposição e o checklist da avaliação a mostra.
  if (sessao.perfil === "filiado" && sessao.refId) {
    const { entrouSoPeloNome } = await import("@/lib/db/oposicao-acesso-cpf")
    if (await entrouSoPeloNome(sessao.refId)) {
      await registrarEvento(
        id,
        "identidade_so_pelo_nome",
        "Filiado sem e-mail e sem nascimento confiável na ficha: entrou conferido só pelo nome. Confira a identidade antes de aprovar.",
        ip,
        ua,
        { campanhaId: campanha.id }
      )
    }
  }
  // E-mail que aguarda a equipe (opção da entidade, 15/12/2026): a avaliação
  // vê que a identidade foi conferida por nome e nascimento e o e-mail ainda
  // não foi confirmado.
  if (sessao.emailAguardando) {
    await registrarEvento(
      id,
      "email_aguardando_confirmacao",
      "Filiado sem e-mail no cadastro: entrou com um e-mail que ainda aguarda a confirmação da equipe (Pedidos do portal). Confira a identidade antes de aprovar.",
      ip,
      ua,
      { campanhaId: campanha.id }
    )
  }
  // De onde veio quem registrou (15/11/2026), para o funil por origem.
  await registrarEvento(id, "origem_registrada", `origem:${(await origemDoAcesso()) ?? "nenhuma"}`, ip, ua, {
    campanhaId: campanha.id,
  })
  // O vídeo na trilha da oposição: o que o navegador contou com o vídeo
  // tocando (informado pela página) e o que o servidor mediu desde o play.
  if (temVideo) {
    const assistido = Math.max(0, Math.min(86_400, Math.floor(Number(texto(fd, "video_assistido")) || 0)))
    await registrarEvento(
      id,
      "video_assistido",
      [
        `${assistido}s com o vídeo tocando (contados pela página)`,
        desdeOPlay == null ? "sem play registrado" : `${desdeOPlay}s desde o primeiro play (servidor)`,
        minimoVideo ? `mínimo exigido ${minimoVideo}s` : "tempo mínimo não exigido",
      ].join(" · "),
      ip,
      ua
    )
  }
  // Comprovante por e-mail (A16), depois da resposta: o filiado também no
  // sino; o não filiado, no e-mail que confirmou com o código.
  avisarOposicaoRegistrada({
    opositorId: id,
    protocolo: protocolo ?? null,
    confirmadoEm: confirmadoEm ?? new Date().toISOString(),
    campanhaNome: campanha.nome,
    prazoFim: campanha.prazo_fim,
    exigeDocumento: exigeDoc,
    pessoa: {
      cpf: sessao.cpf,
      nome: sessao.nome,
      email: sessao.email,
      filiado: sessao.perfil === "filiado",
    },
  })
  // ?registrada=1: o comprovante mostra, uma vez, o vídeo de agradecimento.
  redirect(`/portal/oposicao/comprovante/${id}?registrada=1`)
}

/** "Não quero me opor" — dentro do prazo, a pessoa ainda pode voltar e se opor. */
export async function desistir(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoTrabalhador()
  // E-mail aguardando a equipe: sem "não quero me opor" (decisão de 15/12/2026;
  // a tela nem mostra o botão, e registrarDesistencia também recusa).
  if (sessao.emailAguardando) return { erro: ERRO_DESISTENCIA_AGUARDANDO }
  const campanhaId = texto(fd, "campanha_id")
  // Mesma guarda da confirmação (A143): campanha deste tenant, aberta e no
  // prazo. O CPF é o da sessão, nunca o do formulário.
  const r = await campanhaNoPrazo(campanhaId)
  if ("erro" in r) return { erro: r.erro }
  const { ip, ua } = await rastro()
  const { erro } = await registrarDesistencia(
    campanhaId,
    {
      cpf: sessao.cpf,
      nome: sessao.nome,
      email: sessao.email,
      perfil: sessao.perfil,
      filiacaoId: sessao.perfil === "filiado" ? sessao.refId : null,
    },
    ip,
    ua,
    emailDoRecorte(sessao)
  )
  if (erro) return { erro }
  redirect("/portal/oposicao?desistiu=1")
}

export async function enviarDocumento(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoTrabalhador()
  const opositorId = texto(fd, "opositor_id")
  const arquivo = fd.get("documento")
  if (!(arquivo instanceof File) || arquivo.size === 0) {
    return { erro: "Anexe o PDF assinado." }
  }
  const oposicao = await minhaOposicao(texto(fd, "campanha_id"), sessao.cpf, emailDoRecorte(sessao))
  if (!oposicao || oposicao.id !== opositorId) {
    return { erro: "Oposição não encontrada." }
  }
  // Quem optou por não se opor registra a oposição antes; o documento sozinho
  // não pode virar uma oposição "não avaliada".
  if (oposicao.situacao === "desistente") {
    return { erro: "Registre a oposição antes de enviar o documento." }
  }
  const { ip, ua } = await rastro()
  // A primeira carta e a troca do arquivo (em análise, no prazo) passam pela
  // mesma função, que decide o que é aceito (A53).
  const { erro } = await subirDocumentoAssinado(
    opositorId,
    sessao.cpf,
    arquivo,
    ip,
    ua
  )
  if (erro) return { erro }
  // O comprovante mostra o resultado da conferência da assinatura e o link
  // para o PDF enviado — lidos do que acabou de ser gravado.
  redirect(`/portal/oposicao/comprovante/${opositorId}`)
}

// ── Carta assinada pelo próprio Confluir (08/11/2026) ────────────────────────

export type EstadoAssinarCarta = EstadoForm & {
  /** O código foi enviado (e-mail mascarado). */
  codigoEnviadoPara?: string
  /** A janela da sessão não vale: a tela passa a pedir o código. */
  precisaCodigo?: boolean
}

export async function pedirCodigoCarta(_prev: EstadoAssinarCarta, fd: FormData): Promise<EstadoAssinarCarta> {
  const sessao = await requireSessaoTrabalhador()
  const { ip, ua } = await rastro()
  const r = await solicitarCodigoCarta(String(fd.get("opositor_id") ?? ""), sessao, { ip, userAgent: ua })
  if (r.erro) return { erro: r.erro, precisaCodigo: true }
  return { codigoEnviadoPara: r.destino, precisaCodigo: true }
}

export async function assinarCarta(_prev: EstadoAssinarCarta, fd: FormData): Promise<EstadoAssinarCarta> {
  const sessao = await requireSessaoTrabalhador()
  const opositorId = String(fd.get("opositor_id") ?? "")
  const { ip, ua } = await rastro()
  const r = await assinarCartaPeloConfluir(
    opositorId,
    sessao,
    {
      codigo: (fd.get("codigo") as string | null) || null,
      nome: String(fd.get("nome") ?? ""),
      aceiteConteudo: fd.get("aceite_conteudo") === "on",
      aceiteEletronico: fd.get("aceite_eletronico") === "on",
    },
    { ip, userAgent: ua }
  )
  if (r.erro) return { erro: r.erro, precisaCodigo: r.precisaCodigo ?? _prev.precisaCodigo, codigoEnviadoPara: _prev.codigoEnviadoPara }
  redirect(`/portal/oposicao/comprovante/${opositorId}?assinada=1`)
}

/** O formulário da carta tem dois botões: pedir o código ou assinar. */
export async function acaoCartaConfluir(prev: EstadoAssinarCarta, fd: FormData): Promise<EstadoAssinarCarta> {
  return fd.get("intencao") === "codigo" ? pedirCodigoCarta(prev, fd) : assinarCarta(prev, fd)
}


/** Primeiro play no vídeo da campanha (08/11/2026): começa a contar no servidor. */
export async function iniciarVideo(campanhaId: string): Promise<void> {
  const sessao = await requireSessaoTrabalhador()
  const r = await campanhaNoPrazo(campanhaId)
  if ("erro" in r) return
  const { ip, ua } = await rastro()
  await registrarInicioDoVideo(campanhaId, sessao.cpf, sessao.perfil, ip, ua, emailDoRecorte(sessao))
}
