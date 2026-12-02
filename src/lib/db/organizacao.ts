import "server-only"
import { esquemaAusente, texto } from "@/lib/db/comum"
import { SUPABASE_URL } from "@/lib/env"
import { listarCategoriasFonte } from "@/lib/db/fonte-categorias"
import {
  type CategoriaFonte,
  type ConfigSaude,
  configSaudePadrao,
  normalizarConfigSaude,
} from "@/lib/saude-cadastros"
import { tenantAtual } from "@/lib/tenant"

import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Organização (tenant) — o registro de `empresa` cujo id é o tenant atual.
 * Identidade que alimenta o cabeçalho/rodapé dos ofícios: razão social, CNPJ,
 * logo e as sedes (`empresa_sede`). O logo fica no bucket PÚBLICO `organizacao`
 * e seu caminho em `empresa.logomarca`.
 */

/**
 * Nome curto da entidade (tenant) para e-mails e UI: nome_fantasia → nome_razao
 * → "Confluir". Data-driven (sem hardcode); robusto fora de request (fallback).
 */
export async function nomeEntidade(): Promise<string> {
  try {
    const admin = await createAdminClient()
    const { data } = await admin
      .from("empresa")
      .select("nome_fantasia, nome_razao")
      .eq("id", await tenantAtual())
      .maybeSingle()
    return texto(data?.nome_fantasia) ?? texto(data?.nome_razao) ?? "Confluir"
  } catch {
    return "Confluir"
  }
}

/**
 * E-mail de contato da organização (tenant) para usar como reply-to — assim as
 * respostas vão para o sindicato certo, enquanto o envelope segue no domínio
 * limpo da plataforma. Data-driven pelo tenant; null quando não configurado ou
 * a coluna ainda não existe.
 */
export async function emailContatoEntidade(): Promise<string | null> {
  try {
    const admin = await createAdminClient()
    const { data } = await admin
      .from("empresa")
      .select("email_contato")
      .eq("id", await tenantAtual())
      .maybeSingle()
    return texto(data?.email_contato)
  } catch {
    return null
  }
}

const TIPOS_LOGO: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  // SVG saiu: é conteúdo ativo (pode carregar script) e o bucket é público —
  // a conferência de upload (lib/uploads.ts) o recusa de qualquer forma.
}

/**
 * URL pública do logo (bucket público) — montada direto, sem cliente: é o
 * mesmo endereço que `getPublicUrl` devolve, e dispensa o service role aqui.
 */
export function urlLogo(caminho: string | null): string | null {
  if (!caminho) return null
  if (/^(https?:)?\/\//.test(caminho)) {
    return caminho.startsWith("//") ? `https:${caminho}` : caminho
  }
  const limpo = caminho.replace(/^\/+/, "")
  return `${SUPABASE_URL}/storage/v1/object/public/organizacao/${limpo.split("/").map(encodeURIComponent).join("/")}`
}

export type Organizacao = {
  id: string
  nomeRazao: string | null
  nomeFantasia: string | null
  cnpjCpf: string | null
  logomarca: string | null
  logoUrl: string | null
  /** Contato/site — configuráveis por organização (multitenant). */
  siteUrl: string | null
  emailContato: string | null
  noticiasUrl: string | null
  noticiasFeedUrl: string | null
  /** Encarregado (DPO) e data da política, divulgados em /privacidade (LGPD art. 41). */
  encarregadoNome: string | null
  encarregadoEmail: string | null
  politicaAtualizadaEm: string | null
}

export async function obterOrganizacao(): Promise<Organizacao | null> {
  const admin = await createAdminClient()
  const COLS_CONTATO =
    "id, nome_razao, nome_fantasia, cnpj_cpf, logomarca, site_url, email_contato, noticias_url, noticias_feed_url, lgpd_encarregado_nome, lgpd_encarregado_email, lgpd_politica_atualizada_em"

  const completa = await admin
    .from("empresa")
    .select(COLS_CONTATO)
    .eq("id", await tenantAtual())
    .maybeSingle()

  // Degrada para os campos básicos enquanto as colunas de contato não existem.
  let data: Record<string, unknown> | null = completa.data
  if (completa.error && esquemaAusente(completa.error)) {
    const basica = await admin
      .from("empresa")
      .select("id, nome_razao, nome_fantasia, cnpj_cpf, logomarca")
      .eq("id", await tenantAtual())
      .maybeSingle()
    data = basica.data
  }
  if (!data) return null

  const linha = data as Record<string, unknown>
  return {
    id: linha.id as string,
    nomeRazao: texto(linha.nome_razao),
    nomeFantasia: texto(linha.nome_fantasia),
    cnpjCpf: texto(linha.cnpj_cpf),
    logomarca: texto(linha.logomarca),
    logoUrl: urlLogo(texto(linha.logomarca)),
    siteUrl: texto(linha.site_url),
    emailContato: texto(linha.email_contato),
    noticiasUrl: texto(linha.noticias_url),
    noticiasFeedUrl: texto(linha.noticias_feed_url),
    encarregadoNome: texto(linha.lgpd_encarregado_nome),
    encarregadoEmail: texto(linha.lgpd_encarregado_email),
    politicaAtualizadaEm: texto(linha.lgpd_politica_atualizada_em),
  }
}

export type DadosOrganizacao = {
  nome_razao: string
  nome_fantasia: string | null
  cnpj_cpf: string | null
  site_url: string | null
  email_contato: string | null
  noticias_url: string | null
  noticias_feed_url: string | null
  lgpd_encarregado_nome: string | null
  lgpd_encarregado_email: string | null
  lgpd_politica_atualizada_em: string | null
}

export async function atualizarOrganizacao(
  dados: DadosOrganizacao
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ ...dados, updated_at: new Date().toISOString() })
    .eq("id", await tenantAtual())
  if (error) {
    if (esquemaAusente(error)) {
      return {
        // Falta aplicar supabase/organizacao-contato.sql.
        erro: "Os campos de site e contato ainda não estão ativados nesta instalação. Avise o suporte do Confluir.",
      }
    }
    return { erro: `Falha ao salvar organização: ${mensagemErro(error)}` }
  }
  return {}
}

// ── Regras de filiação (configuração do tenant) ─────────────────────────────

export type RegrasFiliacao = {
  /** Todo recebimento fica vinculado a uma fonte pagadora, qualquer que seja a forma. */
  exigeFonte: boolean
  /** false enquanto supabase/empresa-filiacao-exige-fonte.sql não rodou. */
  disponivel: boolean
}

export async function regrasFiliacao(): Promise<RegrasFiliacao> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .select("filiacao_exige_fonte")
    .eq("id", await tenantAtual())
    .maybeSingle()
  // Sem a coluna vale o comportamento de sempre: tudo entra por fonte.
  if (error) return { exigeFonte: true, disponivel: false }
  return { exigeFonte: data?.filiacao_exige_fonte !== false, disponivel: true }
}

export async function salvarRegrasFiliacao(regras: {
  exigeFonte: boolean
}): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ filiacao_exige_fonte: regras.exigeFonte, updated_at: new Date().toISOString() })
    .eq("id", await tenantAtual())
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/empresa-filiacao-exige-fonte.sql.
      return { erro: "Esta regra ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao salvar a regra: ${mensagemErro(error)}` }
  }
  return {}
}

// ── Saúde dos cadastros (configuração do tenant) ────────────────────────────

/** Configuração da saúde dos cadastros; o padrão vale enquanto a coluna não existe. */
export async function configSaudeCadastros(): Promise<{
  config: ConfigSaude
  /** Categorias de fonte (sistema + criadas): uma aba e uma chave da config cada. */
  categorias: CategoriaFonte[]
  /** false enquanto supabase/empresa-filiacao-saude-config.sql não rodou. */
  disponivel: boolean
}> {
  const admin = await createAdminClient()
  const [{ data, error }, categorias] = await Promise.all([
    admin
      .from("empresa")
      .select("filiacao_saude_config")
      .eq("id", await tenantAtual())
      .maybeSingle(),
    listarCategoriasFonte(),
  ])
  if (error) return { config: configSaudePadrao(categorias), categorias, disponivel: false }
  return {
    config: normalizarConfigSaude(data?.filiacao_saude_config, categorias),
    categorias,
    disponivel: true,
  }
}

export async function salvarConfigSaudeCadastros(
  bruto: unknown
): Promise<{ erro?: string }> {
  const config = normalizarConfigSaude(bruto, await listarCategoriasFonte())
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ filiacao_saude_config: config, updated_at: new Date().toISOString() })
    .eq("id", await tenantAtual())
  if (error) {
    if (esquemaAusente(error)) {
      // Falta aplicar supabase/empresa-filiacao-saude-config.sql.
      return { erro: "Esta configuração ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao salvar a configuração: ${mensagemErro(error)}` }
  }
  return {}
}

/** Sobe o logo no bucket público e grava o caminho em `empresa.logomarca`. */
export async function subirLogo(
  arquivo: File
): Promise<{ erro?: string }> {
  const extensao = TIPOS_LOGO[arquivo.type]
  if (!extensao) return { erro: "O logo deve ser PNG, JPG ou WEBP." }
  if (arquivo.size > 3 * 1024 * 1024) {
    return { erro: "O logo deve ter no máximo 3 MB." }
  }
  const caminho = `logo-${Date.now()}.${extensao}`
  const admin = await createAdminClient()
  const { error } = await admin.storage
    .from("organizacao")
    .upload(caminho, arquivo, { contentType: arquivo.type, upsert: true })
  if (error) return { erro: `Falha ao subir o logo: ${mensagemErro(error)}` }

  const { error: erroDb } = await admin
    .from("empresa")
    .update({ logomarca: caminho, updated_at: new Date().toISOString() })
    .eq("id", await tenantAtual())
  if (erroDb) return { erro: `Logo subiu, mas falhou ao salvar: ${mensagemErro(erroDb)}` }
  return {}
}

// ── Sedes ───────────────────────────────────────────────────────────────────

export type Sede = {
  id: string
  nome: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  telefones: string | null
}

/** "Rua X, 120 — Macaé/RJ" (null sem endereço). */
export function enderecoDaSede(sede: Sede): string | null {
  if (!sede.logradouro && !sede.cidade) return null
  const rua = [sede.logradouro, sede.numero].filter(Boolean).join(", ")
  const cidade = [sede.cidade, sede.estado].filter(Boolean).join("/")
  return [rua, cidade].filter(Boolean).join(" — ")
}

const COLS_SEDE =
  "id, nome, cep, logradouro, numero, complemento, bairro, cidade, estado, telefones"

function mapaSede(d: Record<string, unknown>): Sede {
  return {
    id: d.id as string,
    nome: texto(d.nome),
    cep: texto(d.cep),
    logradouro: texto(d.logradouro),
    numero: texto(d.numero),
    complemento: texto(d.complemento),
    bairro: texto(d.bairro),
    cidade: texto(d.cidade),
    estado: texto(d.estado),
    telefones: texto(d.telefones),
  }
}

export async function listarSedes(): Promise<{ disponivel: boolean; sedes: Sede[] }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa_sede")
    .select(COLS_SEDE)
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("nome", { ascending: true })
  if (error) {
    // coluna `telefones` ausente antes do SQL
    if (["PGRST204", "42703"].includes(error.code ?? "")) {
      return { disponivel: false, sedes: [] }
    }
    throw new Error(`Falha ao listar sedes: ${mensagemErro(error)}`)
  }
  return { disponivel: true, sedes: (data ?? []).map(mapaSede) }
}

/**
 * Nomes das sedes do tenant (para dropdowns de lotação/retirada). Fonte
 * multitenant: `empresa_sede` — nada de lista fixa por organização.
 */
export async function nomesDasSedes(): Promise<string[]> {
  const { sedes } = await listarSedes()
  return sedes
    .map((s) => s.nome)
    .filter((n): n is string => typeof n === "string" && n.trim() !== "")
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
}

export type DadosSede = {
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
  telefones: string | null
}

export async function atualizarSede(
  id: string,
  dados: DadosSede
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa_sede")
    .update(dados)
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao salvar sede: ${mensagemErro(error)}` }
  return {}
}
