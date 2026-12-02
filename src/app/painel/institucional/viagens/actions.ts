"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  criarViagem,
  editarPedidoDoForm,
  lerBeneficiarioDoForm,
  lerEventoDoForm,
  lerItensDoForm,
} from "@/lib/db/viagens"
import { lerProjetoDoForm, vincularViagemAoProjeto } from "@/lib/db/projetos"
import {
  avisarViajantePedidoPorOutro,
  concluirAtendimento,
  encerrarViagem,
  iniciarAtendimento,
  registrarReservaItem,
} from "@/lib/db/viagens-atendimento"
import { parseMoedaBR } from "@/lib/valores"
import { resolverAlteracao } from "@/lib/db/viagens-alteracoes"


const CHAVE = "viagens_gestao"

/**
 * A equipe lança a viagem em nome de outra pessoa: diretor sem conta
 * (só 2 dos 35 têm login), funcionário, ou convidado de evento.
 */
export async function lancarViagem(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)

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

  const quem = await lerBeneficiarioDoForm(formData)
  if ("erro" in quem) return { erro: quem.erro }

  const { erro, id } = await criarViagem({
    beneficiarioTipo: quem.beneficiarioTipo,
    beneficiarioUsuarioId: quem.beneficiarioUsuarioId,
    convidado: quem.convidado,
    solicitanteId: sessao.usuario.id as string,
    departamentoId:
      String(formData.get("departamento_id") ?? "").trim() || quem.departamentoDaPessoa,
    ...evento,
    projetoId: projeto.projetoId,
    motivo,
    itens: lidos.itens,
  })
  if (erro) return { erro }
  // Lançado pela gestão: quem viaja (com conta) fica sabendo.
  if (id) {
    await avisarViajantePedidoPorOutro(id).catch((e) =>
      console.error("Aviso a quem viaja:", e)
    )
  }

  revalidatePath("/painel/institucional/viagens", "layout")
  revalidatePath("/painel/perfil/viagens")
  redirect(`/painel/institucional/viagens/${id}?salvo=1`)
}

// ── Atendimento ────────────────────────────────────────────────────────────

function revalidarViagem(id: string) {
  revalidatePath("/painel/institucional/viagens", "layout")
  revalidatePath(`/painel/institucional/viagens/${id}`)
  revalidatePath("/painel/perfil/viagens")
  revalidatePath(`/painel/perfil/viagens/${id}`)
}

export async function iniciarAtendimentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const id = String(formData.get("id") ?? "")
  const { erro } = await iniciarAtendimento(id, sessao.usuario.id as string)
  if (erro) return { erro }
  revalidarViagem(id)
  return { ok: "Atendimento iniciado." }
}

export async function salvarReservaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  // "1.500" é mil e quinhentos (antes virava R$ 1,50); "1.234,56" e "1234.56" seguem valendo.
  const valorBruto = String(formData.get("valor") ?? "").replace(/\s|R\$/g, "")
  const valor = valorBruto ? (parseMoedaBR(valorBruto) ?? Number.NaN) : null
  const voucher = formData.get("voucher")
  const { erro, viagemId, aplicados, avisados } = await registrarReservaItem(
    String(formData.get("item_id") ?? ""),
    {
      fornecedorId: String(formData.get("fornecedor_id") ?? "").trim() || null,
      localizador: String(formData.get("localizador") ?? "").trim() || null,
      reservaDescricao: String(formData.get("reserva_descricao") ?? "").trim() || null,
      valor,
      voucher: voucher instanceof File ? voucher : null,
      removerVoucher: formData.get("remover_voucher") === "on",
      partida: String(formData.get("reserva_partida") ?? "").trim() || null,
      chegada: String(formData.get("reserva_chegada") ?? "").trim() || null,
      chegadaData: String(formData.get("reserva_chegada_data") ?? "").trim() || null,
      endereco: String(formData.get("reserva_endereco") ?? "").trim() || null,
      aplicarAosOutros: formData.get("aplicar_outros") === "on",
      avisarAlteracao: formData.get("avisar_alteracao") === "on",
    },
    sessao.usuario.id as string
  )
  if (erro) return { erro }
  if (viagemId) revalidarViagem(viagemId)
  const partes = ["Reserva gravada"]
  if (aplicados) partes.push(`copiada para mais ${aplicados} ${aplicados === 1 ? "item" : "itens"}`)
  if (avisados !== undefined) {
    partes.push(avisados ? `aviso da alteração enviado por e-mail (${avisados})` : "aviso da alteração no sino e no Telegram")
  }
  return { ok: `${partes.join(" — ")}.` }
}

export async function concluirAtendimentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const id = String(formData.get("id") ?? "")
  const { erro, avisados } = await concluirAtendimento(id, sessao.usuario.id as string)
  if (erro) return { erro }
  revalidarViagem(id)
  return {
    ok: avisados
      ? `Viagem atendida — ${avisados} e-mail${avisados === 1 ? "" : "s"} de aviso enviado${avisados === 1 ? "" : "s"}.`
      : "Viagem atendida. Nenhum e-mail saiu: quem viaja pode não ter e-mail cadastrado, não ter ligado o e-mail de viagens em Meu perfil → Avisos, ou o envio falhou. Se precisar, mande o bilhete por fora.",
  }
}

export async function encerrarViagemAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const id = String(formData.get("id") ?? "")
  const como = formData.get("como") === "recusada" ? "recusada" : "cancelada"
  const { erro } = await encerrarViagem(
    id,
    como,
    String(formData.get("motivo") ?? ""),
    sessao.usuario.id as string
  )
  if (erro) return { erro }
  revalidarViagem(id)
  return { ok: como === "recusada" ? "Pedido recusado e avisado." : "Viagem cancelada e avisada." }
}

/** Liga ao projeto a viagem sem projeto: as passagens e hospedagens entram no gasto dele. */
export async function vincularProjetoViagemAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao(CHAVE)
  const id = String(formData.get("viagem_id") ?? "")
  const projetoId = String(formData.get("projeto_id") ?? "")
  const r = await vincularViagemAoProjeto(id, projetoId)
  if (r.erro) return { erro: r.erro }
  revalidarViagem(id)
  revalidatePath(`/painel/ferramentas/projetos/${projetoId}`)
  return { ok: r.ok }
}

/** A equipe corrige o pedido (datas, trechos, departamento, evento) enquanto ele está aberto. */
export async function editarViagemGestaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const id = String(formData.get("viagem_id") ?? "")
  const r = await editarPedidoDoForm(id, formData, { usuarioId: sessao.usuario.id as string, gestao: true })
  if (r.erro) return { erro: r.erro }
  revalidarViagem(id)
  redirect(`/painel/institucional/viagens/${id}?editado=1`)
}

/** Responde ao pedido de alteração ou cancelamento de quem viaja. */
export async function resolverAlteracaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(CHAVE)
  const { erro, viagemId } = await resolverAlteracao(
    String(formData.get("alteracao_id") ?? ""),
    String(formData.get("resposta") ?? ""),
    sessao.usuario.id as string
  )
  if (erro) return { erro }
  if (viagemId) revalidarViagem(viagemId)
  return { ok: "Pedido marcado como resolvido — quem pediu foi avisado." }
}
