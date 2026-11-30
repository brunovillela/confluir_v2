import "server-only"

import { alcadaDe, usuariosComPermissao } from "@/lib/db/avisos"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { normalizarPreferencias } from "@/lib/telegram-eventos"

/**
 * APROVADORES QUE NÃO RECEBEM O AVISO (30/11/2026). Os avisos nascem
 * desligados (07/10) e a auditoria de 30/11 achou 4 dos 5 aprovadores do
 * SINDIPETRO-NF sem o aviso "Ordem de pagamento entrou na sua alçada" em
 * nenhum canal — o lembrete da ordem vencida não chegava a quem pode aprovar.
 *
 * "Recebe" = o aviso ligado num canal que de fato entrega: Telegram com a
 * conta vinculada, e-mail com endereço, ou celular (Web Push).
 */
export type AprovadorAviso = {
  id: string
  nome: string
  alcada: number
  custeio: boolean
  contratos: boolean
  canais: string[]
}

const EVENTO = "pendencia_aprovacao" as const

export async function aprovadoresEAvisos(): Promise<AprovadorAviso[]> {
  const tenantId = await tenantAtual()
  const client = await createAdminClient()
  const avaliadores = (await usuariosComPermissao("aquisicoes_avaliacoes", ["financeiro_pagamento"], { client, tenantId })).filter(
    (a) => alcadaDe(a.permissoes) > 0
  )
  if (!avaliadores.length) return []
  const ids = avaliadores.map((a) => a.id)
  const completo = await client
    .from("usuarios")
    .select("id, email, telegram_chat_id, notif_email_prefs, telegram_notif_prefs, push_notif_prefs")
    .in("id", ids)
  const linhas = (
    completo.error
      ? (await client.from("usuarios").select("id, email, telegram_chat_id, notif_email_prefs, telegram_notif_prefs").in("id", ids)).data
      : completo.data
  ) as Record<string, unknown>[] | null
  const porId = new Map((linhas ?? []).map((u) => [String(u.id), u]))
  return avaliadores
    .map((a) => {
      const u = porId.get(a.id) ?? {}
      const p = a.permissoes as Record<string, unknown>
      const canais: string[] = []
      if (u.telegram_chat_id && normalizarPreferencias(u.telegram_notif_prefs)[EVENTO]) canais.push("Telegram")
      if (u.email && normalizarPreferencias(u.notif_email_prefs)[EVENTO]) canais.push("E-mail")
      if (normalizarPreferencias(u.push_notif_prefs)[EVENTO]) canais.push("Celular")
      return {
        id: a.id,
        nome: a.nome ?? "(sem nome)",
        alcada: alcadaDe(a.permissoes),
        custeio: p.custeio_institucional_autorizacao === true,
        contratos: p.aquisicoes_contratos_autorizacao === true,
        canais,
      }
    })
    .sort((x, y) => y.alcada - x.alcada || x.nome.localeCompare(y.nome, "pt-BR"))
}
