import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { rotuloMotivoDesfiliacao } from "@/lib/churn-constantes"
import { hojeSP } from "@/lib/db/comum"
import { invalidarCachesDaFiliacao } from "@/lib/db/filiacao-caches"
import { homologacoesPorIds, nomesDeUsuarios, obterHomologacao, type Homologacao } from "@/lib/db/juridico"
import { anotarNoProntuario } from "@/lib/db/prontuario"
import { mensagemErro } from "@/lib/erro-amigavel"
import { formatarData } from "@/lib/formato"
import {
  decidirAutomatica,
  modoDesfiliacaoValido,
  motivoDaDesfiliacao,
  type Candidato,
  type ModoDesfiliacao,
  type Verba,
} from "@/lib/juridico-homologacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Homologação completa: verbas, irregularidades e a desfiliação que nasce
 * dela. As mudanças no cadastro passam por funções do banco (vínculo, condição
 * e homologação mudam juntos). Passar de Ativo a Inativo por aqui NÃO manda
 * aviso à pessoa: só a trilha de desfiliação avisa (filiacao-condicao-avisos).
 */

type Resposta = { erro?: string }
type Ambiente = { client: SupabaseClient; emp: string }
const ambienteAtual = async (): Promise<Ambiente> => ({ client: await createAdminClient(), emp: await tenantAtual() })

// ── Verbas ───────────────────────────────────────────────────────────────────

export async function listarVerbas(homologacaoId: string): Promise<Verba[]> {
  const { data, error } = await (await createAdminClient())
    .from("juridico_homologacao_verbas")
    .select("verba, descricao, valor_termo, valor_devido")
    .eq("homologacao_id", homologacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("ordem")
  if (error) throw new Error(`Falha ao ler as verbas: ${mensagemErro(error)}`)
  const numero = (v: unknown) => (v === null || v === undefined ? null : Number(v))
  return (data ?? []).map((v) => ({
    verba: String(v.verba),
    descricao: (v.descricao as string | null) ?? null,
    valor_termo: numero(v.valor_termo),
    valor_devido: numero(v.valor_devido),
  }))
}

export async function salvarVerbas(homologacaoId: string, verbas: Verba[]): Promise<Resposta> {
  const { error } = await (await createAdminClient()).rpc("homologacao_verbas_salvar", {
    p_emp: await tenantAtual(),
    p_homologacao: homologacaoId,
    p_verbas: verbas,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Irregularidades ──────────────────────────────────────────────────────────

export type Irregularidade = {
  id: string
  tipo: string
  detalhe: string | null
  valor_estimado: number | null
  situacao: "aberta" | "resolvida" | "sem_solucao"
  valor_recuperado: number | null
  resolucao: string | null
  resolvida_em: string | null
  registradaPor: string | null
}

export async function listarIrregularidades(homologacaoId: string): Promise<Irregularidade[]> {
  const { data, error } = await (await createAdminClient())
    .from("juridico_homologacao_irregularidades")
    .select("id, tipo, detalhe, valor_estimado, situacao, valor_recuperado, resolucao, resolvida_em, registrada_por")
    .eq("homologacao_id", homologacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("created_at")
  if (error) throw new Error(`Falha ao ler as irregularidades: ${mensagemErro(error)}`)
  const nomes = await nomesDeUsuarios((data ?? []).map((i) => String(i.registrada_por ?? "")).filter(Boolean))
  return (data ?? []).map((i) => ({
    id: String(i.id),
    tipo: String(i.tipo),
    detalhe: i.detalhe as string | null,
    valor_estimado: i.valor_estimado === null ? null : Number(i.valor_estimado),
    situacao: i.situacao as Irregularidade["situacao"],
    valor_recuperado: i.valor_recuperado === null ? null : Number(i.valor_recuperado),
    resolucao: i.resolucao as string | null,
    resolvida_em: i.resolvida_em as string | null,
    registradaPor: nomes.get(String(i.registrada_por)) ?? null,
  }))
}

export async function criarIrregularidade(
  homologacaoId: string,
  dados: { tipo: string; detalhe: string | null; valor_estimado: number | null },
  usuarioId: string
): Promise<Resposta> {
  const { error } = await (await createAdminClient()).from("juridico_homologacao_irregularidades").insert({
    ...dados,
    homologacao_id: homologacaoId,
    emp_proprietaria_id: await tenantAtual(),
    registrada_por: usuarioId,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

/** Encerra (resolvida ou sem solução) ou reabre. */
export async function mudarIrregularidade(
  homologacaoId: string,
  id: string,
  dados: { situacao: Irregularidade["situacao"]; valor_recuperado: number | null; resolucao: string | null },
  usuarioId: string
): Promise<Resposta> {
  const aberta = dados.situacao === "aberta"
  const { data, error } = await (await createAdminClient())
    .from("juridico_homologacao_irregularidades")
    .update({ ...dados, resolvida_em: aberta ? null : hojeSP(), resolvida_por: aberta ? null : usuarioId })
    .eq("id", id)
    .eq("homologacao_id", homologacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Irregularidade não encontrada. Recarregue a página." }
}

export async function excluirIrregularidade(homologacaoId: string, id: string): Promise<Resposta> {
  const { error } = await (await createAdminClient())
    .from("juridico_homologacao_irregularidades")
    .delete()
    .eq("id", id)
    .eq("homologacao_id", homologacaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Opção da entidade ────────────────────────────────────────────────────────

/** Sem configuração gravada, propõe e espera a confirmação. */
export async function modoDesfiliacao(amb?: Ambiente): Promise<ModoDesfiliacao> {
  const { client, emp } = amb ?? (await ambienteAtual())
  const { data, error } = await client
    .from("juridico_configuracoes")
    .select("homologacao_desfiliacao")
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (error) throw new Error(`Falha ao ler a opção da entidade: ${mensagemErro(error)}`)
  const v = String(data?.homologacao_desfiliacao ?? "")
  return modoDesfiliacaoValido(v) ? v : "confirmacao"
}

export async function definirModoDesfiliacao(modo: ModoDesfiliacao): Promise<Resposta> {
  const { error } = await (await createAdminClient())
    .from("juridico_configuracoes")
    .upsert({ emp_proprietaria_id: await tenantAtual(), homologacao_desfiliacao: modo }, { onConflict: "emp_proprietaria_id" })
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Desfiliação ──────────────────────────────────────────────────────────────

type LinhaCandidato = Candidato & { homologacao_id: string }

async function lerCandidatos(homologacaoId: string | null, amb?: Ambiente): Promise<LinhaCandidato[]> {
  const { client, emp } = amb ?? (await ambienteAtual())
  const { data, error } = await client.rpc("homologacao_desfiliacao_candidatos", {
    p_emp: emp,
    p_homologacao: homologacaoId,
  })
  if (error) throw new Error(`Falha ao procurar vínculos abertos: ${mensagemErro(error)}`)
  return (data ?? []) as LinhaCandidato[]
}

export const candidatosDaHomologacao = (id: string): Promise<Candidato[]> => lerCandidatos(id)

export type Proposta = { homologacao: Homologacao; candidatos: Candidato[] }

/** Homologações com vínculo aberto a encerrar, da demissão mais recente para a mais antiga. */
export async function propostasDeDesfiliacao(): Promise<Proposta[]> {
  if ((await modoDesfiliacao()) === "desligada") return []
  const porHomologacao = new Map<string, Candidato[]>()
  for (const c of await lerCandidatos(null)) porHomologacao.set(c.homologacao_id, [...(porHomologacao.get(c.homologacao_id) ?? []), c])
  const lista = (await homologacoesPorIds([...porHomologacao.keys()])).map((homologacao) => ({
    homologacao,
    candidatos: porHomologacao.get(homologacao.id) ?? [],
  }))
  const quando = (p: Proposta) => p.homologacao.data_demissao ?? p.homologacao.data ?? ""
  return lista.sort((a, b) => quando(b).localeCompare(quando(a)))
}

export async function contarPropostas(amb?: Ambiente): Promise<number> {
  if ((await modoDesfiliacao(amb)) === "desligada") return 0
  return new Set((await lerCandidatos(null, amb)).map((c) => c.homologacao_id)).size
}

export async function desfiliar(
  h: Homologacao,
  dados: { vinculoId: string; data: string; inativar: boolean; obs: string | null },
  modo: "confirmacao" | "automatica",
  usuarioId: string
): Promise<Resposta & { inativou?: boolean }> {
  const motivo = motivoDaDesfiliacao(h.motivo)
  const { data, error } = await (await createAdminClient()).rpc("homologacao_desfiliar", {
    p_emp: await tenantAtual(),
    p_homologacao: h.id,
    p_vinculo: dados.vinculoId,
    p_data: dados.data,
    p_motivo: motivo,
    p_inativar: dados.inativar,
    p_modo: modo,
    p_usuario: usuarioId,
    p_obs: dados.obs,
  })
  if (error) return { erro: mensagemErro(error) }
  const r = data as { filiado_id: string; inativados: string[] }
  invalidarCachesDaFiliacao()
  const inativados = new Set(r.inativados)
  for (const filiacaoId of new Set([r.filiado_id, ...r.inativados])) {
    await anotarNoProntuario({
      filiacaoId,
      tipo: "Desfiliação",
      descricao: [
        `Vínculo com ${h.empregador ?? "a empresa"} encerrado em ${formatarData(dados.data)} pela homologação de ${formatarData(h.data)}`,
        modo === "automatica" ? " (regra automática da entidade)" : "",
        `; motivo: ${rotuloMotivoDesfiliacao(motivo)}.`,
        inativados.has(filiacaoId) ? " Ativo → Inativo." : "",
        dados.obs ? ` ${dados.obs}` : "",
      ].join(""),
      usuarioId,
      homologacaoId: h.id,
    })
  }
  return { inativou: inativados.size > 0 }
}

/**
 * Depois de salvar a homologação, no modo automático. Nunca impede o
 * salvamento: o que não deu para fazer continua como proposta.
 */
export async function aplicarRegraAutomatica(id: string, usuarioId: string): Promise<"feita" | "falhou" | null> {
  try {
    if ((await modoDesfiliacao()) !== "automatica") return null
    const h = await obterHomologacao(id)
    if (!h || h.desfiliacao_situacao) return null
    const d = decidirAutomatica({ ...h, legado: Boolean(h.bubble_id) }, await lerCandidatos(id))
    if (!d.agir) return null
    const r = await desfiliar(h, { ...d, obs: null }, "automatica", usuarioId)
    if (r.erro) {
      console.error("[homologação] desfiliação automática:", r.erro)
      return "falhou"
    }
    return "feita"
  } catch (e) {
    console.error("[homologação] desfiliação automática:", e)
    return "falhou"
  }
}

export async function desfazerDesfiliacao(h: Homologacao, usuarioId: string): Promise<Resposta> {
  const { data, error } = await (await createAdminClient()).rpc("homologacao_desfiliacao_desfazer", {
    p_emp: await tenantAtual(),
    p_homologacao: h.id,
  })
  if (error) return { erro: mensagemErro(error) }
  const r = data as { filiado_id: string; reativados: string[] }
  invalidarCachesDaFiliacao()
  const reativados = new Set(r.reativados)
  for (const filiacaoId of new Set([r.filiado_id, ...r.reativados])) {
    await anotarNoProntuario({
      filiacaoId,
      tipo: "Desfiliação",
      descricao: `Desfeita a desfiliação da homologação de ${formatarData(h.data)}: o vínculo com ${h.empregador ?? "a empresa"} voltou a ficar aberto.${reativados.has(filiacaoId) ? " Inativo → Ativo." : ""}`,
      usuarioId,
      homologacaoId: h.id,
    })
  }
  return {}
}

/** Alguém decidiu que esta homologação não desfilia; sai das propostas. */
export async function dispensarDesfiliacao(h: Homologacao, obs: string, usuarioId: string): Promise<Resposta> {
  const { data, error } = await (await createAdminClient())
    .from("juridico_homologacoes")
    .update({
      desfiliacao_situacao: "dispensada",
      desfiliacao_modo: "confirmacao",
      desfiliacao_obs: obs,
      desfiliacao_decidida_em: new Date().toISOString(),
      desfiliacao_decidida_por: usuarioId,
    })
    .eq("id", h.id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .is("desfiliacao_situacao", null)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "Esta proposta já foi tratada. Recarregue a página." }
  if (h.filiado_id) {
    await anotarNoProntuario({
      filiacaoId: h.filiado_id,
      tipo: "Desfiliação",
      descricao: `A homologação de ${formatarData(h.data)} não encerra o vínculo com ${h.empregador ?? "a empresa"}: ${obs}`,
      usuarioId,
      homologacaoId: h.id,
    })
  }
  return {}
}

/** Volta a propor. Fica marcada, para a regra automática não agir sozinha depois. */
export async function reabrirProposta(id: string): Promise<Resposta> {
  const { error } = await (await createAdminClient())
    .from("juridico_homologacoes")
    .update({
      desfiliacao_situacao: null,
      desfiliacao_modo: null,
      desfiliacao_obs: null,
      desfiliacao_decidida_em: null,
      desfiliacao_decidida_por: null,
      desfiliacao_desfeita_em: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("desfiliacao_situacao", "dispensada")
  return error ? { erro: mensagemErro(error) } : {}
}
