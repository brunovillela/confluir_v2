"use server"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { MOTIVO_DESFILIACAO, TITULO_DESFILIACAO } from "@/app/portal/primeiro-acesso/regras"
import { getSessaoPainel, requireSessaoPortal } from "@/lib/auth"
import { motivoDesfiliacaoValido, rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { pedidoPendente, registrarPedidoPortal } from "@/lib/db/filiacao-pedidos-portal"
import { abrirAtendimento } from "@/lib/db/portal-atendimentos"
import { bloqueioDaParte, opcoesDaParte } from "@/lib/db/portal-partes"
import { opcoesPadrao } from "@/lib/portal-partes-constantes"
import { type EstadoForm } from "@/lib/contas"
import {
  confirmouDesistencia,
  linkDesistencia,
  registrarDesistenciaColetiva,
} from "@/lib/db/desistencia-coletiva"
import { podeAcessar } from "@/lib/permissoes"
import { getVisualizacaoPortal, requireVisualizacaoPortal } from "@/lib/visualizacao-filiado"

/**
 * Desistência da FILIAÇÃO COLETIVA pela área do filiado — só é permitida a
 * quem está na condição "Em processo de filiação coletiva" e DENTRO do prazo.
 * A regra (e a gravação) mora em lib/db/desistencia-coletiva.ts, a mesma do
 * link de desistência sem login: o pedido entra na trilha NORMAL de
 * desfiliação (o empregador precisa ser avisado), não some do sistema.
 */
export async function desistirFiliacaoColetiva(
  _prev: EstadoForm,
  fd: FormData
): Promise<EstadoForm> {
  const { filiado, preview } = await requireVisualizacaoPortal()
  if (preview) {
    return { erro: "Visualização da gestão é somente leitura." }
  }
  if (!confirmouDesistencia(fd.get("confirmacao"))) {
    return { erro: "Digite CONFIRMO para concluir o pedido.", campo: "confirmacao" }
  }

  const { erro } = await registrarDesistenciaColetiva(filiado.filiacaoId, "portal")
  if (erro) return { erro }

  invalidarCachesDaFiliacao()
  revalidatePath("/portal/desfiliacao")
  revalidatePath("/portal/cadastro")
  revalidatePath("/painel/filiados/coletivas")
  // Meu cadastro mostra a confirmação junto da trilha da desfiliação (A26).
  redirect("/portal/cadastro?salvo=desfiliacao")
}

/**
 * Link de desistência do filiado em visualização, para a gestão copiar e
 * mandar ao trabalhador (quem não tem e-mail no cadastro não recebe o e-mail
 * do processo). Só na
 * visualização "Ver como filiado" e só para quem cuida da filiação.
 */
export async function linkDesistenciaAction(): Promise<{ erro?: string; link?: string }> {
  const { filiado, preview } = await requireVisualizacaoPortal()
  if (!preview) return { erro: "Disponível só para a gestão." }
  const painel = await getSessaoPainel()
  if (!painel || !podeAcessar(painel.permissoes, "filiacao_gestao", ["assembleias"])) {
    return { erro: "Sem permissão para gerar o link de desistência." }
  }
  return linkDesistencia(filiado.filiacaoId)
}

/**
 * Pedido de desfiliação pelo portal (revisão da Filiação, item 32): abre o
 * atendimento (onde a conversa segue, como antes) e grava o pedido
 * estruturado, com o motivo em lista fechada, para a equipe iniciar a
 * desfiliação pela ficha — o motivo vai para os vínculos, e o churn deixa de
 * ficar sem motivo.
 *
 * A opção da entidade (Área do associado › Minha filiação › formulário do
 * pedido pelo portal) vale também aqui, não só na página: uma aba aberta
 * antes de a entidade desligá-la, ou um envio repetido, não abre o pedido.
 */
export async function pedirDesfiliacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  // Sessão REAL do associado: na visualização da gestão nada é enviado (a
  // gestão não pede a desfiliação por ele, nem grava em nome de quem vê).
  if ((await getVisualizacaoPortal())?.preview) return { erro: "Visualização da gestão é somente leitura." }
  const { filiado } = await requireSessaoPortal()
  const motivo = String(fd.get("motivo_desfiliacao") ?? "")
  if (!motivoDesfiliacaoValido(motivo) || motivo === "falecimento") {
    return { erro: "Escolha o motivo da desfiliação.", campo: "motivo_desfiliacao" }
  }
  if (fd.get("confirmo") !== "on") return { erro: "Marque a confirmação para enviar o pedido.", campo: "confirmo" }
  const detalhe = String(fd.get("detalhe") ?? "").trim().replace(/\s+/g, " ").slice(0, 500) || null
  // Direito do associado: o primeiro acesso pendente não barra; o Atendimento suspenso, sim.
  const recusa = await bloqueioDaParte("atendimento", undefined, { ignorarPrimeiroAcesso: true }).catch(() => null)
  if (recusa) return { erro: recusa }
  // A mesma folga da página: na dúvida (leitura que falhou), vale o de sempre.
  // A mensagem se explica sozinha — a aba aberta antes da mudança ainda mostra
  // o texto antigo, e O sindicato pode estar fora do menu; ao recarregar, a
  // página traz a orientação da entidade e o contato.
  const opcoes = await opcoesDaParte("desfiliacao").catch(() => opcoesPadrao("desfiliacao"))
  if (!opcoes.solicitacao_online) {
    return {
      erro: "A entidade não recebe mais o pedido de desfiliação pelo portal. Recarregue a página para ver como pedir.",
    }
  }
  if (await pedidoPendente(filiado.filiacaoId, "desfiliacao")) {
    return { erro: "Você já tem um pedido de desfiliação em andamento. Acompanhe pelo Atendimento." }
  }
  const at = await abrirAtendimento({
    cpf: filiado.cpf,
    filiacaoId: filiado.filiacaoId,
    nome: filiado.nome_completo,
    email: filiado.email,
    assunto: "cadastro",
    titulo: TITULO_DESFILIACAO,
    texto: `Peço a minha desfiliação. Motivo: ${rotuloMotivoDesfiliacao(motivo)}.${detalhe ? ` ${detalhe}` : ""}`,
    anexo: null,
    // O formulário não tem assunto: "Cadastro" vale mesmo fora da lista que a
    // entidade oferece no Atendimento (sem isso, o pedido era recusado com
    // "Escolha outro assunto" e a pessoa não tinha como pedir).
    assuntoDoSistema: true,
  })
  if (at.erro || !at.id) return { erro: at.erro ?? "Não foi possível enviar o pedido. Tente de novo." }
  const r = await registrarPedidoPortal({
    filiacaoId: filiado.filiacaoId,
    tipo: "desfiliacao",
    dados: { motivo, detalhe },
    atendimentoId: at.id,
  })
  if (r.erro) console.error("[portal/desfiliacao] pedido estruturado não gravado:", r.erro)
  revalidatePath("/portal/atendimento")
  revalidatePath("/portal/desfiliacao")
  redirect(`/portal/atendimento/${at.id}?aberta=1&motivo=${MOTIVO_DESFILIACAO}`)
}
