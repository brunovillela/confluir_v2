"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { quadroParaDiaria } from "@/lib/db/diarias-diretoria"
import {
  cancelarMinhaViagem,
  criarViagem,
  editarPedidoDoForm,
  lerBeneficiarioDoForm,
  lerEventoDoForm,
  lerItensDoForm,
  type NovaViagem,
} from "@/lib/db/viagens"
import { lerProjetoDoForm } from "@/lib/db/projetos"
import {
  avisarEquipeNovaViagem,
  avisarViajantePedidoPorOutro,
} from "@/lib/db/viagens-atendimento"
import { podeAcessar } from "@/lib/permissoes"
import { pedirAlteracao } from "@/lib/db/viagens-alteracoes"

function revalidar() {
  revalidatePath("/painel/perfil/viagens")
  revalidatePath("/painel/institucional/viagens", "layout")
}

export async function solicitarViagem(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const usuarioId = sessao.usuario.id as string
  const paraTerceiro = formData.get("para_quem") === "terceiro"
  if (
    !podeAcessar(sessao.permissoes, paraTerceiro ? "viagens_solicitar_terceiros" : "viagens_solicitar")
  ) {
    return {
      erro: paraTerceiro
        ? "Sua conta não tem permissão para pedir viagem para outra pessoa."
        : "Sua conta não tem permissão para pedir viagem.",
    }
  }

  const motivo = String(formData.get("motivo") ?? "").trim()
  if (!motivo) return { erro: "Descreva o motivo da viagem." }
  const lidos = lerItensDoForm(formData)
  if ("erro" in lidos) return { erro: lidos.erro }
  const evento = lerEventoDoForm(formData)
  if (formData.get("evento_id") === "__externo" && !evento.eventoExterno) {
    return { erro: "Informe o nome do evento externo." }
  }
  const projeto = await lerProjetoDoForm(formData)
  if ("erro" in projeto) return { erro: projeto.erro }

  let quem: Pick<NovaViagem, "beneficiarioTipo" | "beneficiarioUsuarioId" | "convidado"> & {
    departamentoDaPessoa: string | null
  }
  if (paraTerceiro) {
    const lido = await lerBeneficiarioDoForm(formData)
    if ("erro" in lido) return { erro: lido.erro }
    // Senão, quem só pede por terceiros pediria para si por este caminho.
    if (lido.beneficiarioUsuarioId === usuarioId) {
      return { erro: "Para viajar você mesmo, escolha “Para mim”." }
    }
    quem = lido
  } else {
    // Mesma régua das diárias: funcionário com vínculo em vigor ou diretor em
    // exercício.
    const quadro = await quadroParaDiaria(usuarioId)
    if (!quadro) {
      return {
        erro: "Só funcionários com vínculo em vigor ou diretores em exercício pedem viagem para si.",
      }
    }
    quem = {
      beneficiarioTipo: quadro.quadro,
      beneficiarioUsuarioId: usuarioId,
      departamentoDaPessoa: quadro.departamentoId,
    }
  }

  const { erro, id } = await criarViagem({
    beneficiarioTipo: quem.beneficiarioTipo,
    beneficiarioUsuarioId: quem.beneficiarioUsuarioId,
    convidado: quem.convidado,
    solicitanteId: usuarioId,
    departamentoId:
      String(formData.get("departamento_id") ?? "").trim() || quem.departamentoDaPessoa,
    ...evento,
    projetoId: projeto.projetoId,
    motivo,
    itens: lidos.itens,
  })
  if (erro || !id) return { erro: erro ?? "Não foi possível registrar a viagem." }

  // Aviso à equipe (Configurações): falha de e-mail não desfaz o pedido.
  await avisarEquipeNovaViagem(id).catch((e) => console.error("Aviso de viagem nova:", e))
  // Pedido para outra pessoa: quem viaja fica sabendo.
  await avisarViajantePedidoPorOutro(id).catch((e) =>
    console.error("Aviso a quem viaja:", e)
  )
  revalidar()
  redirect(`/painel/perfil/viagens/${id}?salvo=1`)
}

export async function cancelarViagemAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const { erro } = await cancelarMinhaViagem(
    String(formData.get("id") ?? ""),
    sessao.usuario.id as string
  )
  if (erro) return { erro }
  revalidar()
  return { ok: "Viagem cancelada." }
}

/** Quem viaja (ou quem pediu) corrige o pedido enquanto a equipe não começou. */
export async function editarMinhaViagemAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = String(formData.get("viagem_id") ?? "")
  const r = await editarPedidoDoForm(id, formData, { usuarioId: sessao.usuario.id as string, gestao: false })
  if (r.erro) return { erro: r.erro }
  revalidar()
  revalidatePath(`/painel/perfil/viagens/${id}`)
  redirect(`/painel/perfil/viagens/${id}?editado=1`)
}

/** Depois que o atendimento começou: pede alteração ou cancelamento à equipe. */
export async function pedirAlteracaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = String(formData.get("viagem_id") ?? "")
  const tipo = formData.get("tipo") === "cancelamento" ? "cancelamento" : "alteracao"
  const { erro } = await pedirAlteracao(id, tipo, String(formData.get("texto") ?? ""), sessao.usuario.id as string)
  if (erro) return { erro }
  revalidar()
  revalidatePath(`/painel/perfil/viagens/${id}`)
  revalidatePath(`/painel/institucional/viagens/${id}`)
  return {
    ok:
      tipo === "cancelamento"
        ? "Pedido de cancelamento enviado à equipe de viagens. Você recebe a resposta por aqui."
        : "Pedido de alteração enviado à equipe de viagens. Você recebe a resposta por aqui.",
  }
}
