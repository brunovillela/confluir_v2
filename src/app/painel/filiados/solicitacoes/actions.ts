"use server"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { salvarAssinaturaDaFicha } from "@/lib/db/filiacao-assinatura"
import { reenviarLinkPeloPainel } from "@/lib/db/filiacao-ficha-online"
import { avaliarSolicitacao, marcarDesistenciaFicha, registrarContatoFicha, salvarPrazoAvaliacao } from "@/lib/db/filiacao-publica"
import { lerConfigPortal } from "@/lib/db/portal-partes"
import { enviarEmail } from "@/lib/email"
import { botaoEmail, caixaAviso, escaparHtml, paragrafo, textoSuave, tituloEmail } from "@/lib/email-layout"
import { oQueSeFazNoPortal } from "@/lib/portal-partes-constantes"
import { origemAtual } from "@/lib/tenant-url"
import { capitalizarNome } from "@/lib/texto"

/**
 * E-mail da avaliação (revisão da Filiação, item 26): no layout da entidade
 * (não mais "Confluir" no texto), com nome e motivo escapados, o que vem a
 * seguir conforme a etapa em que o cadastro ficou e o caminho do portal —
 * a pessoa entra com o CPF e, na primeira vez, recebe o código por e-mail.
 *
 * `noPortal`: o que se faz no portal (oQueSeFazNoPortal), já sem a
 * Contribuição e a Carteirinha quando a entidade as desabilitou.
 */
function emailDaAvaliacao(r: {
  aprovado?: boolean
  nome?: string | null
  condicao?: string | null
  empresa?: string | null
  motivo: string | null
  origem: string
  noPortal: string
}): { assunto: string; html: string } {
  const primeiro = (r.nome ?? "").trim().split(/\s+/)[0]
  const ola = paragrafo(primeiro ? `Olá, ${escaparHtml(capitalizarNome(primeiro))}!` : "Olá!")
  const portal = `${r.origem}/portal`
  const comoEntrar = textoSuave(
    "Para entrar, use o seu CPF. Na primeira vez, escolha receber o código por e-mail — ele chega neste endereço — e, se quiser, crie uma senha depois."
  )
  if (!r.aprovado) {
    return {
      assunto: "Sobre o seu pedido de filiação a {ENTIDADE}",
      html:
        tituloEmail("Pedido de filiação não aprovado") +
        ola +
        paragrafo("O seu pedido de filiação a {ENTIDADE} não foi aprovado.") +
        (r.motivo ? caixaAviso(`Motivo: ${escaparHtml(r.motivo)}`) : "") +
        paragrafo("Se tiver dúvidas ou quiser corrigir alguma informação, responda a este e-mail ou procure a entidade."),
    }
  }
  if (r.condicao === "Ativo") {
    return {
      assunto: "Boas-vindas: sua filiação a {ENTIDADE} está ativa",
      html:
        tituloEmail("Filiação aprovada") +
        ola +
        paragrafo("A sua filiação a {ENTIDADE} foi <strong>aprovada</strong> e já está ativa. Boas-vindas!") +
        paragrafo(`No portal do associado você ${r.noPortal}.`) +
        botaoEmail(portal, "Entrar no portal") +
        comoEntrar,
    }
  }
  const empresa = r.empresa ? `a <strong>${escaparHtml(r.empresa)}</strong>` : "a sua empresa"
  return {
    assunto: "Sua ficha de filiação a {ENTIDADE} foi aprovada",
    html:
      tituloEmail("Ficha aprovada") +
      ola +
      paragrafo("A sua ficha de filiação a {ENTIDADE} foi <strong>aprovada</strong>.") +
      paragrafo(
        `Agora a entidade informa ${empresa} para começar o desconto da mensalidade. Quando o primeiro desconto aparecer, a sua filiação fica ativa e você recebe outro e-mail.`
      ) +
      paragrafo("Enquanto isso, você acompanha cada etapa e fala com a entidade pelo portal:") +
      botaoEmail(portal, "Acompanhar a filiação") +
      comoEntrar,
  }
}

export async function avaliarSolicitacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")

  const id = String(formData.get("id") ?? "")
  if (!id) return { erro: "Solicitação inválida." }
  const aprovar = String(formData.get("decisao") ?? "") === "aprovar"
  const motivo = String(formData.get("motivo") ?? "").trim() || null

  const res = await avaliarSolicitacao(id, aprovar, motivo, sessao.usuario.id, {
    aceitarSemAssinatura: formData.get("aceitar_sem_assinatura") === "on",
  })
  if (res.erro) return { erro: res.erro }

  // Avisa o aspirante do resultado; a falha no envio aparece para quem avaliou.
  let envio: "ok" | "falhou" | "sem" = "sem"
  if (res.email) {
    // Só a aprovação já ativa diz o que há no portal: lê as partes só então.
    // Na dúvida (leitura que falhou), cita tudo, como as boas-vindas.
    const partes =
      res.aprovado && res.condicao === "Ativo" ? await lerConfigPortal().catch(() => null) : null
    const noPortal = oQueSeFazNoPortal({
      comContribuicao: partes?.partes.contribuicao.estado !== "desabilitada",
      comCarteirinha: partes?.partes.carteirinha.estado !== "desabilitada",
    })
    const { assunto, html } = emailDaAvaliacao({ ...res, motivo, origem: await origemAtual(), noPortal })
    const ok = await enviarEmail({
      processo: "filiados.solicitacao_resposta",
      email: res.email,
      nome: res.nome,
      assunto,
      html,
    }).catch(() => false)
    envio = ok ? "ok" : "falhou"
  }

  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/solicitacoes")
  revalidatePath(`/painel/filiados/solicitacoes/${id}`)
  redirect(
    `/painel/filiados/solicitacoes/${id}?${new URLSearchParams({
      avaliado: "1",
      email: envio,
      ...(res.aprovado && res.condicao ? { condicao: res.condicao } : {}),
    })}`
  )
}

const UUID_FICHA = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Quem parou no meio: reenviar o link, registrar contato ou marcar desistência. */
export async function acaoFichaParadaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(formData.get("id") ?? "")
  if (!UUID_FICHA.test(id)) return { erro: "Ficha inválida." }
  const acao = String(formData.get("acao") ?? "")
  const nota = String(formData.get("nota") ?? "")
  let r: { erro?: string; email?: string }
  let ok: string
  if (acao === "reenviar") {
    r = await reenviarLinkPeloPainel(id, sessao.usuario.id)
    ok = r.email ? `Link reenviado para ${r.email}.` : "Link reenviado."
  } else if (acao === "contato") {
    r = await registrarContatoFicha(id, nota, sessao.usuario.id)
    ok = "Contato registrado. A ficha volta aos avisos se continuar parada."
  } else if (acao === "desistencia") {
    r = await marcarDesistenciaFicha(id, nota)
    ok = "Marcada como desistência."
  } else {
    return { erro: "Ação inválida." }
  }
  if (r.erro) return { erro: r.erro }
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/solicitacoes")
  revalidatePath(`/painel/filiados/solicitacoes/${id}`)
  return { ok }
}

/** Como a ficha pode ser assinada: só no gov.br ou também na própria página. */
export async function salvarAssinaturaFichaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("filiacao_gestao")
  const valor = String(formData.get("valor") ?? "")
  if (valor !== "govbr" && valor !== "govbr_ou_confluir") return { erro: "Escolha uma das opções." }
  const { erro } = await salvarAssinaturaDaFicha(valor)
  if (erro) return { erro }
  revalidatePath("/painel/filiados/solicitacoes")
  return { ok: "Salvo." }
}

/** Prazo da entidade para avaliar a ficha enviada (dias corridos). */
export async function salvarPrazoAvaliacaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao("filiacao_gestao")
  const dias = Number(String(formData.get("dias") ?? "").trim())
  if (!Number.isInteger(dias) || dias < 1 || dias > 60) return { erro: "Informe um número de dias, de 1 a 60." }
  const { erro } = await salvarPrazoAvaliacao(dias)
  if (erro) return { erro }
  revalidatePath("/painel/filiados/solicitacoes", "layout")
  revalidatePath("/painel")
  return { ok: "Prazo salvo." }
}
