"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { concluirPedido, confirmarEmailDoPedido, iniciarDesfiliacaoDoPedido } from "@/lib/db/filiacao-pedidos-portal"

/**
 * Pedidos do portal tratados pela ficha do filiado (revisão da Filiação,
 * itens 32 e 34): iniciar a desfiliação pedida, ou marcar o pedido como
 * tratado ou arquivado, com a anotação.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function voltar(filiadoId: string, resultado: string, origem: string | null): never {
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados/pedidos-portal")
  revalidatePath(`/painel/filiados/${filiadoId}`)
  if (origem === "lista") redirect(`/painel/filiados/pedidos-portal?pedido=${resultado}`)
  redirect(`/painel/filiados/${filiadoId}?pedidoPortal=${resultado}#pedidos-portal`)
}

export async function iniciarDesfiliacaoPedidoAction(fd: FormData): Promise<void> {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(fd.get("pedido_id") ?? "")
  const filiadoId = String(fd.get("filiado_id") ?? "")
  if (!UUID.test(id) || !UUID.test(filiadoId)) redirect("/painel/filiados/pedidos-portal")
  const { erro } = await iniciarDesfiliacaoDoPedido(id, sessao.usuario.id as string)
  voltar(filiadoId, erro ? `erro:${encodeURIComponent(erro)}` : "desfiliacao", String(fd.get("origem") ?? "") || null)
}

/**
 * E-mail informado na Oposição que aguardava a equipe (15/12/2026): vai para
 * a ficha e passa a valer para a Área do associado e as votações.
 */
export async function confirmarEmailPedidoAction(fd: FormData): Promise<void> {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(fd.get("pedido_id") ?? "")
  const filiadoId = String(fd.get("filiado_id") ?? "")
  if (!UUID.test(id) || !UUID.test(filiadoId)) redirect("/painel/filiados/pedidos-portal")
  const { erro, aviso } = await confirmarEmailDoPedido(id, sessao.usuario.id as string)
  voltar(
    filiadoId,
    erro ? `erro:${encodeURIComponent(erro)}` : aviso ? `aviso:${encodeURIComponent(aviso)}` : "email",
    String(fd.get("origem") ?? "") || null
  )
}

export async function concluirPedidoAction(fd: FormData): Promise<void> {
  const sessao = await requirePermissao("filiacao_gestao")
  const id = String(fd.get("pedido_id") ?? "")
  const filiadoId = String(fd.get("filiado_id") ?? "")
  const situacao = String(fd.get("situacao") ?? "") === "arquivado" ? "arquivado" : "aplicado"
  const resolucao = String(fd.get("resolucao") ?? "").trim().slice(0, 500)
  if (!UUID.test(id) || !UUID.test(filiadoId)) redirect("/painel/filiados/pedidos-portal")
  const texto =
    resolucao ||
    (situacao === "aplicado" ? "Cadastro e vínculo atualizados pela equipe." : "Arquivado sem anotação.")
  const { erro } = await concluirPedido(id, situacao, texto, sessao.usuario.id as string)
  voltar(filiadoId, erro ? `erro:${encodeURIComponent(erro)}` : situacao, String(fd.get("origem") ?? "") || null)
}
