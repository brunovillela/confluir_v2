import "server-only"

import { createHash, randomBytes } from "node:crypto"

import { valor } from "@/lib/congressos/config"
import {
  conferirIndicacao,
  contaNaTaxa,
  cpfValido,
  entraPeloMinimo,
  criancaJaInscrita,
  idadeEm,
  inscricaoNaCreche,
  percentualAFavor,
  situacaoDaTaxa,
  taxaDaEntidade,
  textoDaIndicacao,
  type SituacaoTaxa,
} from "@/lib/congressos/entidades"
import { limparCpf } from "@/lib/congressos/regras"
import { lerEmLotes } from "@/lib/db/comum"
import { listarPapeis, listarPrograma, painelDoCongresso, type Congresso, type Papel } from "@/lib/db/congressos"
import { hashToken } from "@/lib/db/congressos-inscricao"
import { propostasDeOutraEtapa, type ContextoRelatoria } from "@/lib/db/congressos-relatoria"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Congressos — entidades e cadeia de etapas (Fase 8A): link da entidade
 * para indicar a delegação, assinatura do representante legal, taxa e
 * rateio, propostas vindas de outra etapa com o percentual de origem, e a
 * creche. Regras puras em src/lib/congressos/entidades.ts.
 */

const agoraIso = () => new Date().toISOString()
const sha = (t: string) => createHash("sha256").update(t).digest("hex")
const nomeCongresso = (c: { nome: string; edicao: number | null }) => `${c.edicao ? `${c.edicao}º ` : ""}${c.nome}`

// ── Unidade com os campos da 8A ─────────────────────────────────────────────

export type EntidadeDados = {
  id: string
  nome: string
  tipo: string
  limite: number | null
  linkGeradoEm: string | null
  representanteNome: string | null
  representanteCargo: string | null
  assinadaEm: string | null
  indicacaoHash: string | null
  taxaPagaEm: string | null
  taxaPagaValor: number | null
  taxaObs: string | null
}

const CAMPOS_ENTIDADE =
  "id, nome, tipo, limite_delegados, link_gerado_em, representante_nome, representante_cargo, indicacao_assinada_em, indicacao_hash, taxa_paga_em, taxa_paga_valor, taxa_obs"

function paraEntidade(r: Record<string, unknown>): EntidadeDados {
  return {
    id: r.id as string,
    nome: r.nome as string,
    tipo: r.tipo as string,
    limite: (r.limite_delegados as number | null) ?? null,
    linkGeradoEm: (r.link_gerado_em as string | null) ?? null,
    representanteNome: (r.representante_nome as string | null) ?? null,
    representanteCargo: (r.representante_cargo as string | null) ?? null,
    assinadaEm: (r.indicacao_assinada_em as string | null) ?? null,
    indicacaoHash: (r.indicacao_hash as string | null) ?? null,
    taxaPagaEm: (r.taxa_paga_em as string | null) ?? null,
    taxaPagaValor: r.taxa_paga_valor === null || r.taxa_paga_valor === undefined ? null : Number(r.taxa_paga_valor),
    taxaObs: (r.taxa_obs as string | null) ?? null,
  }
}

// ── Indicados e taxa ────────────────────────────────────────────────────────

export type IndicadoTela = { id: string; nome: string; cpf: string | null; papel: string; categoria: string; situacao: string; credenciado: boolean; origem: string }

type Base = { c: Congresso; tenantId: string }

async function indicadosDa(b: Base, unidadeId: string, papeis: Papel[]): Promise<IndicadoTela[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_participantes")
    .select("id, nome, nome_social, cpf, papel_id, situacao, credenciado_em, origem")
    .eq("emp_proprietaria_id", b.tenantId)
    .eq("congresso_id", b.c.id)
    .eq("unidade_id", unidadeId)
    .not("situacao", "in", "(cancelado,recusado)")
    .order("inscrito_em")
  const papel = new Map(papeis.map((p) => [p.id, p]))
  return (data ?? []).map((p) => ({
    id: p.id as string,
    nome: ((p.nome_social as string | null) ?? (p.nome as string)) as string,
    cpf: (p.cpf as string | null) ?? null,
    papel: p.papel_id ? (papel.get(p.papel_id as string)?.nome ?? "—") : "Sem papel",
    categoria: p.papel_id ? (papel.get(p.papel_id as string)?.categoria ?? "outro") : "outro",
    situacao: p.situacao as string,
    credenciado: !!p.credenciado_em,
    origem: p.origem as string,
  }))
}

export function regrasDasEntidades(c: Congresso) {
  return {
    documento: (valor<string>(c.config, "delegacao.documento_indicacao") ?? "nada") as string,
    suplentesPorTitular: Number(valor(c.config, "delegacao.suplentes_por_titular") ?? 1),
    taxa: (valor<string>(c.config, "elegibilidade.taxa") ?? "nenhuma") as string,
    taxaValor: Number(valor(c.config, "elegibilidade.taxa_valor") ?? 0),
    emDia: valor<boolean>(c.config, "elegibilidade.entidade_em_dia") === true,
    efeito: (valor<string>(c.config, "elegibilidade.efeito") ?? "alerta") as string,
    aprovacao: (valor<string>(c.config, "inscricao.aprovacao") ?? "automatica") as string,
  }
}

export type TaxaEntidade = { devido: number; pago: number | null; pagoEm: string | null; situacao: SituacaoTaxa }

/** Taxa de cada entidade, pelas pessoas que contam na taxa (delegado, nato e suplente), por pessoa ou em rateio. */
export async function taxasDasEntidades(c: Congresso, tenantId?: string): Promise<Map<string, TaxaEntidade>> {
  const emp = tenantId ?? (await tenantAtual())
  const r = regrasDasEntidades(c)
  const admin = await createAdminClient()
  const [{ data: us }, papeis, parts] = await Promise.all([
    admin.from("congresso_unidades").select("id, taxa_paga_em, taxa_paga_valor").eq("emp_proprietaria_id", emp).eq("congresso_id", c.id),
    listarPapeis(c.id),
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("congresso_participantes")
        .select("unidade_id, papel_id, situacao")
        .eq("emp_proprietaria_id", emp)
        .eq("congresso_id", c.id)
        .not("situacao", "in", "(cancelado,recusado,lista_espera)")
        .range(de, ate)
    ),
  ])
  const categoria = new Map(papeis.map((p) => [p.id, p.categoria]))
  // A mesma contagem nos dois modos (por pessoa e rateio): ver `contaNaTaxa`.
  const conta = new Map<string, number>()
  for (const p of parts) {
    const u = p.unidade_id as string | null
    if (!u) continue
    const cat = p.papel_id ? categoria.get(p.papel_id as string) : undefined
    if (contaNaTaxa(cat)) conta.set(u, (conta.get(u) ?? 0) + 1)
  }
  const total = [...conta.values()].reduce((a, b) => a + b, 0)
  const saida = new Map<string, TaxaEntidade>()
  for (const u of us ?? []) {
    const id = u.id as string
    const devido = taxaDaEntidade({
      modo: r.taxa,
      valor: r.taxaValor,
      delegadosDaEntidade: conta.get(id) ?? 0,
      delegadosTotal: total,
    })
    const pago = u.taxa_paga_valor === null ? null : Number(u.taxa_paga_valor)
    const pagoEm = (u.taxa_paga_em as string | null) ?? null
    saida.set(id, { devido, pago, pagoEm, situacao: situacaoDaTaxa(devido, pago, pagoEm) })
  }
  return saida
}

/** Para a mesa de credenciamento: a entidade está com a taxa pendente? */
export async function pendenciaDeTaxa(c: Congresso, unidadeId: string | null): Promise<string | null> {
  const r = regrasDasEntidades(c)
  if (!unidadeId || r.taxa === "nenhuma" || !r.emDia) return null
  const t = (await taxasDasEntidades(c)).get(unidadeId)
  if (!t || t.situacao === "paga" || t.situacao === "isenta") return null
  return t.situacao === "parcial" ? "A taxa da entidade foi paga só em parte." : "A taxa da entidade ainda não foi paga."
}

export async function registrarPagamento(c: Congresso, unidadeId: string, d: { data: string | null; valor: number | null; obs: string | null }): Promise<{ erro?: string }> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_unidades")
    .update({ taxa_paga_em: d.data || null, taxa_paga_valor: d.data ? d.valor : null, taxa_obs: d.obs?.trim() || null, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .eq("id", unidadeId)
  return error ? { erro: mensagemErro(error) } : {}
}

// ── Link da entidade ────────────────────────────────────────────────────────

/** Gera (ou troca) o link da entidade. Só o hash fica no banco; o anterior deixa de valer. */
export async function gerarLinkDaEntidade(c: Congresso, unidadeId: string): Promise<{ erro?: string; token?: string }> {
  const emp = await tenantAtual()
  const token = randomBytes(24).toString("base64url")
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_unidades")
    .update({ token_hash: hashToken(token), link_gerado_em: agoraIso(), updated_at: agoraIso() })
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .eq("id", unidadeId)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "Entidade não encontrada." }
  return { token }
}

export type AcessoEntidade = { tenantId: string; congressoId: string; entidade: EntidadeDados }

export async function entidadePeloLink(token: string, tenantId: string): Promise<AcessoEntidade | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("congresso_unidades")
    .select(`${CAMPOS_ENTIDADE}, congresso_id`)
    .eq("emp_proprietaria_id", tenantId)
    .eq("token_hash", hashToken(token))
    .maybeSingle()
  if (!data) return null
  return { tenantId, congressoId: data.congresso_id as string, entidade: paraEntidade(data) }
}

export type DadosDaEntidade = {
  entidade: EntidadeDados
  vagas: number | null
  explicacao: string
  indicados: IndicadoTela[]
  papeis: { id: string; nome: string; categoria: string }[]
  problemas: string[]
  assinatura: "nao_exigida" | "pendente" | "valida" | "desatualizada"
  textoAssinavel: string
  taxa: TaxaEntidade | null
  regras: ReturnType<typeof regrasDasEntidades>
}

/** Tudo o que a entidade (pelo link) e a comissão (no painel) veem sobre a delegação de uma entidade. */
export async function dadosDaEntidade(c: Congresso, tenantId: string, unidadeId: string): Promise<DadosDaEntidade | null> {
  const admin = await createAdminClient()
  const [{ data: u }, papeis, painel, taxas] = await Promise.all([
    admin.from("congresso_unidades").select(CAMPOS_ENTIDADE).eq("emp_proprietaria_id", tenantId).eq("congresso_id", c.id).eq("id", unidadeId).maybeSingle(),
    listarPapeis(c.id),
    painelDoCongresso(c),
    taxasDasEntidades(c, tenantId),
  ])
  if (!u) return null
  const entidade = paraEntidade(u)
  const linha = painel.unidades.find((l) => l.unidade.id === unidadeId)
  const indicados = await indicadosDa({ c, tenantId }, unidadeId, papeis)
  const regras = regrasDasEntidades(c)
  const texto = textoDaIndicacao({
    congresso: nomeCongresso(c),
    entidade: entidade.nome,
    indicados: indicados.map((i) => ({ nome: i.nome, cpf: i.cpf, categoria: i.categoria, papel: i.papel })),
  })
  const assinatura =
    regras.documento !== "ficha_assinada" && !entidade.assinadaEm
      ? "nao_exigida"
      : !entidade.assinadaEm
        ? "pendente"
        : entidade.indicacaoHash === sha(texto)
          ? "valida"
          : "desatualizada"
  return {
    entidade,
    vagas: linha?.vagas ?? entidade.limite,
    explicacao: linha?.explicacao ?? "",
    indicados,
    papeis: papeis
      .filter((p) => ["delegado", "suplente", "observador"].includes(p.categoria) && p.inscricaoPublica !== false)
      .map((p) => ({ id: p.id, nome: p.nome, categoria: p.categoria })),
    problemas: conferirIndicacao({ vagas: linha?.vagas ?? entidade.limite, suplentesPorTitular: regras.suplentesPorTitular, indicados }),
    assinatura,
    textoAssinavel: texto,
    taxa: regras.taxa === "nenhuma" ? null : (taxas.get(unidadeId) ?? null),
    regras,
  }
}

/** A entidade indica uma pessoa. Fica "inscrita" até a assinatura (se exigida) e a regra de aprovação. */
export async function indicarPessoa(
  acesso: AcessoEntidade,
  c: Congresso,
  d: { nome: string; cpf: string | null; email: string | null; telefone: string | null; genero: string | null; papelId: string }
): Promise<{ erro?: string }> {
  const nome = d.nome.trim()
  if (nome.length < 3) return { erro: "Informe o nome completo." }
  const cpf = d.cpf ? limparCpf(d.cpf) : null
  if (d.cpf && (!cpf || !cpfValido(cpf))) return { erro: "CPF inválido." }
  const dados = await dadosDaEntidade(c, acesso.tenantId, acesso.entidade.id)
  if (!dados) return { erro: "Entidade não encontrada." }
  const papel = dados.papeis.find((p) => p.id === d.papelId)
  if (!papel) return { erro: "Escolha como a pessoa participa." }
  const depois = conferirIndicacao({
    vagas: dados.vagas,
    suplentesPorTitular: dados.regras.suplentesPorTitular,
    indicados: [...dados.indicados, { categoria: papel.categoria }],
  })
  if (depois.length) return { erro: depois[0] }
  const confirmaJa = dados.regras.documento !== "ficha_assinada" && dados.regras.aprovacao === "automatica"
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_participantes")
    .insert({
      emp_proprietaria_id: acesso.tenantId,
      congresso_id: c.id,
      nome,
      cpf,
      email: d.email?.trim() || null,
      telefone: d.telefone?.trim() || null,
      genero: d.genero || null,
      papel_id: papel.id,
      unidade_id: acesso.entidade.id,
      origem: "indicacao",
      situacao: confirmaJa ? "confirmado" : "inscrito",
    })
    .select("id")
    .single()
  if (error) return { erro: error.code === "23505" ? "Já há uma pessoa com esse CPF no congresso." : mensagemErro(error) }
  await admin.from("congresso_participante_historico").insert({
    emp_proprietaria_id: acesso.tenantId,
    congresso_id: c.id,
    participante_id: data.id,
    acao: "inscricao",
    detalhe: { origem: "indicacao", via: "link da entidade", entidade: acesso.entidade.nome },
    autor_id: null,
  })
  return {}
}

/** A entidade retira alguém que indicou (antes do credenciamento). */
export async function retirarIndicado(acesso: AcessoEntidade, c: Congresso, participanteId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("congresso_participantes")
    .update({ situacao: "cancelado", updated_at: agoraIso() })
    .eq("emp_proprietaria_id", acesso.tenantId)
    .eq("congresso_id", c.id)
    .eq("unidade_id", acesso.entidade.id)
    .eq("id", participanteId)
    .is("credenciado_em", null)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if (!data?.length) return { erro: "Não dá para retirar: a pessoa já foi credenciada ou não é desta entidade." }
  await admin.from("congresso_participante_historico").insert({
    emp_proprietaria_id: acesso.tenantId,
    congresso_id: c.id,
    participante_id: participanteId,
    acao: "situacao",
    detalhe: { para: "cancelado", via: "link da entidade" },
    autor_id: null,
  })
  return {}
}

/**
 * O representante legal assina a indicação: nome, CPF e cargo, com o hash
 * da lista daquele momento, IP e navegador. Com a assinatura, os indicados
 * ficam confirmados quando a aprovação é automática.
 */
export async function assinarIndicacao(
  acesso: AcessoEntidade,
  c: Congresso,
  d: { nome: string; cpf: string; cargo: string; ip: string | null; navegador: string | null }
): Promise<{ erro?: string }> {
  const nome = d.nome.trim()
  const cpf = limparCpf(d.cpf)
  if (nome.length < 3) return { erro: "Informe o nome do representante legal." }
  if (!cpf || !cpfValido(cpf)) return { erro: "CPF do representante inválido." }
  if (d.cargo.trim().length < 2) return { erro: "Informe o cargo na entidade." }
  const dados = await dadosDaEntidade(c, acesso.tenantId, acesso.entidade.id)
  if (!dados) return { erro: "Entidade não encontrada." }
  if (!dados.indicados.length) return { erro: "Indique ao menos uma pessoa antes de assinar." }
  if (dados.problemas.length) return { erro: dados.problemas[0] }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_unidades")
    .update({
      representante_nome: nome,
      representante_cpf: cpf,
      representante_cargo: d.cargo.trim(),
      indicacao_assinada_em: agoraIso(),
      indicacao_hash: sha(dados.textoAssinavel),
      indicacao_ip: d.ip,
      indicacao_navegador: d.navegador?.slice(0, 300) ?? null,
      updated_at: agoraIso(),
    })
    .eq("emp_proprietaria_id", acesso.tenantId)
    .eq("id", acesso.entidade.id)
  if (error) return { erro: mensagemErro(error) }
  if (dados.regras.aprovacao === "automatica") {
    await admin
      .from("congresso_participantes")
      .update({ situacao: "confirmado", updated_at: agoraIso() })
      .eq("emp_proprietaria_id", acesso.tenantId)
      .eq("congresso_id", c.id)
      .eq("unidade_id", acesso.entidade.id)
      .eq("situacao", "inscrito")
  }
  return {}
}

/** Ficha da indicação (PDF): o texto assinado, quem assinou e o resumo SHA-256. */
export async function fichaDaIndicacao(c: Congresso, tenantId: string, unidadeId: string) {
  const d = await dadosDaEntidade(c, tenantId, unidadeId)
  if (!d) return null
  const admin = await createAdminClient()
  const { data: u } = await admin
    .from("congresso_unidades")
    .select("representante_cpf, indicacao_ip")
    .eq("emp_proprietaria_id", tenantId)
    .eq("id", unidadeId)
    .maybeSingle()
  const cpf = (u?.representante_cpf as string | null) ?? null
  return {
    dados: d,
    cpfMascarado: cpf ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : null,
    ip: (u?.indicacao_ip as string | null) ?? null,
    hashAtual: sha(d.textoAssinavel),
  }
}

// ── Etapas ligadas ──────────────────────────────────────────────────────────

/** % a favor de cada proposta aprovada (pela votação que a aprovou). */
async function percentuaisDoCongresso(tenantId: string, congressoId: string): Promise<Map<string, number | null>> {
  const admin = await createAdminClient()
  const [{ data: vs }, { data: itens }] = await Promise.all([
    admin
      .from("congresso_votacoes")
      .select("id, forma, a_favor, contra, abstencao, resultado, created_at")
      .eq("emp_proprietaria_id", tenantId)
      .eq("congresso_id", congressoId)
      .is("desfeita_em", null)
      .eq("resultado", "aprovada"),
    admin.from("congresso_votacao_itens").select("votacao_id, proposta_id").eq("emp_proprietaria_id", tenantId).eq("congresso_id", congressoId).not("proposta_id", "is", null),
  ])
  const votacao = new Map((vs ?? []).map((v) => [v.id as string, v]))
  const saida = new Map<string, number | null>()
  for (const i of itens ?? []) {
    const v = votacao.get(i.votacao_id as string)
    if (!v) continue
    saida.set(
      i.proposta_id as string,
      percentualAFavor({ forma: v.forma as string, aFavor: (v.a_favor as number | null) ?? null, contra: (v.contra as number | null) ?? null, abstencao: (v.abstencao as number | null) ?? null })
    )
  }
  return saida
}

/**
 * Busca, no congresso da etapa anterior, as propostas aprovadas que ainda não
 * vieram, com o percentual obtido lá e o mínimo da configuração. O eixo é
 * casado pelo nome; o rastro fica em origem_proposta_id.
 */
export async function buscarDaEtapaAnterior(ctx: ContextoRelatoria, anterior: Congresso): Promise<{ erro?: string; trazidas: number; abaixo: number }> {
  const admin = await createAdminClient()
  const minimo = Number(valor(ctx.c.config, "propostas.minimo_origem") ?? 0)
  const [{ data: ps }, { data: ja }, percentuais, progAnterior, progAqui] = await Promise.all([
    admin.from("congresso_propostas").select("id, numero, texto, eixo_id").eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", anterior.id).eq("situacao", "aprovada").order("numero"),
    admin.from("congresso_propostas").select("origem_proposta_id").eq("emp_proprietaria_id", ctx.tenantId).eq("congresso_id", ctx.c.id).not("origem_proposta_id", "is", null),
    percentuaisDoCongresso(ctx.tenantId, anterior.id),
    listarPrograma(anterior.id),
    listarPrograma(ctx.c.id),
  ])
  const vieram = new Set((ja ?? []).map((p) => p.origem_proposta_id as string))
  const nomeEixo = new Map(progAnterior.eixos.map((e) => [e.id, e.nome.trim().toLowerCase()]))
  const eixoAqui = new Map(progAqui.eixos.map((e) => [e.nome.trim().toLowerCase(), e.id]))
  let abaixo = 0
  const itens = []
  for (const p of ps ?? []) {
    if (vieram.has(p.id as string)) continue
    const pct = percentuais.get(p.id as string) ?? null
    if (!entraPeloMinimo(pct, minimo)) {
      abaixo++
      continue
    }
    const eixo = p.eixo_id ? eixoAqui.get(nomeEixo.get(p.eixo_id as string) ?? "") : undefined
    itens.push({
      texto: p.texto as string,
      eixoId: eixo ?? null,
      origemDescricao: `Aprovada no ${nomeCongresso(anterior)} (proposta ${p.numero}${pct !== null ? `, ${String(pct).replace(".", ",")}% a favor` : ""})`,
      percentual: pct,
      origemPropostaId: p.id as string,
    })
  }
  if (!itens.length) return { trazidas: 0, abaixo, erro: abaixo ? undefined : "Nenhuma proposta aprovada nova na etapa anterior." }
  const r = await propostasDeOutraEtapa(ctx, itens)
  return { erro: r.erro, trazidas: r.criadas, abaixo }
}

export { percentuaisDoCongresso }

// ── Creche ──────────────────────────────────────────────────────────────────

export function regrasDaCreche(c: Congresso) {
  return {
    ha: valor<boolean>(c.config, "programa.creche") === true,
    minima: Number(valor(c.config, "programa.creche_idade_min") ?? 1),
    maxima: Number(valor(c.config, "programa.creche_idade_max") ?? 6),
    vagas: Number(valor(c.config, "programa.creche_vagas") ?? 0),
  }
}

export type Crianca = { id: string; participanteId: string; responsavel: string; nome: string; nascimento: string; idade: number; cuidados: string | null; autorizados: string | null; situacao: string }

export async function listarCriancas(c: Congresso, tenantId?: string, participanteId?: string): Promise<Crianca[]> {
  const emp = tenantId ?? (await tenantAtual())
  const admin = await createAdminClient()
  let q = admin
    .from("congresso_criancas")
    .select("id, participante_id, nome, nascimento, cuidados, autorizados, situacao, responsavel:congresso_participantes(nome, nome_social)")
    .eq("emp_proprietaria_id", emp)
    .eq("congresso_id", c.id)
    .neq("situacao", "cancelada")
  if (participanteId) q = q.eq("participante_id", participanteId)
  const { data } = await q.order("created_at")
  const ref = (c.inicio ?? agoraIso()).slice(0, 10)
  return (data ?? []).map((x) => {
    const resp = (Array.isArray(x.responsavel) ? x.responsavel[0] : x.responsavel) as { nome: string; nome_social: string | null } | null
    return {
      id: x.id as string,
      participanteId: x.participante_id as string,
      responsavel: resp?.nome_social ?? resp?.nome ?? "—",
      nome: x.nome as string,
      nascimento: x.nascimento as string,
      idade: idadeEm(x.nascimento as string, ref),
      cuidados: (x.cuidados as string | null) ?? null,
      autorizados: (x.autorizados as string | null) ?? null,
      situacao: x.situacao as string,
    }
  })
}

export async function inscreverCrianca(
  c: Congresso,
  tenantId: string,
  participanteId: string,
  d: { nome: string; nascimento: string; cuidados: string | null; autorizados: string | null }
): Promise<{ erro?: string; ok?: string }> {
  const r = regrasDaCreche(c)
  if (!r.ha) return { erro: "Este congresso não tem creche." }
  const nome = d.nome.trim()
  if (nome.length < 2) return { erro: "Informe o nome da criança." }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.nascimento)) return { erro: "Informe a data de nascimento." }
  const idade = idadeEm(d.nascimento, (c.inicio ?? agoraIso()).slice(0, 10))
  // A mesma criança não entra duas vezes (por exemplo, pai e mãe delegados inscrevendo cada um).
  const ja = criancaJaInscrita(await listarCriancas(c, tenantId), nome, d.nascimento)
  if (ja) return { erro: ja.participanteId === participanteId ? `${ja.nome} já está inscrita(o) na creche.` : `${ja.nome} já foi inscrita(o) na creche por ${ja.responsavel}.` }
  const admin = await createAdminClient()
  const { count } = await admin
    .from("congresso_criancas")
    .select("id", { count: "exact", head: true })
    .eq("emp_proprietaria_id", tenantId)
    .eq("congresso_id", c.id)
    .in("situacao", ["inscrita", "confirmada"])
  const pode = inscricaoNaCreche({ idade, minima: r.minima, maxima: r.maxima, vagas: r.vagas, inscritas: count ?? 0 })
  if (!pode.pode) return { erro: pode.motivo }
  const { error } = await admin.from("congresso_criancas").insert({
    emp_proprietaria_id: tenantId,
    congresso_id: c.id,
    participante_id: participanteId,
    nome,
    nascimento: d.nascimento,
    cuidados: d.cuidados?.trim() || null,
    autorizados: d.autorizados?.trim() || null,
    situacao: pode.situacao,
  })
  if (error) return { erro: mensagemErro(error) }
  return { ok: pode.situacao === "lista_espera" ? (pode.motivo ?? "Na lista de espera.") : `${nome} inscrita(o) na creche.` }
}

export async function cancelarCrianca(c: Congresso, tenantId: string, id: string, participanteId?: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  let q = admin.from("congresso_criancas").update({ situacao: "cancelada", updated_at: agoraIso() }).eq("emp_proprietaria_id", tenantId).eq("congresso_id", c.id).eq("id", id)
  if (participanteId) q = q.eq("participante_id", participanteId)
  const { error } = await q
  return error ? { erro: mensagemErro(error) } : {}
}

export async function confirmarCrianca(c: Congresso, id: string, situacao: "confirmada" | "inscrita" | "lista_espera"): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("congresso_criancas")
    .update({ situacao, updated_at: agoraIso() })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("congresso_id", c.id)
    .eq("id", id)
  return error ? { erro: mensagemErro(error) } : {}
}

export type ResumoEntidade = {
  entidade: EntidadeDados
  vagas: number | null
  explicacao: string
  indicados: number
  /** Só os que ocupam vaga de delegado (delegado ou nato): é o que se compara com as vagas. */
  delegados: number
  aguardando: number
  assinatura: DadosDaEntidade["assinatura"]
  taxa: TaxaEntidade | null
}

/** Todas as entidades de uma vez (painel): vagas, indicados, assinatura e taxa. */
export async function resumoDasEntidades(c: Congresso): Promise<ResumoEntidade[]> {
  const emp = await tenantAtual()
  const admin = await createAdminClient()
  const [{ data: us }, papeis, painel, taxas] = await Promise.all([
    admin.from("congresso_unidades").select(CAMPOS_ENTIDADE).eq("emp_proprietaria_id", emp).eq("congresso_id", c.id).order("ordem").order("nome"),
    listarPapeis(c.id),
    painelDoCongresso(c),
    taxasDasEntidades(c, emp),
  ])
  const regras = regrasDasEntidades(c)
  const saida: ResumoEntidade[] = []
  for (const u of us ?? []) {
    const entidade = paraEntidade(u)
    const linha = painel.unidades.find((l) => l.unidade.id === entidade.id)
    const indicados = await indicadosDa({ c, tenantId: emp }, entidade.id, papeis)
    const texto = textoDaIndicacao({
      congresso: nomeCongresso(c),
      entidade: entidade.nome,
      indicados: indicados.map((i) => ({ nome: i.nome, cpf: i.cpf, categoria: i.categoria, papel: i.papel })),
    })
    saida.push({
      entidade,
      vagas: linha?.vagas ?? entidade.limite,
      explicacao: linha?.explicacao ?? "",
      indicados: indicados.length,
      delegados: indicados.filter((i) => i.categoria === "delegado" || i.categoria === "nato").length,
      aguardando: indicados.filter((i) => i.situacao === "inscrito").length,
      assinatura:
        regras.documento !== "ficha_assinada" && !entidade.assinadaEm
          ? "nao_exigida"
          : !entidade.assinadaEm
            ? "pendente"
            : entidade.indicacaoHash === sha(texto)
              ? "valida"
              : "desatualizada",
      taxa: regras.taxa === "nenhuma" ? null : (taxas.get(entidade.id) ?? null),
    })
  }
  return saida
}
