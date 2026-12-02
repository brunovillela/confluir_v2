"use server"

import { revalidatePath } from "next/cache"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import {
  avancoAvisaFiliado,
  DATA_AO_ENTRAR,
  EM_ANDAMENTO_DESFILIACAO,
  EM_ANDAMENTO_FILIACAO,
  processoDaCondicao,
  proximaCondicao,
} from "@/lib/filiacao"
import { depoisDaResposta } from "@/lib/db/avisos"
import { avisarMudancasDeCondicao } from "@/lib/db/filiacao-condicao-avisos"
import { LIMITE_ETAPA_COMPLETA } from "@/lib/db/filiacao-etapas"
import { anotarNoProntuarioEmLote, invalidarCacheProntuarios } from "@/lib/db/prontuario"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function destino(formData: FormData, fallback: string): string {
  const raw = String(formData.get("redirect_to") ?? "")
  // Só caminhos internos do painel de filiados.
  return raw.startsWith("/painel/filiados/") ? raw : fallback
}

/**
 * Avança o filiado para a próxima condição da sua trilha (filiação ou
 * desfiliação), carimba a data do marco + `condicao_desde`, e registra um
 * apontamento no prontuário para auditoria. As condições finais (Ativo/Inativo)
 * também podem ser atingidas aqui; a conferência da remessa segue sendo o outro
 * caminho para elas.
 */
export async function avancarEtapa(formData: FormData): Promise<void> {
  const sessao = await requirePermissao("filiacao_gestao")

  const filiadoId = String(formData.get("filiado_id") ?? "")
  const volta = destino(formData, "/painel/filiados/acompanhamento")
  if (!UUID.test(filiadoId)) redirect(`${volta}?etapa=erro`)

  const admin = await createAdminClient()
  const emp = await tenantAtual()

  const { data: fil } = await admin
    .from("filiacoes")
    .select("id, filiacao_condicao")
    .eq("id", filiadoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!fil) redirect(`${volta}?etapa=erro`)

  const atual = fil.filiacao_condicao as string | null
  const proxima = proximaCondicao(atual)
  if (!proxima) redirect(`${volta}?etapa=fim`)

  const agora = new Date().toISOString()
  const patch: Record<string, unknown> = {
    filiacao_condicao: proxima,
    condicao_desde: agora,
  }
  const colData = DATA_AO_ENTRAR[proxima]
  if (colData) patch[colData] = agora

  const { error } = await admin
    .from("filiacoes")
    .update(patch)
    .eq("id", filiadoId)
    .eq("emp_proprietaria_id", emp)
  if (error) redirect(`${volta}?etapa=erro`)

  // Filiação ativa / desfiliação concluída avisam a pessoa (A58), depois da
  // resposta — se a caixa "avisar o filiado" ficou marcada (02/12/2026).
  const avisar = formData.get("avisar_filiado") !== null
  if (avisar) depoisDaResposta(() => avisarMudancasDeCondicao([{ id: filiadoId, anterior: atual, nova: proxima }]))

  // Trilha de auditoria no prontuário (best-effort — não bloqueia o avanço).
  await admin.from("filiacao_prontuario").insert({
    filiacao_id: filiadoId,
    data: agora,
    tipo:
      processoDaCondicao(proxima) === "desfiliacao"
        ? "Desfiliação"
        : "Filiação",
    descricao: `Etapa avançada: ${atual ?? "—"} → ${proxima}${
      avancoAvisaFiliado(atual, proxima) && !avisar ? " (sem aviso ao filiado)" : ""
    }`,
    diretor_funcionario_id: sessao.usuario.id,
    emp_proprietaria_id: emp,
    created_at: agora,
    modified_at: agora,
  })

  invalidarCachesDaFiliacao()
  invalidarCacheProntuarios()
  invalidarCachesDaFiliacao()
  revalidatePath("/painel/filiados")
  revalidatePath("/painel/filiados/acompanhamento")
  revalidatePath("/painel/filiados/lista")
  revalidatePath(`/painel/filiados/${filiadoId}`)
  redirect(`${volta}?etapa=ok`)
}

/**
 * Avança de uma vez os cadastros marcados de uma etapa (revisão da Filiação,
 * item 36). Só muda quem AINDA está na etapa da tela: quem outra pessoa já
 * avançou, ou saiu do processo, fica como está e entra na conta do resultado.
 */
export async function avancarEtapasEmLote(
  condicao: string,
  idsBrutos: string[],
  avisar: boolean
): Promise<{ ok?: string; erro?: string }> {
  const sessao = await requirePermissao("filiacao_gestao")
  const emAndamento = [...EM_ANDAMENTO_FILIACAO, ...EM_ANDAMENTO_DESFILIACAO] as string[]
  const proxima = emAndamento.includes(condicao) ? proximaCondicao(condicao) : null
  if (!proxima) return { erro: "Esta etapa não avança por aqui." }
  const ids = [...new Set(Array.isArray(idsBrutos) ? idsBrutos.map(String).filter((id) => UUID.test(id)) : [])]
  if (ids.length === 0) return { erro: "Marque ao menos um cadastro." }
  if (ids.length > LIMITE_ETAPA_COMPLETA) return { erro: `Avance até ${LIMITE_ETAPA_COMPLETA} cadastros por vez.` }

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const agora = new Date().toISOString()
  const patch: Record<string, unknown> = { filiacao_condicao: proxima, condicao_desde: agora }
  const colData = DATA_AO_ENTRAR[proxima]
  if (colData) patch[colData] = agora

  const feitos: string[] = []
  let falha: string | null = null
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await admin
      .from("filiacoes")
      .update(patch)
      .in("id", ids.slice(i, i + 100))
      .eq("emp_proprietaria_id", emp)
      .eq("filiacao_condicao", condicao)
      .not("filiacao_excluida", "is", true)
      .is("anonimizada_em", null)
      .select("id")
    if (error) {
      falha = mensagemErro(error)
      break
    }
    feitos.push(...(data ?? []).map((f) => String(f.id)))
  }

  if (feitos.length > 0) {
    const semAviso = avancoAvisaFiliado(condicao, proxima) && !avisar ? " (sem aviso ao filiado)" : ""
    await anotarNoProntuarioEmLote(
      feitos.map((id) => ({
        filiacaoId: id,
        tipo: processoDaCondicao(proxima) === "desfiliacao" ? "Desfiliação" : "Filiação",
        descricao: `Etapa avançada em lote: ${condicao} → ${proxima}${semAviso}`,
      })),
      sessao.usuario.id
    )
    if (avisar) depoisDaResposta(() => avisarMudancasDeCondicao(feitos.map((id) => ({ id, anterior: condicao, nova: proxima }))))
    invalidarCachesDaFiliacao()
    invalidarCacheProntuarios()
    revalidatePath("/painel/filiados")
    revalidatePath("/painel/filiados/acompanhamento")
    revalidatePath("/painel/filiados/lista")
  }
  const contagem = feitos.length === 1 ? "1 cadastro avançou" : `${feitos.length.toLocaleString("pt-BR")} cadastros avançaram`
  if (falha) return { erro: `${falha} Antes disso, ${contagem} para "${proxima}".` }
  const fora = ids.length - feitos.length
  return {
    ok: `${contagem} para "${proxima}".${fora > 0 ? ` ${fora} já não ${fora === 1 ? "estava" : "estavam"} nesta etapa.` : ""}`,
  }
}
