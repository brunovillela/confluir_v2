import "server-only"

import { ATENDIMENTO_ABERTO } from "@/lib/atendimento-constantes"
import { janelasOnline } from "@/lib/db/votacao-sem-link"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * O que está em uso agora e pesa na escolha do estado de uma parte (avisos
 * nos cartões da Área do associado). Leituras pequenas, que LANÇAM o erro:
 * devolver 0 esconderia o aviso, e o gestor leria "nada em uso" (desabilitar
 * a Contribuição com cobrança Pix em aberto, por exemplo). A página lê cada
 * uma por leiturasDaPagina (src/lib/falhas-de-leitura.ts): a falha vai ao
 * log, o cartão diz "Não foi possível conferir agora" e a página nunca cai.
 */

/** Cobranças Pix em aberto: o QR delas só aparece em Contribuição. */
export async function cobrancasPixEmAberto(): Promise<number> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("filiacao_cobrancas")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "aberta")
  if (error) throw new Error(mensagemErro(error))
  return count ?? 0
}

/**
 * Vagas da lista de espera oferecidas e ainda no prazo: a reserva está
 * guardada e só se confirma com a Hospedagem (e o portal) habilitada — pelo
 * portal ou pelo link do e-mail. Suspender ou desabilitar agora faz a vaga
 * vencer sem que o associado consiga confirmá-la.
 */
export async function vagasOferecidasEmAberto(): Promise<{ total: number; primeiraVence: string | null }> {
  const admin = await createAdminClient()
  const { data, count, error } = await admin
    .from("hospedagem_espera")
    .select("oferta_expira_em", { count: "exact" })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "oferecida")
    .gt("oferta_expira_em", new Date().toISOString())
    .order("oferta_expira_em", { ascending: true })
    .limit(1)
  if (error) throw new Error(mensagemErro(error))
  return { total: count ?? 0, primeiraVence: (data?.[0]?.oferta_expira_em as string | null) ?? null }
}

/**
 * Solicitações do Atendimento ainda abertas (aberta, em andamento ou
 * respondida): com o Atendimento desabilitado, o associado deixa de vê-las no
 * portal e as respostas da equipe não chegam a ele — nem por e-mail. Quem
 * ainda está com a filiação ou a desfiliação em andamento continua vendo a
 * conversa na página de acompanhamento (meusAtendimentos não olha o estado da
 * parte), mas só se voltar a ela.
 */
export async function atendimentosEmAberto(): Promise<number> {
  const admin = await createAdminClient()
  const { count, error } = await admin
    .from("portal_atendimentos")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("situacao", ATENDIMENTO_ABERTO)
  if (error) throw new Error(mensagemErro(error))
  return count ?? 0
}

/** Rodadas com o voto pela internet aberto agora (apuração não encerrada). */
export async function votacoesOnlineAbertas(): Promise<number> {
  const admin = await createAdminClient()
  // lancarErro: a falha não vira "nenhuma aberta" (ver o cabeçalho).
  const janelas = await janelasOnline({ client: admin, emp: await tenantAtual() }, { lancarErro: true })
  return janelas.filter((j) => j.aberta).length
}
