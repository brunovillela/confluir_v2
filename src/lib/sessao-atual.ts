import "server-only"

import { cache } from "react"
import { createClient as createSupabaseClient, type User } from "@supabase/supabase-js"

import { SUPABASE_URL } from "@/lib/env"
import { createClient } from "@/lib/supabase/server"
import { tenantAtual } from "@/lib/tenant"

/**
 * O usuário logado, validado no Auth UMA vez por renderização. As sessões de
 * src/lib/auth.ts (painel, portal, hotel e o alternador de áreas) e o carimbo
 * de auditoria do createAdminClient (authUserAtual, abaixo) dividem esta
 * mesma leitura. Antes eram duas, cada uma com cache próprio, e cada carga do
 * portal ia ao Auth duas vezes.
 *
 * O cache() do React só vale dentro de uma renderização. Nas actions e nas
 * rotas (entrar, sair, /auth/confirm) cada chamada lê de novo, como antes:
 * nenhum usuário de antes da entrada ou da saída é reaproveitado.
 *
 * Sem try/catch: nas sessões, um erro (fora de uma requisição, por exemplo)
 * sobe como sempre subiu. Quem precisa de null em vez de erro usa
 * authUserAtual.
 */
export const usuarioDaRequisicao = cache(async (): Promise<User | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user ?? null
})

/**
 * Quem está agindo nesta requisição — cacheado por request (React cache):
 * no máximo uma ida ao banco por requisição, e a ida ao Auth é a mesma das
 * sessões (usuarioDaRequisicao).
 *
 * Serve ao createAdminClient() para carimbar `x-confluir-usuario` em toda
 * consulta, que o trigger de auditoria lê (supabase/auditoria.sql). Fora de
 * uma requisição com sessão (cron, fluxo público, script) devolve null.
 */
export const authUserAtual = cache(async (): Promise<User | null> => {
  try {
    return await usuarioDaRequisicao()
  } catch {
    return null
  }
})

export const usuarioIdAtual = cache(async (): Promise<string | null> => {
  const user = await authUserAtual()
  if (!user) return null
  try {
    const service = createSupabaseClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data } = await service
      .from("usuarios")
      .select("id")
      .eq("auth_user_id", user.id)
      .eq("emp_proprietaria_id", await tenantAtual())
      .maybeSingle()
    return data?.id ? String(data.id) : null
  } catch {
    return null
  }
})
