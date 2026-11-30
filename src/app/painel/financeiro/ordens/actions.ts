"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { registrarEvento } from "@/lib/db/ordens-ciclo"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * "Não é a mesma cobrança" (26/11/2026): quem paga conferiu o par de possível
 * duplicidade. O evento vai para as duas ordens (com a outra em dados.outra) e
 * o par sai do quadro, da fila e do aviso na ordem (ordensParecidas).
 */
export async function descartarDuplicidadeAction(formData: FormData): Promise<void> {
  const sessao = await requirePermissao("financeiro_pagamento")
  const a = String(formData.get("ordem_a") ?? "")
  const b = String(formData.get("ordem_b") ?? "")
  const motivo = String(formData.get("motivo") ?? "").trim()
  const voltar = String(formData.get("voltar") ?? "")
  // Só volta para dentro das ordens (nada de URL externa).
  const destino = /^\/painel\/financeiro\/ordens(\/|\?|$)/.test(voltar) && !voltar.includes("//") ? voltar : "/painel/financeiro/ordens"
  const com = (p: string) => `${destino}${destino.includes("?") ? "&" : "?"}${p}`
  if (!a || !b || a === b) redirect(com("duplicidade=erro"))
  if (motivo.length < 3) redirect(com("duplicidade=motivo"))

  const admin = await createAdminClient()
  const { data } = await admin
    .from("ordens_pagamento")
    .select("id, codigo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("id", [a, b])
  const codigo = new Map((data ?? []).map((o) => [String(o.id), String(o.codigo ?? "ordem")]))
  if (codigo.size !== 2) redirect(com("duplicidade=erro"))

  await registrarEvento(a, "duplicidade_descartada", sessao.usuario.id, `Não é a mesma cobrança de ${codigo.get(b)}: ${motivo}`, { outra: b })
  await registrarEvento(b, "duplicidade_descartada", sessao.usuario.id, `Não é a mesma cobrança de ${codigo.get(a)}: ${motivo}`, { outra: a })

  revalidatePath("/painel/financeiro")
  revalidatePath("/painel/financeiro/ordens")
  redirect(com("duplicidade=ok"))
}

/**
 * Desfazer a conferência (29/11/2026): marcada por engano, o par volta ao
 * quadro, à fila e ao aviso na ordem. O motivo fica na trilha das duas.
 */
export async function desfazerConferenciaDuplicidadeAction(formData: FormData): Promise<void> {
  const sessao = await requirePermissao("financeiro_pagamento")
  const a = String(formData.get("ordem_a") ?? "")
  const b = String(formData.get("ordem_b") ?? "")
  const motivo = String(formData.get("motivo") ?? "").trim()
  const voltar = a ? `/painel/financeiro/ordens/${encodeURIComponent(a)}` : "/painel/financeiro/ordens"
  if (!a || !b || a === b) redirect(`${voltar}?duplicidade=erro`)
  if (motivo.length < 3) redirect(`${voltar}?duplicidade=motivo`)

  const admin = await createAdminClient()
  const { data } = await admin
    .from("ordens_pagamento")
    .select("id, codigo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("id", [a, b])
  const codigo = new Map((data ?? []).map((o) => [String(o.id), String(o.codigo ?? "ordem")]))
  if (codigo.size !== 2) redirect(`${voltar}?duplicidade=erro`)

  await registrarEvento(a, "duplicidade_restaurada", sessao.usuario.id, `Pode ser a mesma cobrança de ${codigo.get(b)}: ${motivo}`, { outra: b })
  await registrarEvento(b, "duplicidade_restaurada", sessao.usuario.id, `Pode ser a mesma cobrança de ${codigo.get(a)}: ${motivo}`, { outra: a })

  revalidatePath("/painel/financeiro")
  revalidatePath("/painel/financeiro/ordens")
  revalidatePath(voltar)
  redirect(`${voltar}?duplicidade=desfeita`)
}
