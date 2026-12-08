import "server-only"

import { lerEmLotes, texto } from "@/lib/db/comum"
import {
  resumoAvaliacao,
  type RegistroDia,
  type ResumoAvaliacao,
} from "@/lib/oposicao-acompanhamento"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Leituras do acompanhamento (08/12/2026). A página da campanha recarrega a
 * cada filtro e avaliação: a leitura do gráfico pega só as colunas mínimas;
 * a trilha (mais pesada) fica só na área dos avaliadores.
 */

/** Registros (sem desistentes) para o gráfico dia a dia. */
export async function registrosDaCampanha(campanhaId: string): Promise<RegistroDia[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const linhas = await lerEmLotes((de, ate) =>
    admin
      .from("oposicao_opositor")
      .select("id, confirmado_em, filiacao_id")
      .eq("emp_proprietaria_id", emp)
      .eq("campanha_id", campanhaId)
      .neq("situacao", "desistente")
      .order("id")
      .range(de, ate)
  )
  return linhas.map((l) => ({ confirmadoEm: texto(l.confirmado_em), filiado: Boolean(l.filiacao_id) }))
}

export type AvaliacaoDaCampanha = ResumoAvaliacao & { nomes: Record<string, string> }

/** A área dos avaliadores: decisões vigentes por pessoa + o tempo, pela trilha. */
export async function avaliacaoDaCampanha(campanhaId: string, hoje: string): Promise<AvaliacaoDaCampanha> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [ops, eventos] = await Promise.all([
    lerEmLotes((de, ate) =>
      admin
        .from("oposicao_opositor")
        .select("id, situacao, avaliacao_avaliador_id, avaliacao_data, confirmado_em")
        .eq("emp_proprietaria_id", emp)
        .eq("campanha_id", campanhaId)
        .order("id")
        .range(de, ate)
    ),
    lerEmLotes((de, ate) =>
      admin
        .from("oposicao_eventos")
        .select("id, evento, opositor_id, usuario_id, created_at, detalhe")
        .eq("emp_proprietaria_id", emp)
        .eq("campanha_id", campanhaId)
        .in("evento", ["aprovada", "reprovada"])
        .order("id")
        .range(de, ate)
    ),
  ])
  const resumo = resumoAvaliacao(
    ops.map((o) => ({
      id: String(o.id),
      situacao: texto(o.situacao) ?? "nao_avaliada",
      avaliadorId: texto(o.avaliacao_avaliador_id),
      avaliadaEm: texto(o.avaliacao_data),
      confirmadoEm: texto(o.confirmado_em),
    })),
    eventos
      .filter((e) => texto(e.created_at))
      .map((e) => ({
        opositorId: texto(e.opositor_id),
        usuarioId: texto(e.usuario_id),
        criadoEm: String(e.created_at),
        aprovada: e.evento === "aprovada",
        // Lote e "encerrar sem carta" gravam o detalhe do lote na trilha.
        lote: /^(em lote|encerrada sem a carta)/.test(texto(e.detalhe) ?? ""),
      })),
    hoje
  )
  const ids = resumo.avaliadores.map((a) => a.usuarioId).filter((v): v is string => Boolean(v))
  const nomes: Record<string, string> = {}
  if (ids.length) {
    const { data } = await admin.from("usuarios").select("id, nome_completo, nome_guerra").in("id", ids)
    for (const u of data ?? []) {
      const nome = texto(u.nome_guerra) ?? texto(u.nome_completo)
      if (nome) nomes[String(u.id)] = nome
    }
  }
  return { ...resumo, nomes }
}
