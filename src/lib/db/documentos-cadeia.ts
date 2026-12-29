import "server-only"

import { after } from "next/server"

import { lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { departamentosDasVersoes } from "@/lib/db/documentos-acesso"
import { sugerirParte } from "@/lib/db/documentos-assistente"
import { citacoesPelasChaves } from "@/lib/db/documentos-base"
import { controleAtivo, obterRevisao } from "@/lib/db/documentos-controlados"
import { preencherRascunho } from "@/lib/db/documentos-especificacao"
import { departamentosAtivos, regrasEmVigor } from "@/lib/db/documentos-regras"
import { ALCANCE_DA_CADEIA } from "@/lib/documentos-base"
import { numeroRevisao, SITUACOES_ABERTAS, type TipoControlado } from "@/lib/documentos-constantes"
import { codigoNaCadeia, compararRegras, conferirNaCadeia, lerRegras, partesPelasRegras, type MudancaDeRegra, type RegrasDocumentos } from "@/lib/documentos-regras"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { comTenant } from "@/lib/tenant-contexto"
import { origemAtual } from "@/lib/tenant-url"

/**
 * REVISÃO EM CADEIA. Quando a revisão do procedimento entra em vigor, o banco
 * registra um item por documento controlado (fa_documento_vigorar). Aqui, em
 * segundo plano, cada item é reservado, comparado com as regras novas e, se
 * atingido, ganha o rascunho com a parte mecânica pronta; o texto de parte nova
 * é pedido à IA. Cada etapa fica gravada: pode parar e continuar a qualquer
 * momento. Nada aqui envia, aprova nem numera.
 */

type Linha = Record<string, unknown>
/** Maior que o tempo máximo de uma execução: quem reservou já terminou ou caiu. */
const MINUTOS_DE_RESERVA = 15
/** A partir desta tentativa, a parte sem resposta da IA fica marcada para uma pessoa escrever. */
const TENTATIVAS_DA_IA = 3
/** Folga para uma chamada à IA terminar antes do limite da execução. */
const FOLGA_DA_IA_MS = 60_000

type Item = { id: string; documentoId: string; reserva: string; versaoId: string | null; estado: string; tentativas: number; pronta: boolean; novas: string[] }
const lerItem = (l: Linha): Item => ({
  id: String(l.id),
  documentoId: String(l.documento_id),
  reserva: String(l.reserva ?? ""),
  versaoId: texto(l.versao_id),
  estado: String(l.estado),
  tentativas: Number(l.tentativas ?? 0),
  pronta: l.rascunho_em !== null,
  novas: (l.partes_novas as string[] | null) ?? [],
})

type Contexto = { configId: string; regras: RegrasDocumentos; motivo: string; mudancasDe: (configId: string | null) => MudancaDeRegra[] }

async function montarContexto(): Promise<Contexto | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const vigor = await regrasEmVigor()
  if (!vigor) return null
  const [departamentos, configs, proc] = await Promise.all([
    departamentosAtivos(),
    admin.from("fa_documentos_config").select("id, regras").eq("emp_proprietaria_id", emp).in("situacao", ["vigente", "substituida"]),
    // A revisão do procedimento que pôs estas regras em vigor.
    admin
      .from("fa_documentos_versao")
      .select("codigo, revisao, documento:fa_documentos!fa_documentos_versao_documento_fkey!inner(norteador)")
      .eq("emp_proprietaria_id", emp)
      .eq("config_id", vigor.configId)
      .eq("situacao", "vigente")
      .eq("documento.norteador", true)
      .maybeSingle(),
  ])
  if (configs.error ?? proc.error) throw configs.error ?? proc.error
  const porId = new Map((configs.data ?? []).map((c) => [String(c.id), lerRegras(c.regras)]))
  const cache = new Map<string, MudancaDeRegra[]>()
  const p = proc.data
  return {
    ...vigor,
    motivo: `Mudança das regras dos documentos${p ? ` (${p.codigo}, revisão ${numeroRevisao(Number(p.revisao))})` : ""}`,
    mudancasDe: (id) => {
      const antes = id ? porId.get(id) : undefined
      if (!id || !antes) return []
      if (!cache.has(id)) cache.set(id, compararRegras(antes, vigor.regras, departamentos))
      return cache.get(id)!
    },
  }
}

/** Compara o documento com as regras novas e grava o rascunho. */
async function aplicarRegras(item: Item, ctx: Contexto): Promise<Item> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [doc, versoes] = await Promise.all([
    admin.from("fa_documentos").select("tipo").eq("id", item.documentoId).eq("emp_proprietaria_id", emp).single(),
    admin
      .from("fa_documentos_versao")
      .select("id, config_id, numero, situacao")
      .eq("documento_id", item.documentoId)
      .in("situacao", ["vigente", ...SITUACOES_ABERTAS]),
  ])
  if (doc.error ?? versoes.error) throw doc.error ?? versoes.error
  const tipo = String(doc.data!.tipo) as TipoControlado
  const deptos = await departamentosDasVersoes(admin, (versoes.data ?? []).map((v) => String(v.id)))
  const ler = (v: Linha | undefined) =>
    v
      ? {
          id: String(v.id),
          mudancas: ctx.mudancasDe(texto(v.config_id)),
          departamentos: deptos.get(String(v.id)) ?? [],
          numero: typeof v.numero === "number" ? v.numero : null,
          situacao: String(v.situacao),
        }
      : null
  const vigente = ler(versoes.data?.find((v) => v.situacao === "vigente"))
  const aberta = ler(versoes.data?.find((v) => v.situacao !== "vigente"))
  const { atingido, devolver } = conferirNaCadeia({ tipo, vigente, aberta })
  const base = aberta ?? vigente
  const numero = aberta?.numero ?? vigente?.numero ?? null
  const { data, error } = await admin.rpc("fa_documentos_cadeia_aplicar", {
    p_emp: emp,
    p_item: item.id,
    p_reserva: item.reserva,
    p_config: ctx.configId,
    p_aberta: aberta?.id ?? null,
    p_atingido: atingido,
    p_devolver: devolver,
    p_codigo: codigoNaCadeia(ctx.regras, tipo, base?.departamentos ?? [], numero),
    p_numero: numero,
    p_partes: partesPelasRegras(ctx.regras, tipo),
    p_motivo: ctx.motivo,
  })
  if (error) throw error
  return lerItem((Array.isArray(data) ? data[0] : data) as Linha)
}

/** Texto das partes novas em que ninguém escreveu. Devolve o que a pessoa precisa saber. */
async function escreverPartesNovas(item: Item, ate: number): Promise<{ aviso: string; erro?: string; interrompido?: boolean }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const avisos: string[] = []
  for (const chave of item.novas) {
    const r = await obterRevisao(item.versaoId!)
    // A pessoa já enviou ou descartou o rascunho: não há o que sugerir.
    if (!r || r.situacao !== "rascunho") return { aviso: avisos.join(" ") }
    const parte = r.partes.find((p) => p.chave === chave)
    if (!parte || parte.omitida || parte.texto?.trim()) continue
    const semIA = item.tentativas >= TENTATIVAS_DA_IA
    if (!semIA && Date.now() + FOLGA_DA_IA_MS > ate) return { aviso: avisos.join(" "), interrompido: true }
    const s = semIA ? {} : await sugerirParte({ versaoId: r.id, chave, pedido: "", rascunho: "", alcance: ALCANCE_DA_CADEIA, usuarioId: null })
    if (!semIA && !s.sugestao) return { aviso: avisos.join(" "), erro: s.erro ?? "A IA não respondeu." }
    const fontes = s.sugestao ? await citacoesPelasChaves(s.sugestao.fontes.map((f) => f.chave), r.documentoId, ALCANCE_DA_CADEIA) : { citacoes: [] }
    const { error } = await admin.rpc("fa_documento_salvar_parte", {
      p_emp: emp,
      p_versao: r.id,
      p_usuario: null,
      p_chave: chave,
      p_texto: s.sugestao?.corpo ?? `[PREENCHER: escreva a parte ${parte.titulo}]`,
      p_omitida: false,
      // Se alguém salvou a parte nesse meio-tempo, vale o texto da pessoa.
      p_carimbo: parte.carimbo,
      p_ia: Boolean(s.sugestao),
      p_manter: null,
      p_novas: fontes.citacoes,
    })
    if (error) return { aviso: avisos.join(" "), erro: mensagemErro(error) }
    for (const c of s.sugestao?.conflitos ?? []) avisos.push(`Conflito para decidir em ${parte.titulo}: ${c.descricao}`)
  }
  return { aviso: avisos.join(" ") }
}

export type ResultadoDaCadeia = { itens: number; falhas: number }

/** Processa a fila da entidade até acabar ou até a hora marcada. */
export async function rodarCadeia(ate: number): Promise<ResultadoDaCadeia> {
  const saida: ResultadoDaCadeia = { itens: 0, falhas: 0 }
  if (!(await controleAtivo())) return saida
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let ctx: Contexto | null = null
  // Item novo só com tempo para uma chamada à IA; o resto fica para a próxima vez.
  while (Date.now() + FOLGA_DA_IA_MS < ate) {
    const { data, error } = await admin.rpc("fa_documentos_cadeia_reservar", { p_emp: emp, p_limite: 1, p_minutos: MINUTOS_DE_RESERVA })
    if (error) throw error
    const linha = (data as Linha[] | null)?.[0]
    if (!linha) break
    let item = lerItem(linha)
    let erro: string | undefined
    let aviso = ""
    let interrompido: boolean | undefined
    try {
      ctx ??= await montarContexto()
      if (!ctx) throw new Error("A entidade ainda não tem regras em vigor.")
      if (!item.pronta) item = { ...(await aplicarRegras(item, ctx)), reserva: item.reserva }
      // Na especificação de treinamento, a parte que entrou vem do cadastro, e não da IA.
      if (item.versaoId && item.estado !== "nao_atingido") {
        const cadastro = await preencherRascunho(item.documentoId, null)
        if (cadastro.erro) throw new Error(cadastro.erro)
      }
      if (item.estado === "pendente") ({ aviso, erro, interrompido } = await escreverPartesNovas(item, ate))
    } catch (e) {
      console.error(`documentos: revisão em cadeia, item ${item.id}:`, e)
      erro = mensagemErro(e)
      ctx = null // as regras podem ter mudado
    }
    saida.itens++
    if (erro) saida.falhas++
    if (item.estado === "pendente") {
      const fim = await admin.rpc("fa_documentos_cadeia_concluir", { p_emp: emp, p_item: item.id, p_reserva: item.reserva, p_erro: erro ?? null, p_aviso: aviso || null, p_interrompido: interrompido ?? false })
      if (fim.error) throw fim.error
    }
  }
  return saida
}

/** Começa logo depois da resposta à pessoa; o que faltar continua na tarefa agendada. */
export async function comecarCadeia(): Promise<void> {
  const contexto = { tenantId: await tenantAtual(), origem: await origemAtual() }
  after(() => comTenant(contexto, () => rodarCadeia(Date.now() + 180_000)).catch((e) => console.error("documentos: revisão em cadeia:", e)))
}

// ── Acompanhamento ───────────────────────────────────────────────────────────

export type AndamentoDaCadeia = {
  iniciadaEm: string
  total: number
  aConferir: number
  /** Documentos atingidos, pela situação da revisão deles. */
  aVerificar: number
  emAprovacao: number
  concluidos: number
  naoAtingidos: number
  atencao: { id: string; documentoId: string; nome: string; erro: string }[]
}

/** A última mudança das regras, enquanto há o que acompanhar. */
export async function andamentoDaCadeia(): Promise<AndamentoDaCadeia | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: c, error } = await admin
    .from("fa_documentos_cadeias")
    .select("id, created_at")
    .eq("emp_proprietaria_id", emp)
    .neq("situacao", "encerrada")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  if (!c) return null
  const itens = await lerEmLotesPorIds<Linha>([String(c.id)], (f, de, ate) =>
    admin
      .from("fa_documentos_cadeia_itens")
      .select(
        "id, documento_id, estado, erro, versao:fa_documentos_versao!fa_documentos_cadeia_itens_versao_fkey(situacao), documento:fa_documentos!fa_documentos_cadeia_itens_documento_fkey(documento, codigo, restrito)"
      )
      .in("cadeia_id", f)
      .order("id")
      .range(de, ate)
  )
  const um = (v: unknown) => (Array.isArray(v) ? v[0] : v) as Linha | null | undefined
  const prontos = itens.filter((i) => i.estado === "pronto").map((i) => String(um(i.versao)?.situacao ?? ""))
  const conta = (...s: string[]) => prontos.filter((x) => s.includes(x)).length
  const a: AndamentoDaCadeia = {
    iniciadaEm: String(c.created_at),
    total: itens.length,
    aConferir: itens.filter((i) => i.estado === "pendente").length,
    aVerificar: conta("rascunho"),
    emAprovacao: conta("em_aprovacao", "aguardando_assinatura"),
    concluidos: conta("vigente", "substituida"),
    naoAtingidos: itens.filter((i) => i.estado === "nao_atingido").length,
    atencao: itens
      .filter((i) => i.estado === "atencao")
      .map((i) => {
        const d = um(i.documento)
        return {
          id: String(i.id),
          documentoId: String(i.documento_id),
          nome: [texto(d?.codigo), d?.restrito === true ? "Documento de acesso restrito" : texto(d?.documento)].filter(Boolean).join(" · "),
          erro: texto(i.erro) ?? "Não foi possível processar.",
        }
      }),
  }
  return a.aConferir + a.aVerificar + a.emAprovacao + a.atencao.length > 0 ? a : null
}

export async function repetirItem(id: string): Promise<{ erro?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return { erro: "Documento não encontrado." }
  const admin = await createAdminClient()
  const { error } = await admin.rpc("fa_documentos_cadeia_repetir", { p_emp: await tenantAtual(), p_item: id })
  if (error) return { erro: mensagemErro(error) }
  await comecarCadeia()
  return {}
}

export type RascunhoDaCadeia = { novas: string[]; mantidas: string[]; aviso: string | null }

/** O que a mudança das regras fez neste rascunho (null = não veio da cadeia). */
export async function rascunhoDaCadeia(versaoId: string): Promise<RascunhoDaCadeia | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_cadeia_itens")
    .select("partes_novas, partes_mantidas, aviso")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("versao_id", versaoId)
    .neq("estado", "nao_atingido")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  return data
    ? { novas: (data.partes_novas as string[]) ?? [], mantidas: (data.partes_mantidas as string[]) ?? [], aviso: texto(data.aviso) }
    : null
}
