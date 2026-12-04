import "server-only"

import {
  categoriaDoTipo,
  diaDeSP,
  somarDias,
  type CategoriaAtendimento,
  type RespostaPortalBase,
} from "@/lib/atendimentos-relatorio"
import type { Permissoes } from "@/lib/permissoes"
import { esquemaAusente, lerEmLotes } from "@/lib/db/comum"
import { podeVerAtendimento } from "@/lib/db/portal-atendimentos"
import { listarTodosProntuarios, type ApontamentoGeral } from "@/lib/db/prontuario"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Atendimentos aos filiados registrados no prontuário (tipos Atendimento e
 * Autoatendimento) e as respostas da equipe no portal — a base da lista e do
 * relatório por atendente em Filiados › Atendimentos. As regras de conta
 * ficam em lib/atendimentos-relatorio.ts.
 */

export type AtendimentoRegistrado = ApontamentoGeral & {
  categoria: CategoriaAtendimento
  /** Dia do atendimento em Brasília (data do apontamento ou, sem ela, a do registro). */
  dia: string
}

export async function atendimentosRegistrados(): Promise<{ disponivel: boolean; itens: AtendimentoRegistrado[] }> {
  const { disponivel, apontamentos } = await listarTodosProntuarios()
  const itens: AtendimentoRegistrado[] = []
  for (const a of apontamentos) {
    const categoria = categoriaDoTipo(a.tipo)
    const quando = a.data ?? a.created_at
    if (!categoria || !quando) continue
    itens.push({ ...a, categoria, dia: diaDeSP(quando) })
  }
  return { disponivel, itens }
}

/**
 * Respostas que cada pessoa da equipe escreveu nas solicitações do portal de
 * `de` a `ate`. Só conta os assuntos que `permissoes` lê (saúde só para a
 * equipe de saúde). Marcos do sistema não têm usuário e ficam de fora.
 */
export async function respostasNoPortal(
  permissoes: Permissoes | null,
  de: string,
  ate: string
): Promise<RespostaPortalBase[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  type Msg = { atendimento_id: string; autor_usuario_id: string; autor_nome: string | null; created_at: string }
  let data: Msg[]
  try {
    data = await lerEmLotes<Msg>((i, f) =>
      admin
        .from("portal_atendimentos_mensagens")
        .select("atendimento_id, autor_usuario_id, autor_nome, created_at")
        .eq("emp_proprietaria_id", emp)
        .eq("autor", "entidade")
        .not("autor_usuario_id", "is", null)
        // Folga de um dia nas pontas: o corte exato é pelo dia em Brasília.
        .gte("created_at", `${somarDias(de, -1)}T00:00:00Z`)
        .lte("created_at", `${somarDias(ate, 1)}T23:59:59Z`)
        .order("id", { ascending: true })
        .range(i, f)
    )
  } catch (e) {
    if (!esquemaAusente(e as { code?: string })) console.error("atendimentos (respostas no portal):", e)
    return []
  }
  const ids = [...new Set((data ?? []).map((m) => String(m.atendimento_id)))]
  const assuntos = new Map<string, string>()
  for (let i = 0; i < ids.length; i += 150) {
    const { data: at } = await admin
      .from("portal_atendimentos")
      .select("id, assunto")
      .eq("emp_proprietaria_id", emp)
      .in("id", ids.slice(i, i + 150))
    for (const a of at ?? []) assuntos.set(String(a.id), String(a.assunto))
  }
  const nomes = await nomesAtuais([...new Set((data ?? []).map((m) => String(m.autor_usuario_id)))])
  const out: RespostaPortalBase[] = []
  for (const m of data ?? []) {
    const assunto = assuntos.get(String(m.atendimento_id))
    if (!assunto || !podeVerAtendimento(permissoes, assunto)) continue
    const dia = diaDeSP(String(m.created_at))
    if (dia < de || dia > ate) continue
    const id = String(m.autor_usuario_id)
    out.push({ dia, atendenteId: id, atendenteNome: nomes.get(id) ?? (m.autor_nome ? String(m.autor_nome) : null) })
  }
  return out
}

/** O nome de hoje (nome de guerra, senão o completo), o mesmo que o prontuário mostra. */
async function nomesAtuais(ids: string[]): Promise<Map<string, string>> {
  const nomes = new Map<string, string>()
  if (ids.length === 0) return nomes
  const admin = await createAdminClient()
  for (let i = 0; i < ids.length; i += 100) {
    const { data } = await admin.from("usuarios").select("id, nome_completo, nome_guerra").in("id", ids.slice(i, i + 100))
    for (const u of data ?? []) {
      const nome = u.nome_guerra ?? u.nome_completo
      if (nome) nomes.set(String(u.id), String(nome))
    }
  }
  return nomes
}
