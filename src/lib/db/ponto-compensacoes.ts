import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { avisarQuemPodeOuCoordena, depoisDaResposta } from "@/lib/db/avisos"
import { esquemaAusente, hojeSP, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { coordenaFuncionario } from "@/lib/db/coordenador"
import { criarNotificacao } from "@/lib/db/notificacoes"
import { quemPodeAutorizar } from "@/lib/db/ponto-autorizacoes"
import { afastamentosDoPeriodo } from "@/lib/db/uso-fora-expediente"
import { mensagemErro } from "@/lib/erro-amigavel"
import { podeAcessar } from "@/lib/permissoes"
import {
  informadaDepois,
  textoPeriodoCompensacao,
  validarPedidoCompensacao,
  type SaldoReferencia,
  type SituacaoCompensacao,
} from "@/lib/ponto-compensacao"
import { rotuloDia } from "@/lib/ponto-ocorrencias"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * PEDIDO DE COMPENSAÇÃO DO BANCO DE HORAS (19/12/2026) —
 * `pessoal_ponto_compensacoes` (migração 20261219150010). Regras puras em
 * lib/ponto-compensacao.ts.
 *
 * O funcionário pede no Meu perfil → Ponto (antes ou depois do dia); decide o
 * coordenador do departamento dele ou a gestão do Pessoal (nunca o próprio).
 * Autorizado o DIA INTEIRO, vira a ausência "Compensação de banco de horas"
 * (coluna do dia; o ponto a lê como "Banco de horas", que desconta). Parte do
 * dia não vira ausência: a justificativa do mês deixa de cobrar a jornada a
 * menos daquele dia (diasParaJustificar).
 */

export const AVISO_COMPENSACAO_INDISPONIVEL = "O pedido de compensação do banco de horas ainda não está ativado nesta instalação. Avise o suporte do Confluir."
const TIPO_AUSENCIA = "Compensação de banco de horas"
const LINK_DECIDIR = "/painel/pessoal/ponto/compensacoes"

export type Compensacao = {
  id: string
  funcionarioId: string
  nome: string
  data: string
  diaInteiro: boolean
  horaInicio: string | null
  horaFim: string | null
  observacao: string | null
  situacao: SituacaoCompensacao
  informadaDepois: boolean
  saldoReferencia: SaldoReferencia | null
  solicitadoPor: string | null
  solicitadoEm: string
  decididoPor: string | null
  decididoPorNome: string | null
  decididoEm: string | null
  decisaoObs: string | null
}

const COLUNAS =
  "id, funcionario_id, data, dia_inteiro, hora_inicio, hora_fim, observacao, situacao, informada_depois, saldo_referencia, solicitado_por, solicitado_em, decidido_por, decidido_em, decisao_obs"

const hora = (v: unknown) => (texto(v) ? String(v).slice(0, 5) : null)

function daLinha(l: Record<string, unknown>): Omit<Compensacao, "nome" | "decididoPorNome"> {
  const s = String(l.situacao)
  const saldo = l.saldo_referencia && typeof l.saldo_referencia === "object" ? (l.saldo_referencia as Record<string, unknown>) : null
  return {
    id: String(l.id),
    funcionarioId: String(l.funcionario_id),
    data: String(l.data).slice(0, 10),
    diaInteiro: l.dia_inteiro !== false,
    horaInicio: hora(l.hora_inicio),
    horaFim: hora(l.hora_fim),
    observacao: texto(l.observacao),
    situacao: (["aguardando", "autorizada", "recusada", "cancelada"].includes(s) ? s : "aguardando") as SituacaoCompensacao,
    informadaDepois: l.informada_depois === true,
    saldoReferencia: saldo ? { remessa: texto(saldo.remessa), saldo70: Number(saldo.saldo70 ?? 0), saldo100: Number(saldo.saldo100 ?? 0) } : null,
    solicitadoPor: texto(l.solicitado_por),
    solicitadoEm: String(l.solicitado_em),
    decididoPor: texto(l.decidido_por),
    decididoEm: texto(l.decidido_em),
    decisaoObs: texto(l.decisao_obs),
  }
}

async function comNomes(linhas: Record<string, unknown>[]): Promise<Compensacao[]> {
  const base = linhas.map(daLinha)
  const nomes = await nomesDosUsuarios([...new Set(base.flatMap((c) => [c.funcionarioId, c.decididoPor].filter((x): x is string => Boolean(x))))])
  return base.map((c) => ({ ...c, nome: nomes.get(c.funcionarioId) ?? "(sem nome)", decididoPorNome: c.decididoPor ? (nomes.get(c.decididoPor) ?? null) : null }))
}

/** "AAAA-MM-DD HH:MM" agora, em São Paulo. */
function agoraSP(): string {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date())
  const v = (t: string) => p.find((x) => x.type === t)?.value ?? "00"
  return `${v("year")}-${v("month")}-${v("day")} ${v("hour")}:${v("minute")}`
}

// ── Saldo de referência ─────────────────────────────────────────────────────

/**
 * O último saldo do banco de cada pessoa: o do espelho liberado mais recente
 * (o mesmo número que o funcionário vê no Meu perfil → Ponto). Só referência:
 * o banco é controlado fora e chega quando o Pessoal importa.
 */
export async function ultimosSaldosBanco(funcionarioIds: string[]): Promise<Map<string, SaldoReferencia>> {
  const saida = new Map<string, SaldoReferencia>()
  if (!funcionarioIds.length) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const regs = await lerEmLotesPorIds<Record<string, unknown>>(funcionarioIds, (fatia, de, ate) =>
    admin
      .from("pessoal_registro_ponto")
      .select("id, remessa_id, funcionario_id, saldo_remanescente_70, saldo_remanescente_100")
      .in("funcionario_id", fatia)
      .eq("liberado", true)
      .order("id")
      .range(de, ate)
  )
  if (!regs.length) return saida
  const remessas = await lerEmLotesPorIds<Record<string, unknown>>([...new Set(regs.map((r) => String(r.remessa_id)))], (fatia, de, ate) =>
    admin.from("pessoal_registro_ponto_remessas").select("id, nome_remessa, ordem").eq("emp_proprietaria_id", emp).in("id", fatia).order("id").range(de, ate)
  )
  const rem = new Map(remessas.map((r) => [String(r.id), { nome: texto(r.nome_remessa), ordem: Number(r.ordem ?? 0) }]))
  const melhor = new Map<string, { ordem: number; r: Record<string, unknown> }>()
  for (const r of regs) {
    const info = rem.get(String(r.remessa_id))
    if (!info) continue // de outra entidade
    const f = String(r.funcionario_id)
    const atual = melhor.get(f)
    if (!atual || info.ordem > atual.ordem) melhor.set(f, { ordem: info.ordem, r })
  }
  for (const [f, { r }] of melhor) {
    saida.set(f, {
      remessa: rem.get(String(r.remessa_id))?.nome ?? null,
      saldo70: Number(r.saldo_remanescente_70 ?? 0),
      saldo100: Number(r.saldo_remanescente_100 ?? 0),
    })
  }
  return saida
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export async function minhasCompensacoes(usuarioId: string): Promise<{ disponivel: boolean; compensacoes: Compensacao[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("pessoal_ponto_compensacoes")
    .select(COLUNAS)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("funcionario_id", usuarioId)
    .order("data", { ascending: false })
    .limit(60)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, compensacoes: [] }
    throw new Error(`Falha ao ler as compensações: ${mensagemErro(error)}`)
  }
  return { disponivel: true, compensacoes: await comNomes((data ?? []) as Record<string, unknown>[]) }
}

/**
 * Para quem decide: as aguardando da equipe (ou de todos, para a gestão do
 * Pessoal) e as decididas dos últimos 60 dias.
 */
export async function compensacoesParaDecidir(
  sessao: SessaoPainel
): Promise<{ disponivel: boolean; papel: "pessoal" | "coordenador" | null; aguardando: Compensacao[]; decididas: Compensacao[] }> {
  const quem = await quemPodeAutorizar(sessao)
  if (!quem) return { disponivel: true, papel: null, aguardando: [], decididas: [] }
  const ids = quem.pessoas.map((p) => p.usuarioId)
  if (!ids.length) return { disponivel: true, papel: quem.papel, aguardando: [], decididas: [] }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const desde = new Date(Date.now() - 60 * 86_400_000).toISOString()
  try {
    const linhas = await lerEmLotesPorIds<Record<string, unknown>>(ids, (fatia, de, ate) =>
      admin
        .from("pessoal_ponto_compensacoes")
        .select(COLUNAS)
        .eq("emp_proprietaria_id", emp)
        .in("funcionario_id", fatia)
        .or(`situacao.eq.aguardando,decidido_em.gte.${desde}`)
        .order("id")
        .range(de, ate)
    )
    const todas = await comNomes(linhas)
    const aguardando = todas.filter((c) => c.situacao === "aguardando").sort((a, b) => a.data.localeCompare(b.data) || a.nome.localeCompare(b.nome, "pt-BR"))
    const decididas = todas
      .filter((c) => c.situacao === "autorizada" || c.situacao === "recusada" || (c.situacao === "cancelada" && Boolean(c.decididoEm)))
      .sort((a, b) => String(b.decididoEm).localeCompare(String(a.decididoEm)))
    return { disponivel: true, papel: quem.papel, aguardando, decididas }
  } catch (e) {
    if (esquemaAusente(e as { code?: string; message?: string })) return { disponivel: false, papel: quem.papel, aguardando: [], decididas: [] }
    throw e
  }
}

/** Quantas aguardam decisão entre essas pessoas (a caixa de entrada). */
export async function contarCompensacoesADecidir(funcionarioIds: string[], excetoId?: string): Promise<number> {
  const ids = funcionarioIds.filter((i) => i !== excetoId)
  if (!ids.length) return 0
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  try {
    const linhas = await lerEmLotesPorIds<Record<string, unknown>>(ids, (fatia, de, ate) =>
      admin.from("pessoal_ponto_compensacoes").select("id").eq("emp_proprietaria_id", emp).eq("situacao", "aguardando").in("funcionario_id", fatia).order("id").range(de, ate)
    )
    return linhas.length
  } catch {
    return 0
  }
}

/**
 * As compensações AUTORIZADAS no período, por "funcionário|dia" — a
 * justificativa do mês não cobra a jornada a menos nem a falta desses dias.
 */
export async function compensacoesAutorizadas(funcionarioIds: string[], de: string, ate: string): Promise<Map<string, Compensacao>> {
  const saida = new Map<string, Compensacao>()
  if (!funcionarioIds.length) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  try {
    const linhas = await lerEmLotesPorIds<Record<string, unknown>>(funcionarioIds, (fatia, d, a) =>
      admin
        .from("pessoal_ponto_compensacoes")
        .select(COLUNAS)
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", "autorizada")
        .in("funcionario_id", fatia)
        .gte("data", de)
        .lte("data", ate)
        .order("id")
        .range(d, a)
    )
    for (const c of linhas.map(daLinha)) saida.set(`${c.funcionarioId}|${c.data}`, { ...c, nome: "", decididoPorNome: null })
  } catch (e) {
    // Sem a tabela (instalação sem a migração): nenhum dia compensado.
    if (!esquemaAusente(e as { code?: string; message?: string })) console.error("[ponto] compensações autorizadas", e)
  }
  return saida
}

// ── Pedido do funcionário ───────────────────────────────────────────────────

export async function pedirCompensacao(
  sessao: SessaoPainel,
  dados: { data: string; diaInteiro: boolean; horaInicio: string | null; horaFim: string | null; observacao: string }
): Promise<{ erro?: string; campo?: string; aviso?: string }> {
  const uid = String(sessao.usuario.id)
  const pedido = { data: dados.data, diaInteiro: dados.diaInteiro, horaInicio: dados.diaInteiro ? null : dados.horaInicio, horaFim: dados.diaInteiro ? null : dados.horaFim }
  const invalido = validarPedidoCompensacao(pedido, hojeSP())
  if (invalido) return invalido
  const observacao = dados.observacao.replace(/\s+/g, " ").trim().slice(0, 500) || null

  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: existentes, error: e1 } = await admin
    .from("pessoal_ponto_compensacoes")
    .select("id, situacao")
    .eq("emp_proprietaria_id", emp)
    .eq("funcionario_id", uid)
    .eq("data", pedido.data)
    .in("situacao", ["aguardando", "autorizada"])
  if (e1) return { erro: esquemaAusente(e1) ? AVISO_COMPENSACAO_INDISPONIVEL : `Não foi possível conferir: ${mensagemErro(e1)}` }
  if ((existentes ?? []).length) return { erro: `Já há pedido de compensação em ${rotuloDia(pedido.data)}. Cancele o anterior para pedir de novo.`, campo: "data" }

  // Férias, atestado, falta justificada, licença no dia: não há o que compensar.
  const afast = (await afastamentosDoPeriodo([uid], { de: pedido.data, ate: pedido.data }).catch(() => new Map<string, Map<string, string>>()))
    .get(uid)
    ?.get(pedido.data)
  if (afast && !/trabalho externo|compensa/i.test(afast)) {
    return { erro: `Em ${rotuloDia(pedido.data)} já há ${afast.toLowerCase()} lançado: não há jornada a compensar.`, campo: "data" }
  }

  const saldo = (await ultimosSaldosBanco([uid]).catch(() => new Map<string, SaldoReferencia>())).get(uid) ?? null
  const depois = informadaDepois(pedido, agoraSP())
  const { error } = await admin.from("pessoal_ponto_compensacoes").insert({
    emp_proprietaria_id: emp,
    funcionario_id: uid,
    data: pedido.data,
    dia_inteiro: pedido.diaInteiro,
    hora_inicio: pedido.horaInicio,
    hora_fim: pedido.horaFim,
    observacao,
    situacao: "aguardando",
    informada_depois: depois,
    saldo_referencia: saldo,
    solicitado_por: uid,
  })
  if (error) return { erro: esquemaAusente(error) ? AVISO_COMPENSACAO_INDISPONIVEL : `Não foi possível enviar: ${mensagemErro(error)}` }

  const nome = String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || "Um funcionário"
  const periodo = textoPeriodoCompensacao(pedido)
  depoisDaResposta(() =>
    avisarQuemPodeOuCoordena("pessoal_gestao", [], uid, {
      texto: `${nome} pediu para compensar o banco de horas em ${rotuloDia(pedido.data)} (${periodo})${depois ? " — informado depois do início" : ""}.`,
      link: LINK_DECIDIR,
      evento: "pendencia_pessoal",
      assunto: "Compensação do banco de horas a autorizar",
      exceto: uid,
    })
  )
  return depois ? { aviso: "informada_depois" } : {}
}

/**
 * O funcionário cancela o PRÓPRIO pedido: aguardando, a qualquer momento;
 * autorizado, só antes do dia (a ausência do dia inteiro sai junto). Depois do
 * dia, só a gestão do Pessoal desfaz (no ponto do mês).
 */
export async function cancelarMinhaCompensacao(id: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: c } = await admin
    .from("pessoal_ponto_compensacoes")
    .select("id, data, situacao")
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .maybeSingle()
  if (!c) return { erro: "Pedido não encontrado." }
  const situacao = String(c.situacao)
  if (situacao !== "aguardando" && situacao !== "autorizada") return { erro: "Este pedido já foi recusado ou cancelado." }
  if (situacao === "autorizada" && String(c.data) <= hojeSP()) {
    return { erro: "A compensação autorizada já começou: para desfazer, fale com o departamento de pessoal." }
  }
  await admin.from("pessoal_ausencias").delete().eq("emp_proprietaria_id", emp).eq("compensacao_id", id)
  const { error } = await admin
    .from("pessoal_ponto_compensacoes")
    .update({ situacao: "cancelada", updated_at: new Date().toISOString() })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("funcionario_id", usuarioId)
    .in("situacao", ["aguardando", "autorizada"])
  if (error) return { erro: `Não foi possível cancelar: ${mensagemErro(error)}` }
  return {}
}

// ── Decisão ─────────────────────────────────────────────────────────────────

export async function decidirCompensacao(sessao: SessaoPainel, id: string, autorizar: boolean, obs: string): Promise<{ erro?: string }> {
  const uid = String(sessao.usuario.id)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin.from("pessoal_ponto_compensacoes").select(COLUNAS).eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!data) return { erro: "Pedido não encontrado." }
  const c = daLinha(data as Record<string, unknown>)
  if (c.funcionarioId === uid) return { erro: "Ninguém decide o próprio pedido: quem avalia é o coordenador do departamento ou a gestão do Pessoal." }
  if (!podeAcessar(sessao.permissoes, "pessoal_gestao") && !(await coordenaFuncionario(uid, c.funcionarioId))) {
    return { erro: "Só o coordenador do departamento da pessoa ou a gestão do Pessoal decide." }
  }
  if (c.situacao !== "aguardando") return { erro: "Este pedido já foi decidido (ou cancelado)." }
  const motivo = obs.replace(/\s+/g, " ").trim().slice(0, 500)
  if (!autorizar && motivo.length < 5) return { erro: "Diga por que o pedido foi recusado: a pessoa vai ler." }

  const { data: feito, error } = await admin
    .from("pessoal_ponto_compensacoes")
    .update({
      situacao: autorizar ? "autorizada" : "recusada",
      decidido_por: uid,
      decidido_em: new Date().toISOString(),
      decisao_obs: motivo || null,
      updated_at: new Date().toISOString(),
    })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", "aguardando")
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if (!(feito ?? []).length) return { erro: "Este pedido já foi decidido (ou cancelado)." }

  if (autorizar && c.diaInteiro) {
    const erro = await espelharAusencia(c)
    if (erro) {
      // Sem a ausência, o dia pediria justificativa: volta a aguardar.
      await admin.from("pessoal_ponto_compensacoes").update({ situacao: "aguardando", decidido_por: null, decidido_em: null, decisao_obs: null }).eq("id", id)
      return { erro }
    }
  }

  try {
    await criarNotificacao({
      usuarioId: c.funcionarioId,
      texto: autorizar
        ? `Sua compensação do banco de horas em ${rotuloDia(c.data)} (${textoPeriodoCompensacao(c)}) foi autorizada.`
        : `Sua compensação do banco de horas em ${rotuloDia(c.data)} foi recusada: ${motivo}`,
      link: "/painel/perfil/ponto#compensacao",
    })
  } catch (e) {
    console.error("[ponto] aviso da decisão da compensação", e)
  }
  return {}
}

/**
 * A gestão do Pessoal DESFAZ uma compensação já autorizada (19/12/2026), em
 * qualquer data — antes ou depois do dia: o combinado mudou, a pessoa veio
 * trabalhar, foi lançada errado. O pedido fica "cancelada" com o rastro na
 * observação da decisão (quem, quando, por quê; a auditoria guarda o resto);
 * a ausência do dia inteiro sai, e o dia volta a ser cobrado no ponto como
 * qualquer outro. A pessoa é avisada.
 */
export async function desfazerCompensacao(sessao: SessaoPainel, id: string, motivo: string): Promise<{ erro?: string }> {
  const uid = String(sessao.usuario.id)
  if (!podeAcessar(sessao.permissoes, "pessoal_gestao")) return { erro: "Só a gestão do Pessoal desfaz uma compensação autorizada." }
  const porque = motivo.replace(/\s+/g, " ").trim().slice(0, 300)
  if (porque.length < 5) return { erro: "Diga por que a compensação foi desfeita: a pessoa vai ler." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data } = await admin.from("pessoal_ponto_compensacoes").select(COLUNAS).eq("emp_proprietaria_id", emp).eq("id", id).maybeSingle()
  if (!data) return { erro: "Pedido não encontrado." }
  const c = daLinha(data as Record<string, unknown>)
  if (c.situacao !== "autorizada") return { erro: "Só a compensação autorizada pode ser desfeita." }
  if (c.funcionarioId === uid) return { erro: "Ninguém desfaz a própria compensação: peça a outra pessoa da gestão do Pessoal." }
  const quem = String(sessao.usuario.nome_completo ?? sessao.usuario.nome_guerra ?? "") || "a gestão do Pessoal"
  const hojeBR = hojeSP().split("-").reverse().join("/")
  const rastro = [c.decisaoObs, `Desfeita por ${quem} em ${hojeBR}: ${porque}`].filter(Boolean).join(" — ").slice(0, 1000)
  const { error: eAus } = await admin.from("pessoal_ausencias").delete().eq("emp_proprietaria_id", emp).eq("compensacao_id", id)
  if (eAus) return { erro: `Não foi possível tirar a ausência do dia: ${mensagemErro(eAus)}` }
  const { data: feito, error } = await admin
    .from("pessoal_ponto_compensacoes")
    .update({ situacao: "cancelada", decisao_obs: rastro, updated_at: new Date().toISOString() })
    .eq("emp_proprietaria_id", emp)
    .eq("id", id)
    .eq("situacao", "autorizada")
    .select("id")
  if (error) return { erro: `Não foi possível desfazer: ${mensagemErro(error)}` }
  if (!(feito ?? []).length) return { erro: "Esta compensação já não está autorizada." }
  try {
    await criarNotificacao({
      usuarioId: c.funcionarioId,
      texto: `A compensação do banco de horas em ${rotuloDia(c.data)} (${textoPeriodoCompensacao(c)}) foi desfeita pelo departamento de pessoal: ${porque}`,
      link: "/painel/perfil/ponto#compensacao",
    })
  } catch (e) {
    console.error("[ponto] aviso da compensação desfeita", e)
  }
  return {}
}

/** O dia inteiro autorizado vira a ausência (adota a lançada à mão no mesmo dia). */
async function espelharAusencia(c: Pick<Compensacao, "id" | "funcionarioId" | "data" | "informadaDepois">): Promise<string | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const obs = `Pedido de compensação autorizado${c.informadaDepois ? " (informado depois do início)" : ""}`
  const { data: avulsa } = await admin
    .from("pessoal_ausencias")
    .select("id")
    .eq("emp_proprietaria_id", emp)
    .eq("funcionario_id", c.funcionarioId)
    .eq("motivo", TIPO_AUSENCIA)
    .eq("inicio", c.data)
    .is("compensacao_id", null)
    .limit(1)
  const { error } = avulsa?.length
    ? await admin.from("pessoal_ausencias").update({ compensacao_id: c.id, updated_at: new Date().toISOString() }).eq("id", avulsa[0].id)
    : await admin.from("pessoal_ausencias").insert({
        emp_proprietaria_id: emp,
        funcionario_id: c.funcionarioId,
        inicio: c.data,
        termino: c.data,
        motivo: TIPO_AUSENCIA,
        observacao: obs,
        compensacao_id: c.id,
      })
  return error ? `Não foi possível lançar a ausência do dia: ${mensagemErro(error)}` : null
}
