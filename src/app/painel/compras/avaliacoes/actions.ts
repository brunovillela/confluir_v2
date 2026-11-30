"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { type EstadoForm } from "@/lib/contas"
import { alcadaDoUsuario, avaliarOrdemCompra } from "@/lib/db/compras"

export async function avaliarOrdemAction(
  _prev: EstadoForm,
  formData: FormData
): Promise<EstadoForm> {
  const sessao = await requirePermissao("aquisicoes_avaliacoes")

  const ordemId = String(formData.get("ordem_id") ?? "")
  if (!ordemId) return { erro: "Ordem inválida." }
  const aprovar = String(formData.get("decisao") ?? "") === "aprovar"
  const observacao = String(formData.get("observacao") ?? "").trim() || null

  const { erro } = await avaliarOrdemCompra(
    ordemId,
    sessao.usuario.id,
    alcadaDoUsuario(sessao.permissoes),
    aprovar,
    observacao
  )
  if (erro) return { erro }

  revalidatePath("/painel/compras/avaliacoes")
  revalidatePath("/painel/compras")
  revalidatePath("/painel")
  // Volta para a tela de origem (aba Coordenação do painel), só dentro do painel.
  const voltar = String(formData.get("voltar") ?? "")
  if (/^\/painel(\/[\w/-]*)?$/.test(voltar.split("?")[0])) {
    redirect(`${voltar}${voltar.includes("?") ? "&" : "?"}salvo=1`)
  }
  redirect("/painel/compras/avaliacoes?salvo=1")
}

/**
 * Gestão pede a um aprovador que ligue o aviso de ordens na alçada (30/11/2026):
 * vai no sino dele, com o link para Meu perfil → Avisos.
 */
export async function pedirAvisoAprovacaoAction(formData: FormData): Promise<void> {
  await requirePermissao("gestao_sistema")
  const usuarioId = String(formData.get("usuario_id") ?? "")
  if (usuarioId) {
    const { aprovadoresEAvisos } = await import("@/lib/db/aprovadores-avisos")
    const alvo = (await aprovadoresEAvisos()).find((a) => a.id === usuarioId)
    if (alvo && alvo.canais.length === 0) {
      const { criarNotificacao } = await import("@/lib/db/notificacoes")
      await criarNotificacao({
        usuarioId,
        texto:
          "Você aprova ordens de pagamento, mas não recebe o aviso quando uma ordem entra na sua alçada ou vence sem autorização. Ligue “Ordem de pagamento entrou na sua alçada” em Meu perfil → Avisos (Telegram, e-mail ou celular).",
        link: "/painel/perfil/avisos",
      })
    }
  }
  revalidatePath("/painel/compras/avaliacoes")
  redirect("/painel/compras/avaliacoes?pedido=1#avisos-aprovadores")
}
