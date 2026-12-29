import { requirePermissao } from "@/lib/auth"
import { respostaDaVersao } from "@/lib/db/documento-resposta"
import { versaoParaAbrir } from "@/lib/db/documentos-acesso"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

export const runtime = "nodejs"

/**
 * Abre a versão vigente do documento vinculado a uma atividade (o id é o do
 * vínculo). Quem cuida de Pessoal lê sem ter a área Documentos, como na tarefa;
 * o de acesso restrito só abre para quem está na lista dele.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sessao = await requirePermissao("pessoal_gestao")
  const { id } = await params
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Documento não encontrado.", { status: 404 })
  const admin = await createAdminClient()
  const { data } = await admin
    .from("pessoal_atividade_documentos")
    .select("documento_id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  const v = data ? await versaoParaAbrir(sessao, { documentoId: String(data.documento_id) }, { comoTarefa: true }) : null
  if (!v) return new Response("O documento não está em uso, não tem arquivo ou é de acesso restrito.", { status: 404 })
  return respostaDaVersao(v)
}
