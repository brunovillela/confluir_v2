import "server-only"

import { depoisDaResposta } from "@/lib/db/avisos"
import { texto } from "@/lib/db/comum"
import { createAdminClient } from "@/lib/supabase/admin"
import { situacaoPelasTarefas, type SituacaoDemanda } from "@/lib/nucleo-constantes"
import { tenantAtual } from "@/lib/tenant"

/**
 * SITUAÇÃO AUTOMÁTICA DA DEMANDA (28/12/2026). Ninguém escolhe a situação: ela
 * segue as tarefas (regra em situacaoPelasTarefas). Quem cria, conclui, move,
 * vincula, desvincula ou exclui tarefa chama sincronizarSituacaoDaDemanda.
 *
 * Demanda do portal: a conversa com o filiado também conta (A13) — só fica
 * Feito com a solicitação concluída, e sem tarefas quem manda é a conversa.
 */

/** A situação que as tarefas pedem hoje; null = sem tarefas numa demanda do portal, ou falha de leitura. */
export async function situacaoCalculada(
  demandaId: string
): Promise<{ situacao: SituacaoDemanda | null; totalTarefas: number }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const tarefas = () =>
    admin
      .from("demandas_check_tarefas")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("demanda_id", demandaId)
  const [total, feitas, fazendo, portal] = await Promise.all([
    tarefas(),
    tarefas().eq("concluido", true),
    tarefas().not("concluido", "is", true).not("iniciada_em", "is", null),
    admin
      .from("portal_atendimentos")
      .select("situacao")
      .eq("emp_proprietaria_id", emp)
      .eq("demanda_id", demandaId)
      .maybeSingle(),
  ])
  const erro = total.error ?? feitas.error ?? fazendo.error ?? portal.error
  if (erro) {
    console.error("situação da demanda:", erro.message)
    return { situacao: null, totalTarefas: total.count ?? 0 }
  }
  const contagem = { total: total.count ?? 0, concluidas: feitas.count ?? 0, emAndamento: fazendo.count ?? 0 }
  return {
    situacao: situacaoPelasTarefas(contagem, texto(portal.data?.situacao)),
    totalTarefas: contagem.total,
  }
}

/**
 * Depois de mexer numa tarefa: põe a demanda na situação que as tarefas pedem
 * e, se mudou, avisa quem segue, quem fez o pedido e o filiado do portal.
 */
export async function sincronizarSituacaoDaDemanda(demandaId: string | null | undefined, quem: string): Promise<void> {
  if (!demandaId) return
  const { situacao: nova } = await situacaoCalculada(demandaId)
  if (!nova) return
  const admin = await createAdminClient()
  // Só a linha que ainda está noutra situação: dois cliques juntos não avisam duas vezes.
  const { data, error } = await admin
    .from("demandas")
    .update({ situacao: nova, updated_at: new Date().toISOString() })
    .eq("id", demandaId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .or(`situacao.is.null,situacao.neq."${nova}"`)
    .select("id")
  if (error) {
    console.error("situação da demanda:", error.message)
    return
  }
  if (!data?.length) return

  // Importados aqui: estes módulos também chamam esta sincronização.
  const [{ avisarSituacaoAosSeguidores }, { avisarPedidoConcluido }, { sincronizarAtendimentoDaDemanda }] =
    await Promise.all([import("@/lib/db/seguidores"), import("@/lib/db/pedidos"), import("@/lib/db/portal-atendimentos")])
  depoisDaResposta(() => avisarSituacaoAosSeguidores(demandaId, nova, quem))
  if (nova === "Feito") depoisDaResposta(() => avisarPedidoConcluido(demandaId))
  await sincronizarAtendimentoDaDemanda(demandaId, nova)
}
