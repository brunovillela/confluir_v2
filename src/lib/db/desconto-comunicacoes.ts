import "server-only"

import { esquemaAusente, lerEmLotes, lerEmLotesPorIds } from "@/lib/db/comum"
import { listarRemessas } from "@/lib/db/receitas"
import { regrasRepasse, unidadesDeRepasse, AVISO_SQL_REPASSE } from "@/lib/db/repasse"
import { formatarCnpjCpf } from "@/lib/formato"
import { conferirComunicado, regraEfetiva } from "@/lib/repasse"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"
import { leituraProtegida } from "@/lib/leitura-protegida"

/**
 * Inclusões e exclusões de desconto em folha a comunicar às empresas
 * (08/11/2026). Inclusão = vínculo com filiação a partir do início do
 * controle; exclusão = vínculo com desfiliação a partir dele. Fica pendente
 * até entrar numa comunicação registrada (filiacao_desconto_comunicacoes),
 * que guarda o snapshot do que foi enviado. Quem paga por Pix ou boleto não
 * tem desconto em folha e não entra.
 */

export type AcaoDesconto = "inclusao" | "exclusao"

export type ItemDesconto = {
  vinculoId: string
  filiadoId: string | null
  nome: string
  cpf: string | null
  matricula: string | null
  data: string
  acao: AcaoDesconto
  /** Empresa que recebe a comunicação (no grupo centralizado, a pagadora). */
  empresaId: string
  /** Fonte do vínculo (difere de empresaId no grupo centralizado). */
  fonteId: string
}

type VinculoBruto = {
  id: string
  filiado_id: string | null
  fonte_pagadora_id: string | null
  data_filiacao: string | null
  data_desfiliacao: string | null
  matricula: string | null
  fonte_pg_matricula: string | null
}

const FORMAS_SEM_FOLHA = new Set(["pix", "boleto"])

/** Primeiro dia da competência AAAAMM. */
const diaInicial = (c: number) => `${Math.floor(c / 100)}-${String(c % 100).padStart(2, "0")}-01`

export type PendenciasDesconto = {
  disponivel: boolean
  /** null = o controle não foi ativado (sem data de início). */
  desde: number | null
  itens: ItemDesconto[]
}

export async function pendenciasDeDesconto(empresaId?: string): Promise<PendenciasDesconto> {
  const regras = await regrasRepasse()
  if (!regras.disponivel || regras.desde === null) {
    return { disponivel: regras.disponivel, desde: regras.desde, itens: [] }
  }
  const desdeDia = diaInicial(regras.desde)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const colunas = "id, filiado_id, fonte_pagadora_id, data_filiacao, data_desfiliacao, matricula, fonte_pg_matricula"
  const [filiacoes, desfiliacoes, { unidadeDaFonte }] = await Promise.all([
    lerEmLotes<VinculoBruto>((a, b) =>
      admin
        .from("filiacao_vinculos")
        .select(colunas)
        .eq("emp_proprietaria_id", emp)
        .not("fonte_pagadora_id", "is", null)
        .gte("data_filiacao", desdeDia)
        .order("id")
        .range(a, b)
    ),
    lerEmLotes<VinculoBruto>((a, b) =>
      admin
        .from("filiacao_vinculos")
        .select(colunas)
        .eq("emp_proprietaria_id", emp)
        .not("fonte_pagadora_id", "is", null)
        .gte("data_desfiliacao", desdeDia)
        .order("id")
        .range(a, b)
    ),
    unidadesDeRepasse(),
  ])
  const vinculos = new Map<string, VinculoBruto>()
  for (const v of [...filiacoes, ...desfiliacoes]) vinculos.set(v.id, v)
  const daEmpresa = [...vinculos.values()].filter((v) => {
    const unidade = unidadeDaFonte.get(v.fonte_pagadora_id!) ?? v.fonte_pagadora_id!
    if (empresaId && unidade !== empresaId) return false
    return regraEfetiva("Associativa", regras.geral.Associativa, regras.porEmpresa.get(unidade)?.Associativa).controla
  })
  if (daEmpresa.length === 0) return { disponivel: true, desde: regras.desde, itens: [] }

  const [enviados, pessoas] = await Promise.all([
    lerEmLotesPorIds<{ id: string; vinculo_id: string; acao: string }>(
      daEmpresa.map((v) => v.id),
      (fatia, a, b) =>
        admin
          .from("filiacao_desconto_comunicacao_itens")
          .select("id, vinculo_id, acao")
          .eq("emp_proprietaria_id", emp)
          .in("vinculo_id", fatia)
          .order("vinculo_id")
          .order("id")
          .range(a, b)
    ),
    lerEmLotesPorIds<{ id: string; nome_completo: string | null; cpf: string | null; forma_recebimento: string | null }>(
      daEmpresa.flatMap((v) => (v.filiado_id ? [v.filiado_id] : [])),
      (fatia, a, b) =>
        admin
          .from("filiacoes")
          .select("id, nome_completo, cpf, forma_recebimento")
          .eq("emp_proprietaria_id", emp)
          .in("id", fatia)
          .order("id")
          .range(a, b)
    ),
  ])
  const ja = new Set(enviados.map((e) => `${e.vinculo_id}|${e.acao}`))
  const pessoa = new Map(pessoas.map((p) => [p.id, p]))
  const itens: ItemDesconto[] = []
  for (const v of daEmpresa) {
    const p = v.filiado_id ? pessoa.get(v.filiado_id) : undefined
    if (p?.forma_recebimento && FORMAS_SEM_FOLHA.has(p.forma_recebimento)) continue
    const unidade = unidadeDaFonte.get(v.fonte_pagadora_id!) ?? v.fonte_pagadora_id!
    const comum = {
      vinculoId: v.id,
      filiadoId: v.filiado_id,
      nome: p?.nome_completo ?? "(sem nome)",
      cpf: p?.cpf ?? null,
      matricula: v.fonte_pg_matricula ?? v.matricula,
      empresaId: unidade,
      fonteId: v.fonte_pagadora_id!,
    }
    const entrouNoControle = !!v.data_filiacao && v.data_filiacao >= desdeDia
    const inclusaoEnviada = ja.has(`${v.id}|inclusao`)
    // Entrou e saiu sem que a empresa soubesse da entrada: nada a comunicar.
    const saiuSemEntrar = entrouNoControle && !inclusaoEnviada
    if (entrouNoControle && !inclusaoEnviada && !v.data_desfiliacao) {
      itens.push({ ...comum, data: v.data_filiacao!, acao: "inclusao" })
    }
    if (v.data_desfiliacao && v.data_desfiliacao >= desdeDia && !ja.has(`${v.id}|exclusao`) && !saiuSemEntrar) {
      itens.push({ ...comum, data: v.data_desfiliacao, acao: "exclusao" })
    }
  }
  itens.sort((a, b) => b.acao.localeCompare(a.acao) || a.nome.localeCompare(b.nome, "pt-BR"))
  return { disponivel: true, desde: regras.desde, itens }
}

// Leitura única + pausa após falha (lib/leitura-protegida.ts): os contadores
// do painel chamam isto a cada 60 s em cada aba.
const contagemProtegida = leituraProtegida<Map<string, { inclusoes: number; exclusoes: number }>>({
  nome: "desconto/contagem",
  validadeMs: 10 * 60_000,
})

export function invalidarContagemDesconto() {
  contagemProtegida.invalidar()
}

/** Quantas pendências por empresa (para o quadro e os avisos). Cache de 10 minutos. */
export async function contagemPendenciasDesconto(): Promise<Map<string, { inclusoes: number; exclusoes: number }>> {
  const emp = await tenantAtual()
  return contagemProtegida.ler(emp, calcularContagemPendenciasDesconto)
}

async function calcularContagemPendenciasDesconto(): Promise<Map<string, { inclusoes: number; exclusoes: number }>> {
  const { itens } = await pendenciasDeDesconto()
  const porEmpresa = new Map<string, { inclusoes: number; exclusoes: number }>()
  for (const i of itens) {
    const c = porEmpresa.get(i.empresaId) ?? { inclusoes: 0, exclusoes: 0 }
    if (i.acao === "inclusao") c.inclusoes++
    else c.exclusoes++
    porEmpresa.set(i.empresaId, c)
  }
  return porEmpresa
}

export async function registrarComunicacao(dados: {
  empresaId: string
  vinculos: { vinculoId: string; acao: AcaoDesconto }[]
  meio: string
  destinatario: string | null
  referencia: string | null
  observacao: string | null
  usuarioId: string | null
  usuarioNome: string | null
}): Promise<{ id?: string; itens?: ItemDesconto[]; erro?: string }> {
  if (dados.vinculos.length === 0) return { erro: "Marque ao menos uma pessoa." }
  const { itens: pendentes } = await pendenciasDeDesconto(dados.empresaId)
  const escolhidos = new Set(dados.vinculos.map((v) => `${v.vinculoId}|${v.acao}`))
  const itens = pendentes.filter((i) => escolhidos.has(`${i.vinculoId}|${i.acao}`))
  if (itens.length === 0) return { erro: "Essas pessoas já foram comunicadas ou não estão mais pendentes. Recarregue a página." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: cab, error } = await admin
    .from("filiacao_desconto_comunicacoes")
    .insert({
      emp_proprietaria_id: emp,
      empresa_id: dados.empresaId,
      meio: dados.meio,
      destinatario: dados.destinatario,
      referencia: dados.referencia,
      observacao: dados.observacao,
      inclusoes: itens.filter((i) => i.acao === "inclusao").length,
      exclusoes: itens.filter((i) => i.acao === "exclusao").length,
      usuario_id: dados.usuarioId,
      usuario_nome: dados.usuarioNome,
    })
    .select("id")
    .single()
  if (error || !cab) {
    return { erro: error && esquemaAusente(error) ? AVISO_SQL_REPASSE : `Não foi possível registrar: ${mensagemErro(error)}` }
  }
  const { error: erroItens } = await admin.from("filiacao_desconto_comunicacao_itens").insert(
    itens.map((i) => ({
      emp_proprietaria_id: emp,
      comunicacao_id: cab.id,
      vinculo_id: i.vinculoId,
      filiado_id: i.filiadoId,
      acao: i.acao,
      nome: i.nome,
      cpf: i.cpf,
      matricula: i.matricula,
      data: i.data,
    }))
  )
  if (erroItens) return { erro: `A comunicação foi registrada, mas os nomes não: ${mensagemErro(erroItens)}` }
  return { id: cab.id, itens }
}

// ── Histórico e conferência pela relação ────────────────────────────────────

export type ComunicacaoDesconto = {
  id: string
  enviadoEm: string
  meio: string
  destinatario: string | null
  referencia: string | null
  observacao: string | null
  inclusoes: number
  exclusoes: number
  usuarioNome: string | null
  itens: (Omit<ItemDesconto, "empresaId" | "fonteId" | "vinculoId"> & {
    vinculoId: string | null
    /** Conferência pela relação da empresa depois do envio. */
    conferencia: { ok: boolean; texto: string } | null
  })[]
}

export async function comunicacoesDaEmpresa(empresaId: string, fontes: string[], limite = 20): Promise<ComunicacaoDesconto[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: cabs, error } = await admin
    .from("filiacao_desconto_comunicacoes")
    .select("id, enviado_em, meio, destinatario, referencia, observacao, inclusoes, exclusoes, usuario_nome")
    .eq("emp_proprietaria_id", emp)
    .eq("empresa_id", empresaId)
    .order("enviado_em", { ascending: false })
    .limit(limite)
  if (error) {
    if (esquemaAusente(error)) return []
    throw new Error(`Falha ao ler as comunicações: ${mensagemErro(error)}`)
  }
  if (!cabs?.length) return []
  const itens = await lerEmLotesPorIds<{
    id: string
    comunicacao_id: string
    vinculo_id: string | null
    filiado_id: string | null
    acao: AcaoDesconto
    nome: string | null
    cpf: string | null
    matricula: string | null
    data: string | null
  }>(
    cabs.map((c) => c.id),
    (fatia, a, b) =>
      admin
        .from("filiacao_desconto_comunicacao_itens")
        .select("id, comunicacao_id, vinculo_id, filiado_id, acao, nome, cpf, matricula, data")
        .eq("emp_proprietaria_id", emp)
        .in("comunicacao_id", fatia)
        .order("comunicacao_id")
        .order("id")
        .range(a, b)
  )

  // Conferência: a pessoa aparece (ou não) nas relações da empresa com
  // competência do mês do envio em diante.
  const remessas = new Map((await listarRemessas()).map((r) => [r.id, r]))
  const filiados = [...new Set(itens.flatMap((i) => (i.filiado_id ? [i.filiado_id] : [])))]
  const vistos = new Map<string, number[]>()
  const ultimaCompetenciaDaEmpresa = { valor: 0 }
  if (filiados.length && fontes.length) {
    const linhas = await lerEmLotesPorIds<{ id: string; filiado_id: string; remessa_id: string; fonte_pg_id: string }>(
      filiados,
      (fatia, a, b) =>
        admin
          .from("filiacao_recebe")
          .select("id, filiado_id, remessa_id, fonte_pg_id")
          .eq("emp_proprietaria_id", emp)
          .in("filiado_id", fatia)
          .in("fonte_pg_id", fontes)
          .order("filiado_id")
          .order("id")
          .range(a, b)
    )
    for (const l of linhas) {
      const r = remessas.get(l.remessa_id)
      if (!r?.ordem || (r.tipo ?? "Associativa") !== "Associativa") continue
      vistos.set(l.filiado_id, [...(vistos.get(l.filiado_id) ?? []), r.ordem])
    }
  }
  // A competência mais recente que a empresa já mandou (para dizer "ainda não").
  if (fontes.length) {
    const maisAntigo = Math.min(...cabs.map((c) => Number(c.enviado_em.slice(0, 4)) * 100 + Number(c.enviado_em.slice(5, 7))))
    const resumo = await lerEmLotes<{ ordem: number; tipo: string; fonte_id: string }>((a, b) =>
      admin
        .rpc("filiacao_repasse_resumo", { p_emp: emp, p_de: maisAntigo, p_ate: 210012 })
        .order("ordem")
        .order("remessa_id")
        .order("fonte_id")
        .range(a, b)
    )
    const daEmpresa = new Set(fontes)
    for (const r of resumo) {
      if (r.tipo === "Associativa" && daEmpresa.has(r.fonte_id) && r.ordem > ultimaCompetenciaDaEmpresa.valor) {
        ultimaCompetenciaDaEmpresa.valor = r.ordem
      }
    }
  }

  return cabs.map((c) => {
    const mesEnvio = Number(c.enviado_em.slice(0, 4)) * 100 + Number(c.enviado_em.slice(5, 7))
    return {
      id: c.id,
      enviadoEm: c.enviado_em,
      meio: c.meio,
      destinatario: c.destinatario,
      referencia: c.referencia,
      observacao: c.observacao,
      inclusoes: c.inclusoes,
      exclusoes: c.exclusoes,
      usuarioNome: c.usuario_nome,
      itens: itens
        .filter((i) => i.comunicacao_id === c.id)
        .map((i) => {
          const conferencia = conferirComunicado(
            i.acao,
            i.filiado_id ? (vistos.get(i.filiado_id) ?? []) : [],
            ultimaCompetenciaDaEmpresa.valor,
            mesEnvio
          )
          return {
            vinculoId: i.vinculo_id,
            filiadoId: i.filiado_id,
            nome: i.nome ?? "(sem nome)",
            cpf: i.cpf,
            matricula: i.matricula,
            data: i.data ?? "",
            acao: i.acao,
            conferencia,
          }
        }),
    }
  })
}

// ── Planilha (CSV) ──────────────────────────────────────────────────────────

const celula = (v: string) => (/[;"\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v)
const dataBr = (iso: string) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "")

/** CSV (separado por ;, com BOM para o Excel) das inclusões e exclusões. */
export function csvDesconto(itens: Pick<ItemDesconto, "acao" | "nome" | "cpf" | "matricula" | "data">[]): string {
  const linhas = [
    ["Ação", "Nome", "CPF", "Matrícula", "A partir de"],
    ...itens.map((i) => [
      i.acao === "inclusao" ? "Incluir desconto" : "Excluir desconto",
      i.nome,
      i.cpf ? formatarCnpjCpf(i.cpf) : "",
      i.matricula ?? "",
      dataBr(i.data),
    ]),
  ]
  return "﻿" + linhas.map((l) => l.map(celula).join(";")).join("\r\n")
}

export { dataBr }

// ── Exclusões não cumpridas (aviso do painel e do quadro) ───────────────────

export type ExclusaoNaoCumprida = {
  empresaId: string
  empresa: string
  nome: string
  /** Cadastro da pessoa (para gerar o reembolso). */
  filiadoId: string
  desde: number
  ultima: number
  /** Competências descontadas DEPOIS do mês do envio, com o valor de cada (item 12). */
  indevidos: { competencia: number; valor: number }[]
  /** Soma do que foi descontado depois da exclusão comunicada: a devolver. */
  valorIndevido: number
}

// Leitura única + pausa após falha (lib/leitura-protegida.ts): os contadores
// do painel chamam isto a cada 60 s em cada aba, e o cálculo lê o resumo das
// relações de até 6 meses.
const exclusoesProtegidas = leituraProtegida<ExclusaoNaoCumprida[]>({
  nome: "desconto/exclusoes",
  validadeMs: 10 * 60_000,
})

export function invalidarExclusoesNaoCumpridas() {
  exclusoesProtegidas.invalidar()
}

/**
 * Quem foi comunicado como "excluir o desconto" nos últimos 6 meses e
 * continua aparecendo na relação mais recente da empresa (a partir da relação
 * do mês seguinte ao envio). Cache de 10 minutos por entidade.
 */
export async function exclusoesNaoCumpridas(): Promise<ExclusaoNaoCumprida[]> {
  const emp = await tenantAtual()
  return exclusoesProtegidas.ler(emp, () => calcularExclusoesNaoCumpridas(emp))
}

async function calcularExclusoesNaoCumpridas(emp: string): Promise<ExclusaoNaoCumprida[]> {
  const admin = await createAdminClient()
  const desde = new Date(Date.now() - 183 * 86_400_000).toISOString()
  const { data: cabs, error } = await admin
    .from("filiacao_desconto_comunicacoes")
    .select("id, empresa_id, enviado_em")
    .eq("emp_proprietaria_id", emp)
    .gt("exclusoes", 0)
    .gte("enviado_em", desde)
  if (error) throw error
  if (!cabs?.length) return []
  const itens = await lerEmLotesPorIds<{ id: string; comunicacao_id: string; filiado_id: string | null; nome: string | null }>(
    cabs.map((x) => x.id),
    (fatia, a, b) =>
      admin
        .from("filiacao_desconto_comunicacao_itens")
        .select("id, comunicacao_id, filiado_id, nome")
        .eq("emp_proprietaria_id", emp)
        .eq("acao", "exclusao")
        .in("comunicacao_id", fatia)
        .order("comunicacao_id")
        .order("id")
        .range(a, b)
  )
  const filiados = [...new Set(itens.flatMap((i) => (i.filiado_id ? [i.filiado_id] : [])))]
  if (filiados.length === 0) return []
  const { unidades, unidadeDaFonte } = await unidadesDeRepasse()
  const nomeUnidade = new Map(unidades.map((u) => [u.id, u.nome]))
  const mesMin = Math.min(...cabs.map((x) => Number(x.enviado_em.slice(0, 4)) * 100 + Number(x.enviado_em.slice(5, 7))))
  // Relações das empresas desde o primeiro envio: a última competência de cada unidade.
  const resumo = await lerEmLotes<{ ordem: number; tipo: string; fonte_id: string }>((a, b) =>
    admin
      .rpc("filiacao_repasse_resumo", { p_emp: emp, p_de: mesMin, p_ate: 210012 })
      .order("ordem")
      .order("remessa_id")
      .order("fonte_id")
      .range(a, b)
  )
  const ultimaDa = new Map<string, number>()
  for (const r of resumo) {
    if (r.tipo !== "Associativa") continue
    const u = unidadeDaFonte.get(r.fonte_id) ?? r.fonte_id
    if (r.ordem > (ultimaDa.get(u) ?? 0)) ultimaDa.set(u, r.ordem)
  }
  const remessas = new Map((await listarRemessas()).map((r) => [r.id, r]))
  const linhas = await lerEmLotesPorIds<{ id: string; filiado_id: string; remessa_id: string; fonte_pg_id: string | null; valor: number | null }>(
    filiados,
    (fatia, a, b) =>
      admin
        .from("filiacao_recebe")
        .select("id, filiado_id, remessa_id, fonte_pg_id, valor")
        .eq("emp_proprietaria_id", emp)
        .in("filiado_id", fatia)
        .order("filiado_id")
        .order("id")
        .range(a, b)
  )
  const descontos = new Map<string, number[]>()
  const valores = new Map<string, Map<number, number>>()
  for (const l of linhas) {
    const r = remessas.get(l.remessa_id)
    if (!r?.ordem || (r.tipo ?? "Associativa") !== "Associativa" || !l.fonte_pg_id) continue
    const chave = `${unidadeDaFonte.get(l.fonte_pg_id) ?? l.fonte_pg_id}|${l.filiado_id}`
    descontos.set(chave, [...(descontos.get(chave) ?? []), r.ordem])
    const porMes = valores.get(chave) ?? new Map<number, number>()
    porMes.set(r.ordem, (porMes.get(r.ordem) ?? 0) + Number(l.valor ?? 0))
    valores.set(chave, porMes)
  }
  const cab = new Map(cabs.map((x) => [x.id, x]))
  const saida: ExclusaoNaoCumprida[] = []
  for (const i of itens) {
    const cabeca = cab.get(i.comunicacao_id)
    if (!cabeca || !i.filiado_id) continue
    const mesEnvio = Number(cabeca.enviado_em.slice(0, 4)) * 100 + Number(cabeca.enviado_em.slice(5, 7))
    const ultima = ultimaDa.get(cabeca.empresa_id) ?? 0
    const r = conferirComunicado("exclusao", descontos.get(`${cabeca.empresa_id}|${i.filiado_id}`) ?? [], ultima, mesEnvio)
    if (r && !r.ok) {
      // A exclusão vale a partir da relação do mês seguinte ao envio: o que
      // veio descontado depois disso é dinheiro de quem saiu — a devolver.
      const indevidos = [...(valores.get(`${cabeca.empresa_id}|${i.filiado_id}`) ?? new Map<number, number>()).entries()]
        .filter(([c, v]) => c > mesEnvio && v > 0)
        .sort((a, b) => a[0] - b[0])
        .map(([competencia, valor]) => ({ competencia, valor: Math.round(valor * 100) / 100 }))
      saida.push({
        empresaId: cabeca.empresa_id,
        empresa: nomeUnidade.get(cabeca.empresa_id) ?? "(empresa)",
        nome: i.nome ?? "(sem nome)",
        filiadoId: i.filiado_id,
        desde: mesEnvio,
        ultima,
        indevidos,
        valorIndevido: Math.round(indevidos.reduce((s, x) => s + x.valor, 0) * 100) / 100,
      })
    }
  }
  return saida
}
