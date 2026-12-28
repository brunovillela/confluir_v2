import { requireSessaoPainel } from "@/lib/auth"
import { respostaDaVersao } from "@/lib/db/documento-resposta"
import { versaoParaAbrir } from "@/lib/db/documentos-acesso"
import { tarefaDaConversa } from "@/lib/db/tarefa-conversa"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

export const runtime = "nodejs"

/**
 * Abre o procedimento da tarefa (a versão vigente do documento). Fica no
 * Meu perfil, fora do módulo Ferramentas: quem executa a tarefa lê o roteiro
 * mesmo sem a permissão de Documentos — basta poder ver a tarefa (as mesmas
 * regras da conversa). O documento de acesso restrito só abre para quem está
 * na lista dele.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requireSessaoPainel()
  const { id } = await params
  const tarefa = await tarefaDaConversa(id, { id: String(sessao.usuario.id), permissoes: sessao.permissoes })
  if (!tarefa) return new Response("Você não tem acesso a esta tarefa.", { status: 403 })
  const admin = await createAdminClient()
  const { data } = await admin
    .from("demandas_check_tarefas")
    .select("procedimento_id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const v = data?.procedimento_id ? await versaoParaAbrir(sessao, { documentoId: String(data.procedimento_id) }, { comoTarefa: true }) : null
  if (!v) return new Response("O procedimento desta tarefa não está em uso, não tem arquivo ou é de acesso restrito.", { status: 404 })
  return respostaDaVersao(v)
}
