"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import { obterHomologacao, type Homologacao } from "@/lib/db/juridico"
import {
  definirModoDesfiliacao,
  desfazerDesfiliacao,
  desfiliar,
  dispensarDesfiliacao,
  reabrirProposta,
} from "@/lib/db/juridico-homologacao"
import { FALECIMENTO, modoDesfiliacaoValido } from "@/lib/juridico-homologacao"

/**
 * Decisões sobre a filiação que nascem de uma homologação. Mexem no cadastro
 * do filiado, então pedem a Gestão da filiação, mesmo quando a tela é a do
 * Jurídico.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim()

async function abrir(fd: FormData): Promise<{ h?: Homologacao; usuarioId: string; erro?: string }> {
  const sessao = await requirePermissao("filiacao_gestao")
  const usuarioId = String(sessao.usuario.id)
  const id = texto(fd, "id")
  const h = UUID.test(id) ? await obterHomologacao(id) : null
  return h ? { h, usuarioId } : { usuarioId, erro: "Homologação não encontrada." }
}

function revalidar(h: Homologacao) {
  revalidatePath("/painel/filiados/homologacoes")
  revalidatePath("/painel/juridico/homologacoes")
  revalidatePath(`/painel/juridico/homologacoes/${h.id}`)
  if (h.filiado_id) revalidatePath(`/painel/filiados/${h.filiado_id}`)
}

export async function confirmarDesfiliacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { h, usuarioId, erro } = await abrir(fd)
  if (!h) return { erro }
  const vinculoId = texto(fd, "vinculo_id")
  const data = texto(fd, "data")
  const destino = texto(fd, "destino")
  if (!UUID.test(vinculoId)) return { erro: "Escolha o vínculo a encerrar." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data da desfiliação." }
  if (destino !== "inativar" && destino !== "manter") return { erro: "Escolha o que acontece com a condição da pessoa." }
  if (destino === "inativar" && h.motivo === FALECIMENTO) return { erro: "Rescisão por falecimento: mude a condição para Falecido na ficha." }
  const r = await desfiliar(h, { vinculoId, data, inativar: destino === "inativar", obs: texto(fd, "obs").slice(0, 1000) || null }, "confirmacao", usuarioId)
  if (r.erro) return { erro: r.erro }
  revalidar(h)
  return { ok: r.inativou ? "Vínculo encerrado. A pessoa passou a Inativo." : "Vínculo encerrado. A condição da pessoa não mudou." }
}

export async function dispensarDesfiliacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { h, usuarioId, erro } = await abrir(fd)
  if (!h) return { erro }
  const obs = texto(fd, "obs").slice(0, 1000)
  if (!obs) return { erro: "Diga por que o vínculo continua aberto." }
  const r = await dispensarDesfiliacao(h, obs, usuarioId)
  if (r.erro) return { erro: r.erro }
  revalidar(h)
  return { ok: "O vínculo continua aberto e a proposta saiu da lista." }
}

export async function desfazerDesfiliacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const { h, usuarioId, erro } = await abrir(fd)
  if (!h) return { erro }
  const r = h.desfiliacao_situacao === "dispensada" ? await reabrirProposta(h.id) : await desfazerDesfiliacao(h, usuarioId)
  if (r.erro) return { erro: r.erro }
  revalidar(h)
  return { ok: h.desfiliacao_situacao === "dispensada" ? "Proposta reaberta." : "Desfiliação desfeita: o vínculo e a condição voltaram ao que eram." }
}

export async function definirModoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao("filiacao_gestao")
  const modo = texto(fd, "modo")
  if (!modoDesfiliacaoValido(modo)) return { erro: "Escolha uma das opções." }
  const r = await definirModoDesfiliacao(modo)
  if (r.erro) return { erro: r.erro }
  revalidatePath("/painel/filiados/homologacoes")
  revalidatePath("/painel/juridico/homologacoes", "layout")
  return { ok: "Opção salva." }
}
