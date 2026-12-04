import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { esquemaAusente, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { enviarPushTelegram } from "@/lib/db/telegram"
import { podeAcessar } from "@/lib/permissoes"
import {
  cienciaAFazer,
  cienciaResolvida,
  hashEspelho,
  situacaoCiencia,
  type EspelhoParaHash,
  type RespostaCiencia,
  type ResumoFechamento,
  type SituacaoCiencia,
} from "@/lib/ponto-ciencia"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * CIÊNCIA DO ESPELHO E FECHAMENTO DO MÊS (Onda 4 do ponto — 29/11/2026).
 * Vale para o registro LIBERADO com liberado_em (o mesmo corte das
 * justificativas): os espelhos antigos, do Bubble, não pedem ciência.
 */

const COLS_REG = "id, funcionario_id, remessa_id, liberado, liberado_em, marcacoes, horas_realizadas_70, horas_realizadas_100, arquivo"
const COLS_CIENCIA = "id, registro_id, funcionario_id, resposta, motivo, hash, respondido_em, decisao, resposta_gestao, decidido_em, decidido_por, reaberta_em"
const LINK_PERFIL = "/painel/perfil/ponto#ciencia"

async function ctx() {
  return { admin: await createAdminClient(), emp: await tenantAtual() }
}

function mapaResposta(r: Record<string, unknown>): RespostaCiencia {
  return {
    id: String(r.id),
    resposta: r.resposta === "contesto" ? "contesto" : "concordo",
    motivo: texto(r.motivo),
    hash: String(r.hash),
    respondidoEm: String(r.respondido_em),
    decisao: r.decisao === "aceita" || r.decisao === "mantida" || r.decisao === "substituida" ? r.decisao : null,
    respostaGestao: texto(r.resposta_gestao),
    decididoEm: texto(r.decidido_em),
    reabertaEm: texto(r.reaberta_em),
  }
}

/** Respostas por registro, da mais recente para a mais antiga. null = sem a tabela. */
async function respostasDosRegistros(ids: string[]): Promise<Map<string, RespostaCiencia[]> | null> {
  const out = new Map<string, RespostaCiencia[]>()
  if (!ids.length) return out
  const { admin } = await ctx()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, error } = await admin
      .from("pessoal_ponto_ciencias")
      .select(COLS_CIENCIA)
      .in("registro_id", ids.slice(i, i + 300))
      .order("respondido_em", { ascending: false })
      .range(0, 4999)
    if (error) {
      if (esquemaAusente(error)) return null
      throw new Error(`Falha ao ler a ciência dos espelhos: ${mensagemErro(error)}`)
    }
    for (const r of data ?? []) {
      const k = String(r.registro_id)
      out.set(k, [...(out.get(k) ?? []), mapaResposta(r)])
    }
  }
  return out
}

export type CienciaEspelho = {
  registroId: string
  remessaId: string | null
  remessaNome: string
  funcionarioId: string
  nome: string
  liberadoEm: string
  situacao: SituacaoCiencia
  ultima: RespostaCiencia | null
  historico: RespostaCiencia[]
  remessaFinalizada: boolean
  /** Código (hash) do espelho como está agora — vai no formulário da ciência (30/11/2026). */
  hashAtual: string
  /** O espelho que o funcionário confere: os dias do mês e as horas realizadas. */
  dias: { data: string; ocorrencia: string | null; marcacoes: string[] }[]
  horasRealizadas: { he70: number; he100: number }
  arquivo: string | null
}

async function montar(regs: Record<string, unknown>[]): Promise<CienciaEspelho[] | null> {
  const ids = regs.map((r) => String(r.id))
  const respostas = await respostasDosRegistros(ids)
  if (!respostas) return null
  const { admin } = await ctx()
  const remIds = [...new Set(regs.map((r) => r.remessa_id).filter(Boolean).map(String))]
  const [{ data: rems }, nomes] = await Promise.all([
    remIds.length ? admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa, finalizada").in("id", remIds) : Promise.resolve({ data: [] }),
    nomesDosUsuarios([...new Set(regs.map((r) => String(r.funcionario_id)))]),
  ])
  const rem = new Map((rems ?? []).map((r) => [String(r.id), r]))
  return regs.map((r) => {
    const hist = respostas.get(String(r.id)) ?? []
    const ultima = hist[0] ?? null
    const remessa = r.remessa_id ? rem.get(String(r.remessa_id)) : undefined
    return {
      registroId: String(r.id),
      remessaId: texto(r.remessa_id),
      remessaNome: texto(remessa?.nome_remessa) ?? "(sem remessa)",
      funcionarioId: String(r.funcionario_id),
      nome: nomes.get(String(r.funcionario_id)) ?? "(sem nome)",
      liberadoEm: String(r.liberado_em),
      situacao: situacaoCiencia(ultima, hashEspelho(r as unknown as EspelhoParaHash)),
      hashAtual: hashEspelho(r as unknown as EspelhoParaHash),
      ultima,
      historico: hist,
      remessaFinalizada: remessa?.finalizada === true,
      dias: ((r.marcacoes as EspelhoParaHash["marcacoes"])?.dias ?? [])
        .map((d) => ({ data: d.data, ocorrencia: d.ocorrencia ?? null, marcacoes: [...(d.marcacoes ?? [])] }))
        .sort((a, b) => a.data.localeCompare(b.data)),
      horasRealizadas: { he70: Number(r.horas_realizadas_70 ?? 0), he100: Number(r.horas_realizadas_100 ?? 0) },
      arquivo: texto(r.arquivo),
    }
  })
}

/** Espelhos liberados do funcionário que pedem (ou pediram) ciência, do mais novo ao mais antigo. */
export async function cienciasDoFuncionario(funcionarioId: string): Promise<{ disponivel: boolean; espelhos: CienciaEspelho[] }> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_registro_ponto")
    .select(COLS_REG)
    .eq("funcionario_id", funcionarioId)
    .eq("liberado", true)
    .not("liberado_em", "is", null)
    .order("liberado_em", { ascending: false })
    .range(0, 99)
  if (error) return { disponivel: false, espelhos: [] }
  // Só os registros desta entidade (o registro não tem emp: confere pela remessa).
  const lista = await montar(data ?? [])
  if (!lista) return { disponivel: false, espelhos: [] }
  const { data: rems } = await admin.from("pessoal_registro_ponto_remessas").select("id").eq("emp_proprietaria_id", emp).in("id", [...new Set(lista.map((l) => l.remessaId).filter(Boolean) as string[])])
  const minhas = new Set((rems ?? []).map((r) => String(r.id)))
  return { disponivel: true, espelhos: lista.filter((l) => l.remessaId && minhas.has(l.remessaId)) }
}

/** Ciência de todos os espelhos liberados de uma remessa. */
export async function cienciasDaRemessa(remessaId: string): Promise<{ disponivel: boolean; espelhos: CienciaEspelho[] }> {
  const { admin, emp } = await ctx()
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("id").eq("id", remessaId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!rem) return { disponivel: true, espelhos: [] }
  const { data, error } = await admin
    .from("pessoal_registro_ponto")
    .select(COLS_REG)
    .eq("remessa_id", remessaId)
    .eq("liberado", true)
    .not("liberado_em", "is", null)
    .range(0, 1999)
  if (error) return { disponivel: false, espelhos: [] }
  const lista = await montar(data ?? [])
  if (!lista) return { disponivel: false, espelhos: [] }
  return { disponivel: true, espelhos: lista.sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")) }
}

/** Contestações sem resposta do Pessoal, de todas as remessas. */
export async function contestacoesAbertas(): Promise<{ disponivel: boolean; espelhos: CienciaEspelho[] }> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_ponto_ciencias")
    .select("registro_id")
    .eq("emp_proprietaria_id", emp)
    .eq("resposta", "contesto")
    .is("decisao", null)
    .range(0, 999)
  if (error) return { disponivel: !esquemaAusente(error), espelhos: [] }
  const ids = [...new Set((data ?? []).map((r) => String(r.registro_id)))]
  if (!ids.length) return { disponivel: true, espelhos: [] }
  const { data: regs } = await admin.from("pessoal_registro_ponto").select(COLS_REG).in("id", ids)
  const lista = (await montar(regs ?? [])) ?? []
  return { disponivel: true, espelhos: lista.filter((l) => contestacaoAberta(l)).sort((a, b) => a.liberadoEm.localeCompare(b.liberadoEm)) }
}

/** A contestação sem resposta do espelho (mesmo que ele já tenha mudado depois). */
export function contestacaoAberta(e: CienciaEspelho): RespostaCiencia | null {
  return e.historico.find((h) => h.resposta === "contesto" && h.decisao === null) ?? null
}

/** O funcionário responde ao próprio espelho liberado. */
export async function responderCiencia(
  sessao: SessaoPainel,
  dados: { registroId: string; resposta: string; motivo: string; ip: string | null; navegador: string | null; hashVisto?: string | null }
): Promise<{ erro?: string; ok?: string }> {
  const uid = String(sessao.usuario.id)
  if (dados.resposta !== "concordo" && dados.resposta !== "contesto") return { erro: "Resposta inválida." }
  const motivo = dados.motivo.trim()
  if (dados.resposta === "contesto" && motivo.length < 5) return { erro: "Conte o que está errado no espelho (o dia e o que faltou ou sobrou)." }
  const { admin, emp } = await ctx()
  const { data: r } = await admin.from("pessoal_registro_ponto").select(COLS_REG).eq("id", dados.registroId).maybeSingle()
  if (!r || String(r.funcionario_id) !== uid) return { erro: "Espelho não encontrado." }
  if (r.liberado !== true || !r.liberado_em) return { erro: "Este espelho ainda não foi liberado para ciência." }
  const { data: rem } = await admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa").eq("id", String(r.remessa_id)).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!rem) return { erro: "Espelho não encontrado." }
  const hash = hashEspelho(r as unknown as EspelhoParaHash)
  // 30/11/2026: a resposta vale para o espelho que a pessoa viu — se mudou
  // enquanto a página estava aberta, ela confere de novo.
  if (dados.hashVisto && dados.hashVisto !== hash) {
    return { erro: "O espelho foi atualizado pelo Pessoal enquanto você conferia. Recarregue a página, confira de novo e responda." }
  }
  // A contestação ainda aberta deste espelho é substituída pela nova resposta.
  await admin
    .from("pessoal_ponto_ciencias")
    .update({ decisao: "substituida", decidido_em: new Date().toISOString() })
    .eq("registro_id", dados.registroId)
    .eq("resposta", "contesto")
    .is("decisao", null)
  const { error } = await admin.from("pessoal_ponto_ciencias").insert({
    emp_proprietaria_id: emp,
    registro_id: dados.registroId,
    remessa_id: String(r.remessa_id),
    funcionario_id: uid,
    resposta: dados.resposta,
    motivo: dados.resposta === "contesto" ? motivo : motivo || null,
    hash,
    ip: dados.ip?.slice(0, 100) ?? null,
    navegador: dados.navegador?.slice(0, 300) ?? null,
  })
  if (error) return { erro: esquemaAusente(error) ? "A ciência do espelho ainda não está ligada nesta entidade." : `Não foi possível gravar: ${mensagemErro(error)}` }
  return {
    ok:
      dados.resposta === "concordo"
        ? `Ciência registrada: você está de acordo com o espelho de ${texto(rem.nome_remessa) ?? "ponto"}.`
        : "Contestação enviada ao Pessoal. A resposta chega aqui e no sino.",
  }
}

/** O Pessoal responde à contestação: aceita (vai corrigir o espelho) ou mantém. */
export async function responderContestacao(
  sessao: SessaoPainel,
  dados: { cienciaId: string; decisao: string; resposta: string }
): Promise<{ erro?: string; ok?: string }> {
  if (!podeAcessar(sessao.permissoes, "pessoal_gestao")) return { erro: "Só o Pessoal responde à contestação do espelho." }
  if (dados.decisao !== "aceita" && dados.decisao !== "mantida") return { erro: "Escolha aceitar ou manter o espelho." }
  const resposta = dados.resposta.trim()
  if (resposta.length < 3) return { erro: "Escreva a resposta ao funcionário." }
  const uid = String(sessao.usuario.id)
  const { admin, emp } = await ctx()
  const { data: c } = await admin.from("pessoal_ponto_ciencias").select(COLS_CIENCIA).eq("id", dados.cienciaId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!c || c.resposta !== "contesto") return { erro: "Contestação não encontrada." }
  if (c.decisao) return { erro: "Esta contestação já foi respondida." }
  if (String(c.funcionario_id) === uid) return { erro: "Ninguém responde à própria contestação." }
  const { error } = await admin
    .from("pessoal_ponto_ciencias")
    .update({ decisao: dados.decisao, resposta_gestao: resposta, decidido_por: uid, decidido_em: new Date().toISOString() })
    .eq("id", dados.cienciaId)
    .is("decisao", null)
  if (error) return { erro: `Não foi possível gravar: ${mensagemErro(error)}` }
  const mensagem =
    dados.decisao === "aceita"
      ? "O Pessoal aceitou a sua contestação do espelho de ponto: o espelho vai ser corrigido e volta para a sua ciência."
      : "O Pessoal respondeu à sua contestação do espelho de ponto e manteve o espelho. Veja a resposta no Meu perfil → Ponto."
  try {
    await criarNotificacao({ usuarioId: String(c.funcionario_id), texto: mensagem, link: LINK_PERFIL })
  } catch {
    /* best-effort */
  }
  await enviarPushTelegram(String(c.funcionario_id), mensagem, "ponto_justificativa", undefined, undefined, LINK_PERFIL).catch(() => undefined)
  return { ok: dados.decisao === "aceita" ? "Contestação aceita. Corrija o espelho: ele volta sozinho para nova ciência." : "Resposta enviada: espelho mantido." }
}

/**
 * Contestação aceita e corrigida fora do espelho (Onda 3, 04/12/2026): o
 * espelho não muda e a ciência não voltava sozinha. O Pessoal pede a nova
 * ciência e o funcionário é avisado.
 */
export async function pedirNovaCiencia(sessao: SessaoPainel, cienciaId: string): Promise<{ erro?: string; ok?: string }> {
  if (!podeAcessar(sessao.permissoes, "pessoal_gestao")) return { erro: "Só o Pessoal pede a nova ciência do espelho." }
  const uid = String(sessao.usuario.id)
  const { admin, emp } = await ctx()
  const { data: c } = await admin.from("pessoal_ponto_ciencias").select(COLS_CIENCIA).eq("id", cienciaId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!c || c.resposta !== "contesto" || c.decisao !== "aceita") return { erro: "Só a contestação aceita pede nova ciência." }
  if (c.reaberta_em) return { erro: "A nova ciência já foi pedida." }
  if (String(c.funcionario_id) === uid) return { erro: "Ninguém reabre a própria contestação." }
  const { data: feito, error } = await admin
    .from("pessoal_ponto_ciencias")
    .update({ reaberta_em: new Date().toISOString(), reaberta_por: uid })
    .eq("id", cienciaId)
    .is("reaberta_em", null)
    .select("id")
  if (error) return { erro: `Não foi possível gravar: ${mensagemErro(error)}` }
  if (!feito?.length) return { erro: "A nova ciência já foi pedida." }
  const mensagem = "O Pessoal corrigiu o que você contestou no espelho de ponto: confira e dê a sua ciência de novo em Meu perfil → Ponto."
  try {
    await criarNotificacao({ usuarioId: String(c.funcionario_id), texto: mensagem, link: LINK_PERFIL })
  } catch {
    /* best-effort */
  }
  await enviarPushTelegram(String(c.funcionario_id), mensagem, "ponto_justificativa", undefined, undefined, LINK_PERFIL).catch(() => undefined)
  return { ok: "Nova ciência pedida: o funcionário foi avisado." }
}

/** O que falta na remessa, para a confirmação de finalizar. */
export async function resumoFechamento(remessaId: string): Promise<ResumoFechamento | null> {
  const c = await cienciasDaRemessa(remessaId)
  if (!c.disponivel) return null
  const { admin, emp } = await ctx()
  const { data: regs } = await admin.from("pessoal_registro_ponto").select("id").eq("remessa_id", remessaId).range(0, 1999)
  const ids = (regs ?? []).map((r) => String(r.id))
  let justificativasADecidir = 0
  for (let i = 0; i < ids.length; i += 300) {
    const { count } = await admin
      .from("pessoal_ponto_justificativas")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", emp)
      .eq("situacao", "enviada")
      .in("registro_id", ids.slice(i, i + 300))
    justificativasADecidir += count ?? 0
  }
  const e = c.espelhos
  return {
    liberados: e.length,
    comCiencia: e.filter((x) => cienciaResolvida(x.situacao)).length,
    semCiencia: e.filter((x) => cienciaAFazer(x.situacao)).length,
    contestacoesAbertas: e.filter((x) => contestacaoAberta(x)).length,
    aguardandoCorrecao: e.filter((x) => x.situacao === "aceita").length,
    justificativasADecidir,
  }
}

export type FechamentoRemessa = { acao: "finalizada" | "reaberta"; motivo: string | null; pendencias: Partial<ResumoFechamento>; por: string; em: string }

export async function historicoFechamentos(remessaId: string): Promise<FechamentoRemessa[]> {
  const { admin, emp } = await ctx()
  const { data, error } = await admin
    .from("pessoal_ponto_remessa_fechamentos")
    .select("acao, motivo, pendencias, feito_por, feito_em")
    .eq("emp_proprietaria_id", emp)
    .eq("remessa_id", remessaId)
    .order("feito_em", { ascending: false })
  if (error) return []
  const nomes = await nomesDosUsuarios([...new Set((data ?? []).map((r) => r.feito_por).filter(Boolean).map(String))])
  return (data ?? []).map((r) => ({
    acao: r.acao === "reaberta" ? "reaberta" : "finalizada",
    motivo: texto(r.motivo),
    pendencias: (r.pendencias ?? {}) as Partial<ResumoFechamento>,
    por: r.feito_por ? (nomes.get(String(r.feito_por)) ?? "—") : "—",
    em: String(r.feito_em),
  }))
}

/** Grava o rastro de finalizar/reabrir. Não falha a gravação da remessa (antes da migração, só não registra). */
export async function registrarFechamento(remessaId: string, acao: "finalizada" | "reaberta", motivo: string | null, usuarioId: string): Promise<void> {
  const { admin, emp } = await ctx()
  const pendencias = acao === "finalizada" ? ((await resumoFechamento(remessaId).catch(() => null)) ?? {}) : {}
  await admin.from("pessoal_ponto_remessa_fechamentos").insert({ emp_proprietaria_id: emp, remessa_id: remessaId, acao, motivo, pendencias, feito_por: usuarioId })
}

/** Quantas contestações esperam o Pessoal (consulta leve, para contadores). */
export async function contarContestacoesAbertas(excetoFuncionarioId?: string): Promise<number> {
  const { admin, emp } = await ctx()
  let q = admin.from("pessoal_ponto_ciencias").select("id", { count: "exact", head: true }).eq("emp_proprietaria_id", emp).eq("resposta", "contesto").is("decisao", null)
  if (excetoFuncionarioId) q = q.neq("funcionario_id", excetoFuncionarioId)
  const { count, error } = await q
  return error ? 0 : (count ?? 0)
}
