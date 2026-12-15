"use server"

import { revalidatePath } from "next/cache"
import { redirect, RedirectType } from "next/navigation"

import {
  comAvisoDoEmail,
  voltarAoPrimeiroAcesso,
  voltarDoFormulario,
  type AvisoDoEmail,
} from "@/app/portal/primeiro-acesso/regras"
import { contaDaSenhaSaiu, emailsDaComparacao, mesmosEmailsDaSenha, senhaDeixaDeValer } from "@/lib/email-da-senha"
import { contasComSenha } from "@/lib/entrada-senha"
import { requireSessaoPortal } from "@/lib/auth"
import { siglaDaUf } from "@/lib/cep"
import { buscarFiliadoPorCpf, type EstadoForm } from "@/lib/contas"
import { lerDadosBancariosForm } from "@/lib/dados-bancarios"
import {
  excluirContatoEmergencia,
  lerContatoEmergencia,
  salvarContatoEmergencia,
} from "@/lib/db/filiacao-contatos-emergencia"
import { atualizarRegistrosDoCpf, cadastroDoFiliado } from "@/lib/db/filiado-portal"
import { pedidoPendente, registrarPedidoPortal } from "@/lib/db/filiacao-pedidos-portal"
import { opcoesFontesPublicas } from "@/lib/db/filiacao-publica"
import { conferirCodigoTrocaEmail, enviarCodigoTrocaEmail } from "@/lib/db/portal-codigo-email"
import { cancelarAlteracao, pedirAlteracao } from "@/lib/db/meus-dados-bancarios"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { bloqueioDaParte, configDoPortal } from "@/lib/db/portal-partes"
import { getVisualizacaoPortal } from "@/lib/visualizacao-filiado"

import { descreverMudancas } from "./mudancas"
import {
  CAMPOS_TEXTO,
  camposEditaveis,
  emailComparavel,
  emailParaGravar,
  ERRO_SEM_EMAIL,
  erroCep,
  erroEmail,
  erroTelefone,
  LIMITE_CAMPO,
  mensagemTrocaDeAcesso,
  soDigitos,
  trocaDoEmailDeAcesso,
} from "./validacao"

/** Mesma recusa das preferências de avisos (avisos/preferencias/actions.ts). */
const ERRO_VISUALIZACAO = "Na visualização pela gestão, só o próprio associado salva."

/** A entidade travou todos os grupos (Área do associado › Meu cadastro). */
const ERRO_NADA_EDITAVEL =
  "Os seus dados de contato e endereço são alterados pela secretaria. Para mudar algum, fale com a secretaria."

/** Contatos de emergência desligados na Área do associado. */
const ERRO_SEM_EMERGENCIA = "Os contatos de emergência não são cadastrados pelo portal. Fale com a secretaria."

/**
 * O primeiro acesso (Filiados › Área do associado) pode depender do que se
 * grava aqui (e-mail, telefone, endereço, contato de emergência) e o portão
 * dele mora na casca, que não re-renderiza sozinha: revalida o layout para o
 * portão sumir — ou voltar — na hora. Do primeiro acesso, os formulários
 * mandam o campo `voltar` (validado em voltarAoPrimeiroAcesso) e a action
 * volta para lá em vez de ficar em Meu cadastro.
 */
function revalidarPrimeiroAcesso() {
  revalidatePath("/portal", "layout")
}

/**
 * A trava comum dos contatos de emergência: Meu cadastro suspenso (ou o
 * portal em modo de consulta) ou o cartão desligado pela entidade.
 *
 * Nas actions, a configuração é lida uma vez e passada adiante: fora da
 * renderização o cache() de configDoPortal não divide nada, e a trava e as
 * opções leriam duas vezes.
 */
async function bloqueioDaEmergencia(): Promise<string | null> {
  const cfg = await configDoPortal()
  const bloqueio = await bloqueioDaParte("cadastro", undefined, { cfg })
  if (bloqueio) return bloqueio
  return cfg.partes.cadastro.opcoes.contatos_emergencia ? null : ERRO_SEM_EMERGENCIA
}

/**
 * Auto-atualização do filiado — SOMENTE contato e endereço (telefones,
 * emails, endereço). Nome, CPF, matrícula e condição só mudam pela filiação.
 * Atualiza todos os registros do CPF para manter o cadastro coeso.
 *
 * Erro de um campo volta com `campo` (o `name` do input): o formulário mostra
 * a mensagem junto dele e leva a pessoa até lá (A70/A139). O formulário não
 * é limpo na recusa — ver cadastro-form.tsx.
 */
export async function atualizarMeuCadastro(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  // Sessão REAL do filiado: no "Ver como filiado" a gestão não escreve por ele
  // — e, se quem visualiza também é filiado, gravaria no cadastro DELE os
  // dados da tela de outra pessoa.
  if ((await getVisualizacaoPortal())?.preview) return { erro: ERRO_VISUALIZACAO }
  // Meu cadastro suspenso (ou o portal em modo de consulta): nada grava. Uma
  // leitura da configuração serve à trava e às opções.
  const cfg = await configDoPortal()
  const bloqueio = await bloqueioDaParte("cadastro", undefined, { cfg })
  if (bloqueio) return { erro: bloqueio }
  // A sessão de novo, e não a do getVisualizacaoPortal: aqui precisa do user.
  const { filiado, user } = await requireSessaoPortal()

  // O que a entidade deixa o associado alterar (Área do associado). O resto
  // é ignorado — nem conferido nem gravado: o cadastro mantém o que tem.
  const editavel = camposEditaveis(cfg.partes.cadastro.opcoes.campos_editaveis)
  if (editavel.size === 0) return { erro: ERRO_NADA_EDITAVEL }

  const valor = (campo: string) => String(formData.get(campo) ?? "").trim()
  const dados: Record<string, unknown> = {}
  let trocaConfirmada: { de: string; para: string } | null = null
  for (const campo of CAMPOS_TEXTO) {
    if (!editavel.has(campo)) continue
    const v = valor(campo)
    if (v.length > LIMITE_CAMPO[campo]) {
      return { erro: "Este campo ficou longo demais — confira o que foi digitado.", campo }
    }
    // E-mail com erro óbvio de digitação ("hotmail..com") grava a forma
    // corrigida — a mesma que o login e o envio do código já usam —, e o
    // prontuário anota a correção (descreverMudancas, abaixo).
    const email = campo === "email_pessoal" || campo === "email_corporativo"
    dados[campo] = v === "" ? null : email ? emailParaGravar(v) : v
  }

  // O registro como está agora: em qual campo mora o e-mail de acesso, o
  // e-mail travado e a UF antiga. Falha na leitura não derruba o salvamento —
  // salvo quando um e-mail está travado e o outro não: aí não há como conferir
  // se a pessoa fica com algum e-mail (abaixo).
  const antes = await cadastroDoFiliado(filiado.cpf).catch(() => null)

  // ── E-mails (A25) ──────────────────────────────────────────────────────
  const emailsLivres = (["email_pessoal", "email_corporativo"] as const).filter((c) => editavel.has(c))
  if (emailsLivres.length > 0) {
    if (emailsLivres.length === 1 && !antes) {
      return { erro: "Não foi possível conferir o seu cadastro agora. Tente de novo daqui a pouco." }
    }
    for (const [campo, rotulo] of [
      ["email_pessoal", "O e-mail pessoal"],
      ["email_corporativo", "O e-mail corporativo"],
    ] as const) {
      if (!editavel.has(campo)) continue
      const erro = erroEmail(rotulo, valor(campo))
      if (erro) return { erro, campo }
    }
    // E-mail travado: vale o gravado, que esta action não muda.
    const final = (campo: "email_pessoal" | "email_corporativo") =>
      editavel.has(campo) ? valor(campo) : (antes?.[campo] ?? "").trim()
    if (!final("email_pessoal") && !final("email_corporativo")) {
      return { erro: ERRO_SEM_EMAIL, campo: emailsLivres[0] }
    }
    // O e-mail de acesso só muda com o código enviado ao endereço novo
    // (abaixo): o login procura a conta por ele, e um endereço errado gravado
    // sem conferência trancaria a pessoa do lado de fora. Voltar ao e-mail da
    // própria conta é permitido sem código. Igual ao formulário: sem e-mail no
    // cadastro, vale o da conta; e tudo pela régua do login (emailComparavel),
    // para o e-mail salvo com erro óbvio de digitação não virar troca.
    const acessoHoje = emailComparavel(filiado.email) ?? emailComparavel(user.email)
    const troca = trocaDoEmailDeAcesso({
      atual: filiado.email,
      emailConta: user.email,
      pessoal: final("email_pessoal"),
      corporativo: final("email_corporativo"),
      atualNoPessoal: !!acessoHoje && emailComparavel(antes?.email_pessoal) === acessoHoje,
    })
    if (troca) {
      // Troca do e-mail de acesso (revisão da Filiação, item 34): só com o
      // código enviado ao endereço NOVO — o errado nunca chega ao cadastro.
      // Ficar sem e-mail de acesso continua recusado.
      const campoTroca = editavel.has(troca.campo) ? troca.campo : emailsLivres[0]
      if (!troca.novo) return { erro: mensagemTrocaDeAcesso(troca), campo: campoTroca }
      const codigo = valor("codigo_email")
      if (!codigo) {
        const envio = await enviarCodigoTrocaEmail({ filiacaoId: filiado.filiacaoId, email: troca.novo, nome: filiado.nome_completo })
        if (envio.erro) return { erro: envio.erro, campo: campoTroca }
        return {
          erro: `Para trocar o seu e-mail de acesso para ${troca.novo}, enviamos um código para ele. Digite o código abaixo e clique em Salvar de novo.`,
          campo: "codigo_email",
        }
      }
      const conferido = await conferirCodigoTrocaEmail({ filiacaoId: filiado.filiacaoId, email: troca.novo, codigo })
      if (conferido.erro) return { erro: conferido.erro, campo: "codigo_email" }
      trocaConfirmada = { de: troca.atual, para: troca.novo }
    }
  }

  // ── Telefones e CEP (A70): chegam mascarados — confere e guarda os dígitos.
  if (editavel.has("telefone_1")) {
    for (const [campo, rotulo] of [
      ["telefone_1", "Telefone 1"],
      ["telefone_2", "Telefone 2"],
    ] as const) {
      const erro = erroTelefone(rotulo, valor(campo))
      if (erro) return { erro, campo }
      const d = soDigitos(valor(campo))
      dados[campo] = d === "" ? null : d
    }
    dados.telefone_1_whatsapp = formData.get("telefone_1_whatsapp") === "on"
    dados.telefone_2_whatsapp = formData.get("telefone_2_whatsapp") === "on"
  }
  if (editavel.has("endereco_cep")) {
    const erroDoCep = erroCep(valor("endereco_cep"))
    if (erroDoCep) return { erro: erroDoCep, campo: "endereco_cep" }
    const cep = soDigitos(valor("endereco_cep"))
    dados.endereco_cep = cep === "" ? null : cep
  }

  // ── UF (A130): uma das 27. O valor antigo fora da lista (texto livre do
  //    cadastro migrado) só passa se ficou igual — a pessoa não é obrigada a
  //    corrigi-lo para salvar o resto, mas não grava texto novo fora da lista.
  const ufBruta = editavel.has("endereco_estado") ? valor("endereco_estado") : ""
  if (ufBruta) {
    const sigla = siglaDaUf(ufBruta)
    const legadoIgual = !sigla && ufBruta === (antes?.endereco_estado ?? "").trim()
    if (!sigla && !legadoIgual) {
      return { erro: "Escolha a UF na lista.", campo: "endereco_estado" }
    }
    dados.endereco_estado = sigla ?? ufBruta
  }

  const erro = await atualizarRegistrosDoCpf(filiado.cpf, dados)
  if (erro) return { erro }

  if (trocaConfirmada) {
    // O e-mail antigo fica em Outros contatos (o casamento por e-mail ainda o
    // usa) e a troca vai para o prontuário — a equipe vê quando e para qual.
    const admin = await createAdminClient()
    await admin
      .from("emails")
      .insert({ email: trocaConfirmada.de.toLowerCase(), filiado_id: filiado.filiacaoId, emp_proprietaria_id: await tenantAtual() })
      .then(() => null, () => null)
    await anotarNoProntuario({
      filiacaoId: filiado.filiacaoId,
      tipo: "Atualização cadastral",
      descricao: `E-mail de acesso trocado pelo próprio filiado no portal, confirmado por código: ${trocaConfirmada.de} → ${trocaConfirmada.para}. O anterior ficou em Outros contatos.`,
      usuarioId: null,
    }).catch(() => null)
  }

  // O que a pessoa mudou sozinha aparece no prontuário (revisão, item 34). A
  // troca do e-mail de acesso já tem a nota dela, acima.
  if (antes) {
    const mudancas = descreverMudancas(antes as unknown as Record<string, unknown>, dados, trocaConfirmada?.para ?? null)
    if (mudancas.length > 0) {
      await anotarNoProntuario({
        filiacaoId: filiado.filiacaoId,
        tipo: "Atualização cadastral",
        descricao: `Cadastro atualizado pelo próprio filiado no portal: ${mudancas.join("; ")}.`,
        usuarioId: null,
      }).catch(() => null)
    }
  }

  // Os e-mails e a senha: a senha mora na conta de cada e-mail, e a entrada
  // por CPF confere a conta escolhida entre os e-mails do cadastro
  // (lib/email-da-senha.ts). Se a escolha muda — trocou o e-mail de acesso, ou
  // tirou o e-mail que guardava a senha —, a senha com que a pessoa entrava
  // deixa de valer, e o aviso diz isso. Compara o cadastro INTEIRO de antes e
  // de depois (todos os registros do CPF), não o formulário: a gravação vale
  // para todos os registros, e um e-mail que só existia num registro antigo
  // também sai. Só consulta as contas quando os e-mails que a entrada enxerga
  // mudaram. Na dúvida (releitura ou consulta indisponível), a troca do e-mail
  // de acesso avisa assim mesmo (o texto é condicional: "se você entrava com
  // senha"); o resto não avisa.
  let aviso: AvisoDoEmail | null = trocaConfirmada ? "email" : null
  const tocouEmails = (["email_pessoal", "email_corporativo"] as const).some((c) => c in dados)
  if (tocouEmails) {
    const depois = await buscarFiliadoPorCpf(filiado.cpf).catch(() => null)
    if (!depois || !mesmosEmailsDaSenha(filiado, depois)) {
      const comSenha = depois ? await contasComSenha(emailsDaComparacao(filiado, depois), filiado.cpf) : null
      const perde = depois ? senhaDeixaDeValer({ antes: filiado, depois, comSenha }) : null
      if (trocaConfirmada) aviso = perde === false ? "email" : "email-senha"
      // Sem troca, o texto diz que o e-mail da senha saiu do cadastro: só
      // quando saiu mesmo (trocar os campos de lugar não avisa).
      else if (depois && contaDaSenhaSaiu({ antes: filiado, depois, comSenha })) aviso = "senha"
    }
  }

  revalidatePath("/portal/cadastro")
  revalidarPrimeiroAcesso()
  // Do primeiro acesso, volta para lá (que segue ao próximo passo ou ao
  // destino) — com o aviso dos e-mails, que antes se perdia no caminho.
  const voltar = voltarDoFormulario(formData.get("voltar"))
  if (voltar) redirect(aviso ? comAvisoDoEmail(voltar, aviso) : voltar, RedirectType.replace)
  redirect(aviso ? `/portal/cadastro?salvo=${aviso}` : "/portal/cadastro?salvo=1")
}

// ── Contatos de emergência (o próprio filiado) ──────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function salvarMeuContatoEmergencia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  // Sessão REAL do filiado: no "Ver como filiado" a gestão não escreve por ele.
  if ((await getVisualizacaoPortal())?.preview) return { erro: ERRO_VISUALIZACAO }
  const bloqueio = await bloqueioDaEmergencia()
  if (bloqueio) return { erro: bloqueio }
  const { filiado } = await requireSessaoPortal()
  const lido = lerContatoEmergencia(formData)
  if ("erro" in lido) return { erro: lido.erro }
  const id = String(formData.get("contato_id") ?? "")
  const { erro } = await salvarContatoEmergencia({
    pessoa: { cpf: filiado.cpf, filiadoId: filiado.filiacaoId },
    id: UUID.test(id) ? id : null,
    dados: lido.dados,
    origem: "portal",
  })
  if (erro) return { erro }
  // Sem o nome nem o telefone do contato: é dado de outra pessoa.
  await anotarNoProntuario({
    filiacaoId: filiado.filiacaoId,
    tipo: "Atualização cadastral",
    descricao: `Contato de emergência ${UUID.test(id) ? "alterado" : "incluído"} pelo próprio filiado no portal.`,
    usuarioId: null,
  }).catch(() => null)
  revalidatePath("/portal/cadastro")
  revalidarPrimeiroAcesso()
  const voltar = voltarAoPrimeiroAcesso(formData.get("voltar"))
  if (voltar) redirect(voltar, RedirectType.replace)
  return { ok: "Contato salvo." }
}

export async function excluirMeuContatoEmergencia(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  if ((await getVisualizacaoPortal())?.preview) return { erro: ERRO_VISUALIZACAO }
  const bloqueio = await bloqueioDaEmergencia()
  if (bloqueio) return { erro: bloqueio }
  const { filiado } = await requireSessaoPortal()
  const id = String(formData.get("contato_id") ?? "")
  if (!UUID.test(id)) return { erro: "Contato inválido." }
  const { erro } = await excluirContatoEmergencia(
    { cpf: filiado.cpf, filiadoId: filiado.filiacaoId },
    id
  )
  if (erro) return { erro }
  await anotarNoProntuario({
    filiacaoId: filiado.filiacaoId,
    tipo: "Atualização cadastral",
    descricao: "Contato de emergência excluído pelo próprio filiado no portal.",
    usuarioId: null,
  }).catch(() => null)
  revalidatePath("/portal/cadastro")
  // Excluir o último contato pode reabrir o primeiro acesso (contato obrigatório).
  revalidarPrimeiroAcesso()
  return { ok: "Contato excluído." }
}

// ── Mudança de emprego (revisão da Filiação, item 34) ───────────────────────

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/

/**
 * "Mudei de emprego ou de lotação": vira um pedido para a equipe (Filiados ›
 * Pedidos do portal e a ficha), que confere e abre o vínculo novo com os dados
 * informados. Nada muda no cadastro sozinho — o vínculo decide o desconto.
 */
export async function informarMudancaEmpregoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  // Sem o "Ver como filiado", a pessoa exibida é a própria sessão: não relê.
  const vis = await getVisualizacaoPortal()
  if (!vis) redirect("/portal")
  if (vis.preview) return { erro: ERRO_VISUALIZACAO }
  // Espera o primeiro acesso (termo aceito e dados completos), como pedir a
  // conta. A pessoa já lida vai junto: a conferência não relê a sessão.
  const bloqueio = await bloqueioDaParte("cadastro", undefined, { esperaPrimeiroAcesso: true, pessoa: vis.filiado })
  if (bloqueio) return { erro: bloqueio }
  const { filiado } = vis
  const so = (campo: string, max: number) => {
    const v = String(fd.get(campo) ?? "").trim().replace(/\s+/g, " ")
    return v ? v.slice(0, max) : null
  }
  const escolhida = String(fd.get("empresa_id") ?? "")
  const empresas = await opcoesFontesPublicas().catch(() => [])
  const empresa = empresas.find((e) => e.id === escolhida) ?? null
  const empresaNome = escolhida === "outra" ? so("empresa_nome", 160) : null
  if (!empresa && !empresaNome) return { erro: "Escolha a empresa (ou escreva o nome, se não estiver na lista).", campo: "empresa_id" }
  const data = (campo: string) => {
    const v = String(fd.get(campo) ?? "")
    return DATA_ISO.test(v) && v <= new Date().toISOString().slice(0, 10) ? v : null
  }
  if (String(fd.get("admissao") ?? "") && !data("admissao")) return { erro: "Confira a data de admissão: ela não pode ser no futuro.", campo: "admissao" }
  if (String(fd.get("saida_anterior") ?? "") && !data("saida_anterior")) return { erro: "Confira a data de saída: ela não pode ser no futuro.", campo: "saida_anterior" }
  if (await pedidoPendente(filiado.filiacaoId, "emprego")) {
    return { erro: "Você já informou uma mudança de emprego que a entidade ainda está conferindo." }
  }
  const r = await registrarPedidoPortal({
    filiacaoId: filiado.filiacaoId,
    tipo: "emprego",
    dados: {
      empresaId: empresa?.id ?? null,
      empresaNome: empresa ? null : empresaNome,
      matricula: so("matricula", 40),
      cargo: so("cargo", 120),
      lotacao: so("lotacao", 120),
      admissao: data("admissao"),
      saidaAnterior: data("saida_anterior"),
      observacao: so("observacao", 500),
    },
    nomeEmpresa: empresa?.nome ?? null,
  })
  if (r.erro) return { erro: r.erro }
  revalidatePath("/portal/cadastro")
  redirect("/portal/cadastro?salvo=emprego")
}

// ── Conta bancária (revisão da Filiação, item 34) ───────────────────────────

/**
 * Quem pede e se pode: sessão real, Meu cadastro liberado e o cartão ligado.
 * `pedido`: incluir, trocar ou excluir uma conta espera o primeiro acesso
 * (decisão de 15/12/2026); cancelar um pedido já feito, não.
 */
async function donoDaConta(
  { pedido }: { pedido: boolean }
): Promise<{ erro: string } | { dono: { tipo: "filiado"; id: string } }> {
  // Uma leitura da sessão e uma da configuração: sem o "Ver como filiado", a
  // pessoa exibida é a própria sessão.
  const vis = await getVisualizacaoPortal()
  if (!vis) redirect("/portal")
  if (vis.preview) return { erro: ERRO_VISUALIZACAO }
  const cfg = await configDoPortal()
  const bloqueio = await bloqueioDaParte("cadastro", undefined, { cfg, esperaPrimeiroAcesso: pedido, pessoa: vis.filiado })
  if (bloqueio) return { erro: bloqueio }
  if (!cfg.partes.cadastro.opcoes.dados_bancarios) {
    return { erro: "A conta bancária não é cadastrada pelo portal. Fale com a secretaria." }
  }
  return { dono: { tipo: "filiado", id: vis.filiado.filiacaoId } }
}

/** Inclusão ou alteração da própria conta: só vale quando o Financeiro confirma. */
export async function pedirMinhaContaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const quem = await donoDaConta({ pedido: true })
  if ("erro" in quem) return quem
  const contaId = String(formData.get("conta_id") ?? "") || null
  if (contaId && !UUID.test(contaId)) return { erro: "Conta inválida." }
  const lido = lerDadosBancariosForm(formData)
  if ("erro" in lido) return { erro: lido.erro }
  const { erro } = await pedirAlteracao({
    dono: quem.dono,
    acao: contaId ? "alterar" : "incluir",
    contaId,
    dados: lido.dados,
    principal: formData.get("principal") === "on",
  })
  if (erro) return { erro }
  revalidatePath("/portal/cadastro")
  return { ok: "Pedido enviado. A conta passa a valer quando o Financeiro confirmar." }
}

export async function excluirMinhaContaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const quem = await donoDaConta({ pedido: true })
  if ("erro" in quem) return quem
  const contaId = String(formData.get("conta_id") ?? "")
  if (!UUID.test(contaId)) return { erro: "Conta inválida." }
  const { erro } = await pedirAlteracao({ dono: quem.dono, acao: "excluir", contaId, dados: null, principal: false })
  if (erro) return { erro }
  revalidatePath("/portal/cadastro")
  return { ok: "Pedido de exclusão enviado ao Financeiro." }
}

export async function cancelarMeuPedidoContaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const quem = await donoDaConta({ pedido: false })
  if ("erro" in quem) return quem
  const id = String(formData.get("id") ?? "")
  if (!UUID.test(id)) return { erro: "Pedido inválido." }
  const { erro } = await cancelarAlteracao(id, quem.dono)
  if (erro) return { erro }
  revalidatePath("/portal/cadastro")
  return { ok: "Pedido cancelado." }
}
