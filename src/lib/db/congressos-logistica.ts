import "server-only"

/**
 * Congressos — logística e custos (Fase 13).
 *
 * O que cada participante precisa de hospedagem e transporte (informado na
 * inscrição, pelo link pessoal, pela comissão ou pela entidade), o
 * encaminhamento ao módulo Viagens (um pedido por pessoa, um só aviso por
 * lote, sem duplicar), o orçamento × o que o projeto gastou e o rateio das
 * despesas entre as entidades (fechado com a base guardada; reabrir exige
 * motivo). Regras puras em src/lib/congressos/logistica.ts.
 */

import {
  dividirRateio,
  itensDaViagem,
  pagamentosAnteriores,
  LOTE_ENCAMINHAMENTO,
  pesosDoRateio,
  podeAlterar,
  podeEncaminhar,
  resumoDoOrcamento,
  situacaoDaLogistica,
  totalARatear,
  validarLogistica,
  type BaseRateio,
  type CategoriaOrcamento,
  type EntradaLogistica,
  type ModalLogistica,
  type QuartoLogistica,
  type SituacaoLogistica,
} from "@/lib/congressos/logistica"
import { valor } from "@/lib/congressos/config"
import { recusaNoEnsaio } from "@/lib/congressos/ensaio"
import { avisarQuemPode, depoisDaResposta } from "@/lib/db/avisos"
import { lerEmLotes } from "@/lib/db/comum"
import { listarPapeis, type Congresso } from "@/lib/db/congressos"
import { diretoresParaDiaria } from "@/lib/db/diarias-diretoria"
import { funcionariosParaSelecao } from "@/lib/db/pessoal"
import { obterProjeto, projetoDoEvento, tituloDoProjeto } from "@/lib/db/projetos"
import { conferirDepartamento, criarViagem } from "@/lib/db/viagens"
import { mensagemErro } from "@/lib/erro-amigavel"
import { diaEmSaoPaulo } from "@/lib/formato"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

export type Autor = { nome: string; usuarioId: string | null }

export type Logistica = EntradaLogistica & {
  id: string
  participanteId: string
  informadoPor: "participante" | "comissao" | "entidade"
  atualizadoEm: string
  viagemId: string | null
  encaminhadoEm: string | null
  encaminhadoPor: string | null
}

const COLS =
  "id, participante_id, nao_precisa, hospedagem, chegada, saida, quarto, dividir_com, transporte, cidade_origem, modal, alimentacao, observacoes, informado_por, atualizado_em, viagem_id, encaminhado_em, encaminhado_por"

function deLinha(r: Record<string, unknown>): Logistica {
  return {
    id: r.id as string,
    participanteId: r.participante_id as string,
    naoPrecisa: !!r.nao_precisa,
    hospedagem: !!r.hospedagem,
    chegada: (r.chegada as string | null) ?? null,
    saida: (r.saida as string | null) ?? null,
    quarto: (r.quarto as QuartoLogistica | null) ?? null,
    dividirCom: (r.dividir_com as string | null) ?? null,
    transporte: !!r.transporte,
    cidadeOrigem: (r.cidade_origem as string | null) ?? null,
    modal: (r.modal as ModalLogistica | null) ?? null,
    alimentacao: (r.alimentacao as string | null) ?? null,
    observacoes: (r.observacoes as string | null) ?? null,
    informadoPor: r.informado_por as Logistica["informadoPor"],
    atualizadoEm: r.atualizado_em as string,
    viagemId: (r.viagem_id as string | null) ?? null,
    encaminhadoEm: (r.encaminhado_em as string | null) ?? null,
    encaminhadoPor: (r.encaminhado_por as string | null) ?? null,
  }
}

/** Período do congresso em datas de São Paulo (o ISO em UTC vira o dia seguinte à noite). */
export function periodoEmDatas(c: Congresso): { inicio: string | null; fim: string | null } {
  return { inicio: c.inicio ? diaEmSaoPaulo(c.inicio) : null, fim: c.termino ? diaEmSaoPaulo(c.termino) : c.inicio ? diaEmSaoPaulo(c.inicio) : null }
}

export function regrasDaLogistica(c: Congresso) {
  return {
    pedeHospedagem: valor(c.config, "inscricao.pede_hospedagem") === true,
    pedeTransporte: valor(c.config, "inscricao.pede_transporte") === true,
    pedeAlimentacao: valor(c.config, "inscricao.pede_alimentacao") === true,
    despesas: (valor<string>(c.config, "elegibilidade.despesas") || "promotora") as "promotora" | "cada_entidade" | "rateio",
    baseRateio: (valor<string>(c.config, "elegibilidade.despesas_base") || "inscritos") as BaseRateio,
    cidade: String(valor(c.config, "programa.cidade") ?? "").trim(),
  }
}

export function perguntaLogistica(c: Congresso): boolean {
  const r = regrasDaLogistica(c)
  return r.pedeHospedagem || r.pedeTransporte || r.pedeAlimentacao
}

async function situacoesDasViagens(emp: string, ids: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  if (ids.length === 0) return mapa
  const admin = await createAdminClient()
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await admin.from("viagens_solicitacoes").select("id, situacao").eq("emp_proprietaria_id", emp).in("id", ids.slice(i, i + 200))
    for (const v of data ?? []) mapa.set(v.id as string, v.situacao as string)
  }
  return mapa
}

// ── Leitura ─────────────────────────────────────────────────────────────────

export type LinhaLogistica = {
  participanteId: string
  nome: string
  base: string | null
  unidadeId: string | null
  papel: string | null
  credenciado: boolean
  logistica: Logistica | null
  situacao: SituacaoLogistica
}

export async function logisticaDoCongresso(c: Congresso, tenantId?: string): Promise<LinhaLogistica[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const [parts, logs, unidades, papeis] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("congresso_participantes")
        .select("id, nome, nome_social, unidade_id, papel_id, credenciado_em, situacao")
        .eq("emp_proprietaria_id", emp)
        .eq("congresso_id", c.id)
        .in("situacao", ["confirmado", "lista_espera"])
        .order("id")
        .range(de, ate)
    ),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin.from("congresso_logistica").select(COLS).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("id").range(de, ate)
    ),
    admin.from("congresso_unidades").select("id, nome").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id),
    listarPapeis(c.id),
  ])
  const porPessoa = new Map(logs.map((r) => [r.participante_id as string, deLinha(r)]))
  const sit = await situacoesDasViagens(emp, logs.map((r) => r.viagem_id as string | null).filter((x): x is string => !!x))
  const nomeUnidade = new Map((unidades.data ?? []).map((u) => [u.id as string, u.nome as string]))
  const nomePapel = new Map(papeis.map((p) => [p.id, p.nome]))
  return parts
    .map((p) => {
      const l = porPessoa.get(p.id as string) ?? null
      return {
        participanteId: p.id as string,
        nome: ((p.nome_social as string | null) || (p.nome as string)) ?? "",
        base: p.unidade_id ? (nomeUnidade.get(p.unidade_id as string) ?? null) : null,
        unidadeId: (p.unidade_id as string | null) ?? null,
        papel: p.papel_id ? (nomePapel.get(p.papel_id as string) ?? null) : null,
        credenciado: !!p.credenciado_em,
        logistica: l,
        situacao: situacaoDaLogistica(l, l?.viagemId ? (sit.get(l.viagemId) ?? null) : null),
      }
    })
    .sort((a, b) => (a.base ?? "~").localeCompare(b.base ?? "~", "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"))
}

export async function logisticaDaPessoa(c: Congresso, tenantId: string, participanteId: string): Promise<{ logistica: Logistica | null; situacao: SituacaoLogistica }> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_logistica")
    .select(COLS)
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", c.id)
    .eq("participante_id", participanteId)
    .maybeSingle()
  const l = data ? deLinha(data as Record<string, unknown>) : null
  const sit = l?.viagemId ? (await situacoesDasViagens(tenantId, [l.viagemId])).get(l.viagemId) ?? null : null
  return { logistica: l, situacao: situacaoDaLogistica(l, sit) }
}

// ── Escrita ─────────────────────────────────────────────────────────────────

/**
 * Grava o que a pessoa precisa. Depois que a Viagens começou o atendimento,
 * a mudança é com a equipe (a reserva pode já ter custo).
 */
export async function salvarLogistica(
  c: Congresso,
  tenantId: string,
  participanteId: string,
  entrada: EntradaLogistica,
  informadoPor: Logistica["informadoPor"]
): Promise<{ erro?: string; ok?: string }> {
  const r = validarLogistica(entrada, periodoEmDatas(c))
  if ("erro" in r) return { erro: r.erro }
  const admin = await createAdminClient()
  // A pessoa tem de ser deste congresso: o upsert pelo participante sobrescreveria a linha de outro.
  const { data: dono } = await admin
    .from("congresso_participantes")
    .select("id")
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", c.id)
    .eq("id", participanteId)
    .maybeSingle()
  if (!dono) return { erro: "Participante não encontrado neste congresso." }
  const atual = await logisticaDaPessoa(c, tenantId, participanteId)
  if (!podeAlterar(atual.situacao)) return { erro: "A equipe de Viagens já está atendendo: peça a mudança à comissão." }
  const v = r.valor
  const { error } = await admin.from("congresso_logistica").upsert(
    {
      emp_proprietaria_id: tenantId,
      congresso_id: c.id,
      participante_id: participanteId,
      nao_precisa: v.naoPrecisa,
      hospedagem: v.hospedagem,
      chegada: v.chegada,
      saida: v.saida,
      quarto: v.quarto,
      dividir_com: v.dividirCom,
      transporte: v.transporte,
      cidade_origem: v.cidadeOrigem,
      modal: v.modal,
      alimentacao: v.alimentacao,
      observacoes: v.observacoes,
      informado_por: informadoPor,
      atualizado_em: new Date().toISOString(),
    },
    { onConflict: "participante_id" }
  )
  if (error) return { erro: mensagemErro(error) }
  const aviso = atual.situacao === "encaminhado" ? " O pedido que já está na Viagens não muda sozinho: avise a equipe (só ela cancela a reserva)." : ""
  return { ok: `Logística salva.${aviso}` }
}

/** Projeto do congresso: o do evento ligado; senão, o do cronograma (Fase 10). Um só lugar para o encaminhamento e o realizado. */
export async function projetoDoCongresso(c: Congresso): Promise<{ id: string; titulo: string } | null> {
  if (c.eventoId) {
    const p = await projetoDoEvento(c.eventoId).catch(() => null)
    if (p) return p
  }
  if (c.cronogramaProjetoId) {
    const titulo = await tituloDoProjeto(c.cronogramaProjetoId).catch(() => null)
    return { id: c.cronogramaProjetoId, titulo: titulo ?? "Projeto do congresso" }
  }
  return null
}

/**
 * Encaminha as necessidades à equipe de Viagens: um pedido por pessoa (quem
 * tem login como diretor ou funcionário; os demais como convidados), ligado
 * ao evento e ao projeto do congresso, com o departamento que paga. Quem já
 * tem pedido vivo fica de fora (sem duplicar, nem com dois cliques); a
 * equipe recebe um só aviso para o lote.
 */
export async function encaminharAViagens(
  c: Congresso,
  participanteIds: string[],
  d: { departamentoId: string; autor: Autor }
): Promise<{ erro?: string; ok?: string; falhas?: { nome: string; motivo: string }[] }> {
  const noEnsaio = recusaNoEnsaio(c, "o pedido à Viagens")
  if (noEnsaio) return { erro: noEnsaio }
  if (participanteIds.length > LOTE_ENCAMINHAMENTO) return { erro: `Encaminhe no máximo ${LOTE_ENCAMINHAMENTO} pessoas por vez.` }
  const r = regrasDaLogistica(c)
  if (!r.cidade) return { erro: "Informe a cidade do congresso em Configuração → Programa e grupos — é o destino das passagens." }
  if (!d.autor.usuarioId) return { erro: "Sessão sem usuário." }
  const erroDepto = await conferirDepartamento(d.departamentoId)
  if (erroDepto || !d.departamentoId) return { erro: erroDepto ?? "Escolha o departamento que paga." }
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [linhas, projeto, diretores, funcionarios, { data: pessoas }] = await Promise.all([
    logisticaDoCongresso(c, emp),
    projetoDoCongresso(c),
    diretoresParaDiaria(),
    funcionariosParaSelecao(),
    admin.from("congresso_participantes").select("id, usuario_id, email, telefone, cpf").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).in("id", participanteIds),
  ])
  const dadosDe = new Map((pessoas ?? []).map((p) => [p.id as string, p]))
  const ehDiretor = new Set(diretores.map((x) => x.usuarioId))
  const ehFuncionario = new Set(funcionarios.map((x) => x.usuarioId))
  const periodo = periodoEmDatas(c)
  const falhas: { nome: string; motivo: string }[] = []
  let criados = 0
  for (const id of participanteIds) {
    const linha = linhas.find((l) => l.participanteId === id)
    if (!linha?.logistica || !podeEncaminhar(linha.situacao)) continue
    const l = linha.logistica
    const it = itensDaViagem(l, { cidade: r.cidade, ...periodo })
    if ("erro" in it) {
      falhas.push({ nome: linha.nome, motivo: it.erro })
      continue
    }
    const p = dadosDe.get(id)
    const usuarioId = (p?.usuario_id as string | null) ?? null
    const tipo = usuarioId && ehDiretor.has(usuarioId) ? "diretor" : usuarioId && ehFuncionario.has(usuarioId) ? "funcionario" : "convidado"
    if (tipo === "convidado" && !String(p?.email ?? "").trim()) {
      falhas.push({ nome: linha.nome, motivo: "Sem e-mail na inscrição: a Viagens precisa do e-mail do convidado." })
      continue
    }
    // Reserva a linha antes de criar a viagem (a viagem anterior, cancelada ou
    // recusada, sai da linha): quem ler agora vê "sendo encaminhado" e um
    // segundo clique não acha mais nada a encaminhar.
    const marca = new Date().toISOString()
    let q = admin
      .from("congresso_logistica")
      .update({ encaminhado_em: marca, encaminhado_por: d.autor.nome, encaminhado_por_id: d.autor.usuarioId, viagem_id: null })
      .eq("id", l.id)
    q = l.encaminhadoEm ? q.eq("encaminhado_em", l.encaminhadoEm) : q.is("encaminhado_em", null)
    q = l.viagemId ? q.eq("viagem_id", l.viagemId) : q.is("viagem_id", null)
    const { data: reservada } = await q.select("id")
    if (!reservada?.length) continue
    const v = await criarViagem(
      {
        beneficiarioTipo: tipo,
        beneficiarioUsuarioId: tipo === "convidado" ? null : usuarioId,
        convidado:
          tipo === "convidado"
            ? { nome: linha.nome, cpf: (p?.cpf as string | null) ?? null, nascimento: null, email: (p?.email as string | null) ?? null, telefone: (p?.telefone as string | null) ?? null }
            : undefined,
        solicitanteId: d.autor.usuarioId,
        departamentoId: d.departamentoId,
        eventoId: c.eventoId,
        eventoExterno: c.eventoId ? null : `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`,
        projetoId: projeto?.id ?? null,
        motivo: `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}${linha.base ? ` — delegação ${linha.base}` : ""}`.slice(0, 300),
        itens: it.itens,
      },
      { avisar: false }
    )
    if (v.erro || !v.id) {
      await admin
        .from("congresso_logistica")
        .update({ encaminhado_em: l.encaminhadoEm, encaminhado_por: l.encaminhadoPor, viagem_id: l.viagemId })
        .eq("id", l.id)
        .eq("encaminhado_em", marca)
      falhas.push({ nome: linha.nome, motivo: v.erro ?? "Não foi possível criar o pedido." })
      continue
    }
    await admin.from("congresso_logistica").update({ viagem_id: v.id }).eq("id", l.id)
    criados++
  }
  if (criados > 0) {
    depoisDaResposta(() =>
      avisarQuemPode("viagens_gestao", [], {
        texto: `${criados} pedido(s) de viagem do ${c.edicao ? `${c.edicao}º ` : ""}${c.nome} para atender.`.slice(0, 300),
        link: `/painel/institucional/viagens${c.eventoId ? `?evento=${c.eventoId}` : ""}`,
        evento: "pendencia_viagens",
        fila: "viagens",
        assunto: "Pedidos de viagem do congresso",
        exceto: d.autor.usuarioId ?? undefined,
      })
    )
  }
  if (criados === 0 && falhas.length === 0) return { erro: "Ninguém da seleção tem o que encaminhar (já foi à Viagens ou não precisa)." }
  return { ok: `${criados} pedido(s) criado(s) na Viagens.${falhas.length ? ` ${falhas.length} ficaram de fora.` : ""}`, falhas }
}

// ── Orçamento ───────────────────────────────────────────────────────────────

export type LinhaDoOrcamento = { id: string; categoria: CategoriaOrcamento; descricao: string; previsto: number; ratear: boolean; ordem: number }

export async function listarOrcamento(c: Congresso, tenantId?: string): Promise<LinhaDoOrcamento[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_orcamento")
    .select("id, categoria, descricao, previsto, ratear, ordem")
    .eq("emp_proprietaria_id", tenantId ?? (await tenantAtual()))
    .eq("congresso_id", c.id)
    .order("ordem")
    .order("created_at")
  return (data ?? []).map((r) => ({
    id: r.id as string,
    categoria: r.categoria as CategoriaOrcamento,
    descricao: r.descricao as string,
    previsto: Number(r.previsto),
    ratear: !!r.ratear,
    ordem: Number(r.ordem),
  }))
}

export async function salvarLinhaOrcamento(
  c: Congresso,
  d: { id?: string; categoria: CategoriaOrcamento; descricao: string; previsto: number; ratear: boolean }
): Promise<{ erro?: string; ok?: string }> {
  const descricao = d.descricao.trim().slice(0, 200)
  if (!descricao) return { erro: "Descreva a linha do orçamento." }
  if (!Number.isFinite(d.previsto) || d.previsto < 0) return { erro: "Valor previsto inválido." }
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const linha = { categoria: d.categoria, descricao, previsto: Math.round(d.previsto * 100) / 100, ratear: d.ratear }
  const { error } = d.id
    ? await admin.from("congresso_orcamento").update(linha).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).eq("id", d.id)
    : await admin.from("congresso_orcamento").insert({ ...linha, emp_proprietaria_id: emp, congresso_id: c.id, ordem: Date.now() % 2147483647 })
  if (error) return { erro: mensagemErro(error) }
  return { ok: d.id ? "Linha atualizada." : "Linha incluída." }
}

export async function excluirLinhaOrcamento(c: Congresso, id: string): Promise<{ erro?: string; ok?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("congresso_orcamento").delete().eq("emp_proprietaria_id", await tenantAtual()).eq("congresso_id", c.id).eq("id", id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: "Linha excluída." }
}

export type Realizado = {
  projeto: { id: string; titulo: string; orcamento: number | null; total: number } | null
  hospedagem: number
  transporte: number
  outros: number
  viagens: number
}

/**
 * O que já custou: passagens e hospedagens das viagens do congresso (as
 * encaminhadas daqui e as do evento ligado), e o resto do gasto do projeto
 * em "outros". Sem projeto, só as viagens.
 */
export async function realizadoDoCongresso(c: Congresso): Promise<Realizado> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const projeto = await projetoDoCongresso(c)
  const { data: logs } = await admin.from("congresso_logistica").select("viagem_id").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).not("viagem_id", "is", null)
  const ids = new Set((logs ?? []).map((l) => l.viagem_id as string))
  if (c.eventoId) {
    const { data: doEvento } = await admin.from("viagens_solicitacoes").select("id").eq("emp_proprietaria_id", emp).eq("evento_id", c.eventoId)
    for (const v of doEvento ?? []) ids.add(v.id as string)
  }
  let hospedagem = 0
  let transporte = 0
  const lista = [...ids]
  for (let i = 0; i < lista.length; i += 100) {
    const { data: sols } = await admin.from("viagens_solicitacoes").select("id, situacao").eq("emp_proprietaria_id", emp).in("id", lista.slice(i, i + 100))
    const vivas = (sols ?? []).filter((s) => s.situacao !== "cancelada" && s.situacao !== "recusada").map((s) => s.id as string)
    if (vivas.length === 0) continue
    // Em lotes: 100 viagens podem passar de 1.000 itens (teto do PostgREST).
    const itens = await lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin.from("viagens_itens").select("id, tipo, valor").eq("emp_proprietaria_id", emp).in("solicitacao_id", vivas).order("id").range(de, ate)
    )
    for (const it of itens) {
      const v = Number(it.valor ?? 0)
      if (it.tipo === "hospedagem") hospedagem += v
      else transporte += v
    }
  }
  hospedagem = Math.round(hospedagem * 100) / 100
  transporte = Math.round(transporte * 100) / 100
  let proj: Realizado["projeto"] = null
  let outros = 0
  if (projeto) {
    const det = await obterProjeto(projeto.id).catch(() => null)
    if (det) {
      proj = { id: projeto.id, titulo: projeto.titulo, orcamento: det.orcamento, total: det.gasto.total }
      outros = Math.max(0, Math.round((det.gasto.total - det.gasto.viagens.total) * 100) / 100)
    }
  }
  return { projeto: proj, hospedagem, transporte, outros, viagens: ids.size }
}

export { resumoDoOrcamento, totalARatear }

// ── Rateio ──────────────────────────────────────────────────────────────────

export type RateioEntidade = { id: string; unidadeId: string | null; entidade: string; quantidade: number; valor: number; pagoEm: string | null; pagoValor: number | null; pagoObs: string | null }
export type LinhaFechada = { categoria: CategoriaOrcamento; descricao: string; previsto: number }
export type Rateio = {
  id: string
  base: BaseRateio
  origem: "previsto" | "informado"
  total: number
  /** As linhas do orçamento que deram o total, como estavam no fechamento (só no previsto). */
  linhas: LinhaFechada[]
  fechadoPor: string | null
  createdAt: string
  reabertoEm: string | null
  reabertoPor: string | null
  motivoReabertura: string | null
  entidades: RateioEntidade[]
}

export async function rateiosDoCongresso(c: Congresso, tenantId?: string): Promise<Rateio[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  const [{ data: rs }, { data: es }] = await Promise.all([
    admin.from("congresso_rateios").select("*").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("created_at", { ascending: false }),
    admin.from("congresso_rateio_entidades").select("*").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("entidade"),
  ])
  return (rs ?? []).map((r) => ({
    id: r.id as string,
    base: r.base as BaseRateio,
    origem: r.origem as Rateio["origem"],
    total: Number(r.total),
    linhas: Array.isArray(r.linhas) ? (r.linhas as LinhaFechada[]) : [],
    fechadoPor: (r.fechado_por as string | null) ?? null,
    createdAt: r.created_at as string,
    reabertoEm: (r.reaberto_em as string | null) ?? null,
    reabertoPor: (r.reaberto_por as string | null) ?? null,
    motivoReabertura: (r.motivo_reabertura as string | null) ?? null,
    entidades: (es ?? [])
      .filter((e) => e.rateio_id === r.id)
      .map((e) => ({
        id: e.id as string,
        unidadeId: (e.unidade_id as string | null) ?? null,
        entidade: e.entidade as string,
        quantidade: Number(e.quantidade),
        valor: Number(e.valor),
        pagoEm: (e.pago_em as string | null) ?? null,
        pagoValor: e.pago_valor == null ? null : Number(e.pago_valor),
        pagoObs: (e.pago_obs as string | null) ?? null,
      })),
  }))
}

/** Quantos de cada entidade contam na base: delegados (e natos) confirmados e, deles, os credenciados. */
export async function basesDasEntidades(c: Congresso): Promise<{ id: string; nome: string; inscritos: number; credenciados: number }[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data: us }, papeis, parts] = await Promise.all([
    admin.from("congresso_unidades").select("id, nome, ordem").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("ordem"),
    listarPapeis(c.id),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("congresso_participantes")
        .select("unidade_id, papel_id, credenciado_em")
        .eq("emp_proprietaria_id", emp)
        .eq("congresso_id", c.id)
        .eq("situacao", "confirmado")
        .order("id")
        .range(de, ate)
    ),
  ])
  const categoria = new Map(papeis.map((p) => [p.id, p.categoria]))
  const ins = new Map<string, number>()
  const cred = new Map<string, number>()
  for (const p of parts) {
    const u = p.unidade_id as string | null
    const cat = p.papel_id ? categoria.get(p.papel_id as string) : undefined
    if (!u || (cat !== "delegado" && cat !== "nato")) continue
    ins.set(u, (ins.get(u) ?? 0) + 1)
    if (p.credenciado_em) cred.set(u, (cred.get(u) ?? 0) + 1)
  }
  return (us ?? []).map((u) => ({ id: u.id as string, nome: u.nome as string, inscritos: ins.get(u.id as string) ?? 0, credenciados: cred.get(u.id as string) ?? 0 }))
}

/**
 * Fecha o rateio: guarda a base, o total, as linhas do orçamento que o
 * formaram e o valor de cada entidade. Um só fechamento em vigor; para mudar,
 * reabre (com motivo) e fecha de novo. No previsto, o total é recalculado
 * aqui (o da tela pode estar velho); no informado, vale o digitado.
 */
export async function fecharRateio(
  c: Congresso,
  d: { origem: Rateio["origem"]; total: number; autor: Autor }
): Promise<{ erro?: string; ok?: string }> {
  const r = regrasDaLogistica(c)
  if (r.despesas !== "rateio") return { erro: "A configuração não manda ratear as despesas entre as entidades." }
  let total = d.total
  let linhas: LinhaFechada[] = []
  if (d.origem === "previsto") {
    const orc = (await listarOrcamento(c)).filter((l) => l.ratear)
    linhas = orc.map((l) => ({ categoria: l.categoria, descricao: l.descricao, previsto: l.previsto }))
    total = totalARatear(orc)
    if (Math.abs(total - d.total) >= 0.005) return { erro: "O orçamento mudou desde que a tela abriu: confira o total e feche de novo." }
  }
  if (!Number.isFinite(total) || total <= 0) return { erro: "O total a ratear precisa ser maior que zero." }
  const ents = await basesDasEntidades(c)
  const qtd = new Map(ents.map((e) => [e.id, r.baseRateio === "credenciados" ? e.credenciados : r.baseRateio === "inscritos" ? e.inscritos : 1]))
  const partes = dividirRateio(total, pesosDoRateio(r.baseRateio, ents))
  if ("erro" in partes) return { erro: partes.erro }
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  // O que já foi pago no fechamento anterior (o último reaberto) continua pago no novo.
  const anterior = (await rateiosDoCongresso(c, emp)).find((x) => x.reabertoEm)
  const pagos = pagamentosAnteriores(anterior?.entidades ?? [])
  const { data: novo, error } = await admin
    .from("congresso_rateios")
    .insert({ emp_proprietaria_id: emp, congresso_id: c.id, base: r.baseRateio, origem: d.origem, total: Math.round(total * 100) / 100, linhas, fechado_por: d.autor.nome, fechado_por_id: d.autor.usuarioId })
    .select("id")
    .single()
  if (error || !novo) {
    if (error?.code === "23505") return { erro: "Já há um rateio fechado: reabra-o antes de fechar de novo." }
    return { erro: mensagemErro(error) }
  }
  const nome = new Map(ents.map((e) => [e.id, e.nome]))
  const { error: e2 } = await admin.from("congresso_rateio_entidades").insert(
    partes
      // Quem já pagou fica, mesmo que a parte nova seja zero: o pagamento não some.
      .filter((p) => p.valor > 0 || pagos.has(p.id))
      .map((p) => {
        const pg = pagos.get(p.id)
        return {
          emp_proprietaria_id: emp,
          congresso_id: c.id,
          rateio_id: novo.id,
          unidade_id: p.id,
          entidade: nome.get(p.id) ?? "?",
          quantidade: qtd.get(p.id) ?? 0,
          valor: p.valor,
          ...(pg ? { pago_em: pg.pagoEm, pago_valor: pg.pagoValor, pago_obs: pg.pagoObs } : {}),
        }
      })
  )
  if (e2) {
    // Sem as entidades o fechamento não vale: apaga (a migração dá o delete) para não travar o próximo.
    await admin.from("congresso_rateios").delete().eq("emp_proprietaria_id", emp).eq("id", novo.id)
    return { erro: mensagemErro(e2) }
  }
  const levados = partes.filter((p) => pagos.has(p.id)).length
  return { ok: levados ? `Rateio fechado. ${levados} pagamento(s) do fechamento anterior continuam registrados: confira se cobrem a parte nova.` : "Rateio fechado." }
}

export async function reabrirRateio(c: Congresso, d: { motivo: string; autor: Autor }): Promise<{ erro?: string; ok?: string }> {
  const motivo = d.motivo.trim()
  if (!motivo) return { erro: "Informe o motivo da reabertura." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_rateios")
    .update({ reaberto_em: new Date().toISOString(), reaberto_por: d.autor.nome, motivo_reabertura: motivo.slice(0, 500) })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("congresso_id", c.id)
    .is("reaberto_em", null)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "Não há rateio fechado." }
  return { ok: "Rateio reaberto. O fechamento anterior fica no histórico." }
}

export async function registrarPagamentoRateio(
  c: Congresso,
  d: { id: string; pagoEm: string | null; pagoValor: number | null; pagoObs: string | null }
): Promise<{ erro?: string; ok?: string }> {
  if (d.pagoEm && !/^\d{4}-\d{2}-\d{2}$/.test(d.pagoEm)) return { erro: "Data inválida." }
  if (d.pagoValor != null && (!Number.isFinite(d.pagoValor) || d.pagoValor < 0)) return { erro: "Valor inválido." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_rateio_entidades")
    .update({ pago_em: d.pagoEm, pago_valor: d.pagoEm ? d.pagoValor : null, pago_obs: d.pagoObs?.trim().slice(0, 300) || null })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("congresso_id", c.id)
    .eq("id", d.id)
  if (error) return { erro: mensagemErro(error) }
  return { ok: d.pagoEm ? "Pagamento registrado." : "Pagamento desfeito." }
}

// ── Link da entidade ────────────────────────────────────────────────────────

/** O que a entidade vê: a parte dela no rateio em vigor e, se cada entidade paga a sua delegação, as necessidades dela (sem alimentação). */
export async function logisticaDaEntidade(
  c: Congresso,
  tenantId: string,
  unidadeId: string
): Promise<{ rateio: (RateioEntidade & { base: BaseRateio; total: number; fechadoEm: string }) | null; necessidades: LinhaLogistica[] | null }> {
  const r = regrasDaLogistica(c)
  const [rateios, linhas] = await Promise.all([
    r.despesas === "rateio" ? rateiosDoCongresso(c, tenantId) : Promise.resolve([] as Rateio[]),
    r.despesas === "cada_entidade" ? logisticaDoCongresso(c, tenantId) : Promise.resolve(null),
  ])
  const vigente = rateios.find((x) => !x.reabertoEm)
  const minha = vigente?.entidades.find((e) => e.unidadeId === unidadeId) ?? null
  return {
    rateio: minha && vigente ? { ...minha, base: vigente.base, total: vigente.total, fechadoEm: vigente.createdAt } : null,
    necessidades: linhas
      ? linhas
          .filter((l) => l.unidadeId === unidadeId)
          .map((l) => ({ ...l, logistica: l.logistica ? { ...l.logistica, alimentacao: null } : null }))
      : null,
  }
}
