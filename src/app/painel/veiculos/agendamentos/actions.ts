"use server"

import { comParametro, voltarSeguro } from "@/lib/voltar-lista"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao, requireSessaoPainel } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import {
  atenderAgendamento,
  cancelarAgendamento,
  criarAgendamento,
  editarAgendamento,
  editarMovimentacao,
  excluirMovimentacao,
  negarAgendamento,
  registrarDevolucao,
  registrarRetirada,
  reservarParaTerceiro,
} from "@/lib/db/veiculos"
import { instanteSP, parseHodometro } from "@/lib/veiculos-constantes"

/**
 * Quem faz o quê (decisão do Bruno, 2026-09-10):
 * • CONDUTOR — solicita, edita e cancela a própria solicitação no painel
 *   inicial. Basta a sessão: a aptidão (cadastro autorizado, CNH em dia) é
 *   checada na camada de dados, não por permissão do módulo.
 * • RECEPÇÃO (`veiculos_recepcao`, ou gestão) — atende/transfere veículo,
 *   nega, cancela qualquer solicitação e registra SAÍDA e DEVOLUÇÃO do veículo
 *   na página do veículo. Também SOLICITA EM NOME de outra pessoa (18/09): um
 *   diretor ou funcionário pede, e a recepção reserva para ele.
 */

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function dataISO(valor: string): string | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? valor : null
}

const UUID = /^[0-9a-f-]{36}$/i

/** Para onde voltar depois de salvar — só caminhos internos do painel. */
function destino(formData: FormData, padrao: string): string {
  const v = texto(formData, "voltar")
  return v.startsWith("/painel") ? v : padrao
}

function comSalvo(caminho: string): string {
  // Antes da âncora: "?salvo=1#reg-…" volta à linha em que se clicou.
  return comParametro(caminho, "salvo")
}

function revalidar(veiculoId?: string) {
  revalidatePath("/painel")
  revalidatePath("/painel/veiculos")
  revalidatePath("/painel/veiculos/agendamentos")
  if (veiculoId) revalidatePath(`/painel/veiculos/${veiculoId}`)
}

// ── Condutor ───────────────────────────────────────────────────────────────

export async function solicitarVeiculoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const motivo = texto(formData, "motivo")
  const destinoViagem = texto(formData, "destino")
  const dataRetirada = dataISO(texto(formData, "data_retirada"))
  const sede = texto(formData, "sede")
  if (!motivo) return { erro: "Informe o motivo.", campo: "motivo" }
  if (!destinoViagem) return { erro: "Informe o destino.", campo: "destino" }
  if (!dataRetirada) return { erro: "Informe a data de retirada.", campo: "data_retirada" }
  if (!sede) return { erro: "Informe a sede de retirada.", campo: "sede" }

  const { erro } = await criarAgendamento({
    condutor_usuario_id: sessao.usuario.id,
    motivo,
    destino: destinoViagem,
    data_retirada: dataRetirada,
    data_retorno: dataISO(texto(formData, "data_retorno")),
    sede_retirada: sede,
  })
  if (erro) return { erro }
  revalidar()
  redirect(comSalvo(destino(formData, "/painel")))
}

export async function editarAgendamentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = texto(formData, "agendamento_id")
  const motivo = texto(formData, "motivo")
  const destinoViagem = texto(formData, "destino")
  const dataRetirada = dataISO(texto(formData, "data_retirada"))
  const sede = texto(formData, "sede")
  if (!UUID.test(id)) return { erro: "Solicitação inválida." }
  if (!motivo) return { erro: "Informe o motivo.", campo: "motivo" }
  if (!destinoViagem) return { erro: "Informe o destino.", campo: "destino" }
  if (!dataRetirada) return { erro: "Informe a data de retirada.", campo: "data_retirada" }
  if (!sede) return { erro: "Informe a sede de retirada.", campo: "sede" }

  const { erro } = await editarAgendamento(id, sessao.usuario.id, {
    motivo,
    destino: destinoViagem,
    data_retirada: dataRetirada,
    data_retorno: dataISO(texto(formData, "data_retorno")),
    sede_retirada: sede,
  })
  if (erro) return { erro }
  revalidar()
  redirect(comSalvo(destino(formData, "/painel")))
}

/** O condutor cancela a própria solicitação (fica como cancelada). */
export async function cancelarAgendamentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requireSessaoPainel()
  const id = texto(formData, "agendamento_id")
  if (!UUID.test(id)) return { erro: "Solicitação inválida." }
  const { erro } = await cancelarAgendamento(id, sessao.usuario.id)
  if (erro) return { erro }
  revalidar()
  redirect(comSalvo(destino(formData, "/painel")))
}

// ── Recepção ───────────────────────────────────────────────────────────────

const RECEPCAO = ["veiculos_gestao"]

/** A recepção solicita (e pode já reservar o veículo) em nome de outra pessoa. */
export async function reservarParaTerceiroAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const condutorId = texto(formData, "condutor_usuario_id")
  const motivo = texto(formData, "motivo")
  const destinoViagem = texto(formData, "destino")
  const dataRetirada = dataISO(texto(formData, "data_retirada"))
  const sede = texto(formData, "sede")
  const veiculoId = texto(formData, "veiculo_id")
  if (!UUID.test(condutorId)) return { erro: "Escolha para quem é a reserva.", campo: "condutor_usuario_id" }
  if (!motivo) return { erro: "Informe o motivo.", campo: "motivo" }
  if (!destinoViagem) return { erro: "Informe o destino.", campo: "destino" }
  if (!dataRetirada) return { erro: "Informe a data de retirada.", campo: "data_retirada" }
  if (!sede) return { erro: "Informe a sede de retirada.", campo: "sede" }

  const { erro, atendida } = await reservarParaTerceiro(
    {
      condutor_usuario_id: condutorId,
      motivo,
      destino: destinoViagem,
      data_retirada: dataRetirada,
      data_retorno: dataISO(texto(formData, "data_retorno")),
      sede_retirada: sede,
      veiculo_id: UUID.test(veiculoId) ? veiculoId : null,
    },
    sessao.usuario.id
  )
  if (erro) return { erro }
  revalidar(UUID.test(veiculoId) ? veiculoId : undefined)
  return {
    ok: atendida
      ? "Reserva registrada com o veículo — a pessoa foi avisada."
      : "Solicitação registrada na fila — a pessoa foi avisada.",
  }
}

/** Atende (vincula veículo) ou transfere o veículo de uma solicitação. */
export async function atenderAgendamentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const id = texto(formData, "agendamento_id")
  const veiculoId = texto(formData, "veiculo_id")
  if (!UUID.test(id)) return { erro: "Solicitação inválida." }
  if (!UUID.test(veiculoId)) return { erro: "Escolha o veículo.", campo: "veiculo_id" }
  const { erro } = await atenderAgendamento(id, veiculoId, sessao.usuario.id)
  if (erro) return { erro }
  revalidar(veiculoId)
  redirect(comSalvo(destino(formData, "/painel/veiculos/agendamentos")))
}

export async function negarAgendamentoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const id = texto(formData, "agendamento_id")
  const motivo = texto(formData, "motivo")
  if (!UUID.test(id)) return { erro: "Solicitação inválida." }
  if (!motivo) return { erro: "Informe o motivo da negativa.", campo: "motivo" }
  const { erro } = await negarAgendamento(id, sessao.usuario.id, motivo)
  if (erro) return { erro }
  revalidar()
  redirect(comSalvo(destino(formData, "/painel/veiculos/agendamentos")))
}

/** A recepção cancela qualquer solicitação em aberto; o condutor é avisado. */
export async function cancelarAgendamentoRecepcaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const id = texto(formData, "agendamento_id")
  if (!UUID.test(id)) return { erro: "Solicitação inválida." }
  const { erro } = await cancelarAgendamento(id, sessao.usuario.id, {
    gestao: true,
    motivo: texto(formData, "motivo") || null,
  })
  if (erro) return { erro }
  revalidar()
  redirect(comSalvo(destino(formData, "/painel/veiculos/agendamentos")))
}

/** SAÍDA do veículo — registrada pela recepção na página do veículo. */
export async function registrarSaidaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const veiculoId = texto(formData, "veiculo_id")
  const condutorId = texto(formData, "condutor_usuario_id")
  const agendamentoId = texto(formData, "agendamento_id")
  const hodometro = parseHodometro(texto(formData, "hodometro"))
  const sede = texto(formData, "sede")
  if (!UUID.test(veiculoId)) return { erro: "Veículo inválido." }
  if (!UUID.test(condutorId)) return { erro: "Escolha o condutor.", campo: "condutor_usuario_id" }
  if (hodometro === null || hodometro < 0) {
    return { erro: "Informe o hodômetro na saída.", campo: "hodometro" }
  }
  if (!sede) return { erro: "Informe a sede de saída.", campo: "sede" }
  const previsao = texto(formData, "previsao_retorno")
  if (previsao && !dataISO(previsao)) {
    return { erro: "Previsão de retorno inválida." }
  }

  const { erro } = await registrarRetirada({
    agendamento_id: UUID.test(agendamentoId) ? agendamentoId : null,
    veiculo_id: veiculoId,
    condutor_usuario_id: condutorId,
    hodometro,
    sede,
    motivo: texto(formData, "motivo") || null,
    destino: texto(formData, "destino") || null,
    previsao_retorno: previsao || null,
    registrado_por_id: sessao.usuario.id,
    kmConfirmado: formData.get("confirmar_km") === "on",
  })
  if (erro) return { erro }
  revalidar(veiculoId)
  redirect(comSalvo(destino(formData, `/painel/veiculos/${veiculoId}`)))
}

/** Gestão da frota corrige uma movimentação já lançada. */
export async function editarMovimentacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("veiculos_gestao")
  const id = texto(formData, "movimentacao_id")
  const veiculoId = texto(formData, "veiculo_id")
  if (!UUID.test(id)) return { erro: "Movimentação inválida." }
  const numeroOuNulo = (campo: string) => {
    const v = texto(formData, campo)
    if (!v) return { valor: null, invalido: false }
    const n = parseHodometro(v)
    return { valor: n, invalido: n === null || n < 0 }
  }
  const hodRet = numeroOuNulo("hodometro_retirada")
  const hodDev = numeroOuNulo("hodometro_devolucao")
  if (hodRet.invalido) return { erro: "Hodômetro da saída inválido." }
  if (hodDev.invalido) return { erro: "Hodômetro da devolução inválido." }
  const dataRet = texto(formData, "data_retirada")
  const dataDev = texto(formData, "data_devolucao")
  const previsao = texto(formData, "previsao_retorno")
  if (dataRet && !dataISO(dataRet)) return { erro: "Data da saída inválida." }
  if (dataDev && !dataISO(dataDev)) return { erro: "Data da devolução inválida." }
  if (previsao && !dataISO(previsao)) return { erro: "Previsão de retorno inválida." }
  if (!dataRet) return { erro: "Informe a data da saída." }
  const horaRet = texto(formData, "hora_retirada")
  const horaDev = texto(formData, "hora_devolucao")
  if (horaRet && !/^\d{2}:\d{2}$/.test(horaRet)) return { erro: "Hora da saída inválida." }
  if (horaDev && !/^\d{2}:\d{2}$/.test(horaDev)) return { erro: "Hora da devolução inválida." }
  const condutor = texto(formData, "condutor_usuario_id")

  const { erro } = await editarMovimentacao(id, {
    condutor_usuario_id: UUID.test(condutor) ? condutor : null,
    data_retirada: dataRet,
    retirada_em: instanteSP(dataRet, horaRet),
    devolucao_em: instanteSP(dataDev, horaDev),
    hodometro_retirada: hodRet.valor,
    sede_retirada: texto(formData, "sede_retirada") || null,
    destino: texto(formData, "destino") || null,
    previsao_retorno: previsao || null,
    data_devolucao: dataDev || null,
    hodometro_devolucao: hodDev.valor,
    sede_devolucao: texto(formData, "sede_devolucao") || null,
    observacao_retorno: texto(formData, "observacao_retorno") || null,
  })
  if (erro) return { erro }
  revalidar(UUID.test(veiculoId) ? veiculoId : undefined)
  if (UUID.test(veiculoId)) revalidatePath(`/painel/veiculos/${veiculoId}/historico`)
  redirect(
    comSalvo(
      destino(
        formData,
        UUID.test(veiculoId) ? `/painel/veiculos/${veiculoId}/historico` : "/painel/veiculos"
      )
    )
  )
}

/** Gestão da frota exclui uma movimentação lançada por engano. */
export async function excluirMovimentacaoAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  await requirePermissao("veiculos_gestao")
  const id = texto(formData, "movimentacao_id")
  if (!UUID.test(id)) return { erro: "Movimentação inválida." }
  if (texto(formData, "confirmacao") !== "EXCLUIR") {
    return { erro: "Digite EXCLUIR para confirmar." }
  }
  const { veiculoId, agendamentoReaberto, erro } = await excluirMovimentacao(id)
  if (erro) return { erro }
  revalidar(veiculoId)
  if (veiculoId) revalidatePath(`/painel/veiculos/${veiculoId}/historico`)
  if (!veiculoId) redirect("/painel/veiculos")
  const lista = `/painel/veiculos/${veiculoId}/historico`
  let volta = comParametro(voltarSeguro(texto(formData, "voltar"), lista, lista), "excluida")
  if (agendamentoReaberto) volta = comParametro(volta, "agendamento")
  redirect(volta)
}

/** DEVOLUÇÃO do veículo — registrada pela recepção. */
export async function registrarEntradaAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("veiculos_recepcao", RECEPCAO)
  const movimentacaoId = texto(formData, "movimentacao_id")
  const veiculoId = texto(formData, "veiculo_id")
  const hodometro = parseHodometro(texto(formData, "hodometro"))
  const sede = texto(formData, "sede")
  if (!UUID.test(movimentacaoId)) return { erro: "Movimentação inválida." }
  if (hodometro === null || hodometro < 0) {
    return { erro: "Informe o hodômetro na devolução." }
  }
  if (!sede) return { erro: "Informe a sede de devolução." }

  const { erro } = await registrarDevolucao({
    movimentacao_id: movimentacaoId,
    hodometro,
    sede,
    observacao: texto(formData, "observacao") || null,
    kmConfirmado: formData.get("confirmar_km") === "on",
    registradoPorId: sessao.usuario.id,
  })
  if (erro) return { erro }
  revalidar(UUID.test(veiculoId) ? veiculoId : undefined)
  redirect(
    comSalvo(
      destino(
        formData,
        UUID.test(veiculoId) ? `/painel/veiculos/${veiculoId}` : "/painel/veiculos/agendamentos"
      )
    )
  )
}
