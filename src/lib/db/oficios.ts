import "server-only"
import { esquemaAusente, lerEmLotes, lerEmLotesPorIds, texto } from "@/lib/db/comum"
import { tenantAtual } from "@/lib/tenant"

import { urlArquivoDocumento } from "@/lib/db/documentos"
import { type EscopoOficios } from "@/lib/db/oficios-acesso"
import { eAutomatico, MOTIVO_CANCELAMENTO_MIN, type TipoOficio } from "@/lib/oficios-constantes"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Ofícios — documento numerado por ano. Ver supabase/oficios.sql e
 * [[confluir-ferramentas-administrativas]].
 *
 * • desfiliacao/filiacao são AUTOMÁTICOS: a lista sai de `filiacao_vinculos`
 *   da fonte pagadora (destinatario_empresa_id).
 * • O número é atribuído SÓ na emissão (max+1 do ano, ou informado), protegido
 *   pelo unique(emp, ano, numero) — colisão dispara nova tentativa.
 * • Nome/matrícula/assinante ficam em SNAPSHOT: ofício emitido é imutável.
 */

// Falta aplicar supabase/oficios.sql.
const AVISO_SQL = "Os ofícios ainda não estão ativados nesta instalação. Avise o suporte do Confluir."

/**
 * Departamentos a que a consulta se restringe: `null` = todos (sem filtro);
 * lista vazia = o escopo não alcança nada. Quem não vê todos não vê os ofícios
 * sem departamento.
 */
function idsDoEscopo(escopo?: EscopoOficios): string[] | null {
  if (!escopo || escopo.todos) return null
  return escopo.departamentos.map((d) => d.id)
}

function anoDe(data: string | null): number {
  return data ? Number(data.slice(0, 4)) : new Date().getFullYear()
}

// ── Lookups ─────────────────────────────────────────────────────────────────

export type OpcaoEmpresa = {
  id: string
  nome: string
  cnpj_cpf: string | null
  bloqueado: boolean
}

/** Empresas para o combobox de destinatário. */
export async function listarEmpresas(): Promise<OpcaoEmpresa[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  // Em lotes: o PostgREST corta em 1.000 linhas (o .limit(3000) antigo não
  // passava disso) e o cadastro de empresas já tem mais de 1.600.
  const data = await lerEmLotes((de, ate) =>
    admin
      .from("empresa")
      .select("id, nome_razao, nome_fantasia, cnpj_cpf")
      .eq("emp_proprietaria_id", emp)
      .order("nome_razao", { ascending: true })
      .order("id")
      .range(de, ate)
  ).catch(() => [] as Record<string, unknown>[])
  return data
    .map((e) => ({
      id: e.id as string,
      nome: (texto(e.nome_fantasia) ?? texto(e.nome_razao) ?? "(sem nome)") as string,
      cnpj_cpf: texto(e.cnpj_cpf),
      bloqueado: false,
    }))
    .filter((e) => e.nome !== "(sem nome)")
}

// ── Listagem ────────────────────────────────────────────────────────────────

export type OficioLinha = {
  id: string
  tipo: string | null
  numero: number | null
  ano: number | null
  data: string | null
  assunto: string | null
  destinatarioNome: string | null
  situacao: string | null
  departamentoId: string | null
}

export async function listarOficios(filtro: {
  ano?: number
  situacao?: string
  busca?: string
  departamentoId?: string
} = {}, escopo?: EscopoOficios): Promise<{ disponivel: boolean; oficios: OficioLinha[] }> {
  const ids = idsDoEscopo(escopo)
  if (ids?.length === 0) return { disponivel: true, oficios: [] }
  const admin = await createAdminClient()
  let query = admin
    .from("oficios")
    .select(
      "id, tipo, numero, ano, data, assunto, situacao, destinatario_empresa_id, destinatario_texto, departamento_id"
    )
    .eq("emp_proprietaria_id", await tenantAtual())
  if (ids) query = query.in("departamento_id", ids)

  if (filtro.departamentoId === "sem") query = query.is("departamento_id", null)
  else if (filtro.departamentoId) query = query.eq("departamento_id", filtro.departamentoId)
  if (filtro.ano) query = query.eq("ano", filtro.ano)
  if (filtro.situacao) query = query.eq("situacao", filtro.situacao)
  const busca = (filtro.busca ?? "").trim()
  if (busca) query = query.ilike("assunto", `%${busca}%`)

  const { data, error } = await query
    .order("ano", { ascending: false, nullsFirst: true })
    .order("numero", { ascending: false, nullsFirst: true })
    .order("created_at", { ascending: false })
    .limit(500)
  if (error) {
    if (esquemaAusente(error)) return { disponivel: false, oficios: [] }
    throw new Error(`Falha ao listar ofícios: ${mensagemErro(error)}`)
  }

  const linhas = data ?? []
  const nomes = await nomesDasEmpresas(
    linhas.map((o) => o.destinatario_empresa_id as string).filter(Boolean)
  )
  return {
    disponivel: true,
    oficios: linhas.map((o) => ({
      id: o.id as string,
      tipo: texto(o.tipo),
      numero: (o.numero as number | null) ?? null,
      ano: (o.ano as number | null) ?? null,
      data: texto(o.data),
      assunto: texto(o.assunto),
      destinatarioNome: o.destinatario_empresa_id
        ? (nomes.get(o.destinatario_empresa_id as string) ?? null)
        : texto(o.destinatario_texto),
      situacao: texto(o.situacao),
      departamentoId: texto(o.departamento_id),
    })),
  }
}

/**
 * Ofícios emitidos para vincular a outro registro (ex.: liberações sindicais
 * em lote): "Nº 12/2026 — Liberação de diretores — Petro Fictícia".
 */
export async function oficiosEmitidosParaVinculo(escopo?: EscopoOficios): Promise<
  { id: string; rotulo: string; destinatarioEmpresaId: string | null }[]
> {
  const ids = idsDoEscopo(escopo)
  if (ids?.length === 0) return []
  const admin = await createAdminClient()
  let query = admin
    .from("oficios")
    .select("id, numero, ano, assunto, destinatario_empresa_id, destinatario_texto")
    .eq("emp_proprietaria_id", await tenantAtual())
  if (ids) query = query.in("departamento_id", ids)
  const { data, error } = await query
    .eq("situacao", "Emitido")
    .order("ano", { ascending: false })
    .order("numero", { ascending: false })
    .limit(300)
  if (error) return []
  const linhas = data ?? []
  const nomes = await nomesDasEmpresas(linhas.map((o) => o.destinatario_empresa_id as string).filter(Boolean))
  return linhas.map((o) => {
    const destino = o.destinatario_empresa_id ? nomes.get(String(o.destinatario_empresa_id)) : texto(o.destinatario_texto)
    return {
      id: String(o.id),
      rotulo: [`Nº ${o.numero}/${o.ano}`, texto(o.assunto), destino].filter(Boolean).join(" — "),
      destinatarioEmpresaId: texto(o.destinatario_empresa_id),
    }
  })
}

async function nomesDasEmpresas(ids: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  const unicos = [...new Set(ids.filter(Boolean))]
  if (unicos.length === 0) return mapa
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa")
    .select("id, nome_razao, nome_fantasia")
    .in("id", unicos)
  for (const e of data ?? []) {
    const nome = texto(e.nome_fantasia) ?? texto(e.nome_razao)
    if (nome) mapa.set(e.id as string, nome)
  }
  return mapa
}

export async function resumoOficios(escopo?: EscopoOficios): Promise<{
  total: number
  rascunhos: number
  anoAtual: number
  emitidosAno: number
}> {
  const admin = await createAdminClient()
  const ano = new Date().getFullYear()
  const empId = await tenantAtual()
  const ids = idsDoEscopo(escopo)
  if (ids?.length === 0) return { total: 0, rascunhos: 0, anoAtual: ano, emitidosAno: 0 }
  const base = () => {
    const q = admin
      .from("oficios")
      .select("id", { count: "exact", head: true })
      .eq("emp_proprietaria_id", empId)
    return ids ? q.in("departamento_id", ids) : q
  }
  // Contagens no banco (o teto de 1.000 linhas do PostgREST subestimaria em JS).
  const [{ count: total }, { count: rascunhos }, { count: emitidosAno }] =
    await Promise.all([
      base(),
      base().eq("situacao", "Rascunho"),
      base().eq("situacao", "Emitido").eq("ano", ano),
    ])
  return {
    total: total ?? 0,
    rascunhos: rascunhos ?? 0,
    anoAtual: ano,
    emitidosAno: emitidosAno ?? 0,
  }
}

// ── Detalhe ─────────────────────────────────────────────────────────────────

export type FiliadoOficio = {
  id: string
  nome: string | null
  matricula: string | null
  vinculoId: string | null
  /** Cadastro (direto ou pelo vínculo), para o nome abrir o cadastro. */
  filiacaoId: string | null
}

/** Quem assina o ofício. No rascunho, nome e cargo vêm da diretoria; emitido, do retrato. */
export type AssinanteOficio = {
  integranteId: string | null
  nome: string | null
  cargo: string | null
}

function lerCoassinantes(valor: unknown): AssinanteOficio[] {
  if (!Array.isArray(valor)) return []
  return valor.flatMap((v) => {
    const item = (v ?? {}) as Record<string, unknown>
    const integranteId = texto(item.integrante_id)
    return integranteId ? [{ integranteId, nome: texto(item.nome), cargo: texto(item.cargo) }] : []
  })
}

/** Todos os assinantes, na ordem do documento: o principal e os demais. */
export function assinantesDoOficio(o: Pick<DetalheOficio, "assinanteIntegranteId" | "assinanteNome" | "assinanteCargo" | "coassinantes">): AssinanteOficio[] {
  const principal = o.assinanteIntegranteId || o.assinanteNome
    ? [{ integranteId: o.assinanteIntegranteId, nome: o.assinanteNome, cargo: o.assinanteCargo }]
    : []
  return [...principal, ...o.coassinantes]
}

export type DetalheOficio = {
  id: string
  tipo: string | null
  numero: number | null
  ano: number | null
  data: string | null
  sedeId: string | null
  destinatarioEmpresaId: string | null
  destinatarioNome: string | null
  destinatarioTexto: string | null
  aosCuidados: string | null
  assunto: string | null
  corpo: string | null
  saudacao: string | null
  fecho: string | null
  assinanteIntegranteId: string | null
  assinanteNome: string | null
  assinanteCargo: string | null
  /** Assinantes além do principal, na ordem do documento. */
  coassinantes: AssinanteOficio[]
  situacao: string | null
  filiados: FiliadoOficio[]
  /** Departamento do ofício — decide quem o vê (ver oficios-acesso.ts). */
  departamentoId: string | null
  departamentoNome: string | null
  redatorNome: string | null
  arquivoAssinadoUrl: string | null
  respostas: { nome: string; url: string }[]
  /**
   * Cancelamento (supabase/oficios-cancelamento.sql). Nulos em ofício não
   * cancelado, nos cancelados antes de 02/10/2026 e enquanto o SQL não roda.
   */
  canceladoEm: string | null
  canceladoPorNome: string | null
  cancelamentoMotivo: string | null
}

/** Lista JSON de caminhos (ou um caminho solto) → caminhos. */
function caminhosDe(valor: unknown): string[] {
  const bruto = texto(valor)
  if (!bruto) return []
  if (bruto.startsWith("[")) {
    try {
      const lista = JSON.parse(bruto) as unknown[]
      return lista.map((v) => texto(v)).filter((v): v is string => Boolean(v))
    } catch {
      return []
    }
  }
  return [bruto]
}

/** "oficios/<id>/resposta-ab12cd34.pdf" ou URL do CDN → nome legível. */
function nomeDoArquivo(caminho: string): string {
  const ultimo = decodeURIComponent(caminho.split("/").pop() ?? caminho)
  return ultimo.length > 60 ? `${ultimo.slice(0, 57)}…` : ultimo
}

export async function obterOficio(id: string): Promise<DetalheOficio | null> {
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("oficios")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!o) return null

  const empresaId = texto(o.destinatario_empresa_id)
  const departamentoId = texto(o.departamento_id)
  const redatorId = texto(o.redator_id)
  const respostas = caminhosDe(o.arquivos_resposta)
  const canceladoPorId = texto(o.cancelado_por_id)
  const [nomes, { data: filiados }, departamento, redator, assinadoUrl, respostasUrls, cancelador] = await Promise.all([
    empresaId ? nomesDasEmpresas([empresaId]) : Promise.resolve(new Map()),
    admin
      .from("oficios_filiados")
      .select("id, nome, matricula, vinculo_id, filiacao_id, ordem")
      .eq("oficio_id", id)
      .order("ordem", { ascending: true })
      .order("nome", { ascending: true }),
    departamentoId
      ? admin.from("empresa_departamentos").select("departamento").eq("id", departamentoId).maybeSingle()
      : Promise.resolve({ data: null }),
    redatorId
      ? admin.from("usuarios").select("nome_completo").eq("id", redatorId).maybeSingle()
      : Promise.resolve({ data: null }),
    urlArquivoDocumento(texto(o.arquivo_assinado)),
    Promise.all(respostas.map((c) => urlArquivoDocumento(c))),
    canceladoPorId
      ? admin.from("usuarios").select("nome_completo").eq("id", canceladoPorId).maybeSingle()
      : Promise.resolve({ data: null }),
  ])
  // Linhas antigas guardam só o vínculo: o cadastro vem dele.
  const semCadastro = [...new Set((filiados ?? []).filter((f) => !f.filiacao_id && f.vinculo_id).map((f) => String(f.vinculo_id)))]
  const filiadoDoVinculo = new Map<string, string>()
  if (semCadastro.length) {
    const { data: vs } = await admin.from("filiacao_vinculos").select("id, filiado_id").in("id", semCadastro)
    for (const v of vs ?? []) if (v.filiado_id) filiadoDoVinculo.set(String(v.id), String(v.filiado_id))
  }

  return {
    id: o.id as string,
    tipo: texto(o.tipo),
    numero: (o.numero as number | null) ?? null,
    ano: (o.ano as number | null) ?? null,
    data: texto(o.data),
    sedeId: texto(o.sede_id),
    destinatarioEmpresaId: empresaId,
    destinatarioNome: empresaId ? (nomes.get(empresaId) ?? null) : null,
    destinatarioTexto: texto(o.destinatario_texto),
    aosCuidados: texto(o.aos_cuidados),
    assunto: texto(o.assunto),
    corpo: texto(o.corpo),
    saudacao: texto(o.saudacao),
    fecho: texto(o.fecho),
    assinanteIntegranteId: texto(o.assinante_integrante_id),
    assinanteNome: texto(o.assinante_nome),
    assinanteCargo: texto(o.assinante_cargo),
    coassinantes: lerCoassinantes(o.coassinantes),
    situacao: texto(o.situacao),
    filiados: (filiados ?? []).map((f) => ({
      id: f.id as string,
      nome: texto(f.nome),
      matricula: texto(f.matricula),
      vinculoId: texto(f.vinculo_id),
      filiacaoId: texto(f.filiacao_id) ?? (f.vinculo_id ? (filiadoDoVinculo.get(String(f.vinculo_id)) ?? null) : null),
    })),
    departamentoId,
    departamentoNome: texto(departamento.data?.departamento),
    redatorNome: texto(redator.data?.nome_completo),
    arquivoAssinadoUrl: assinadoUrl,
    respostas: respostas.flatMap((c, i) =>
      respostasUrls[i] ? [{ nome: nomeDoArquivo(c), url: respostasUrls[i] }] : []
    ),
    canceladoEm: texto(o.cancelado_em),
    canceladoPorNome: texto(cancelador.data?.nome_completo),
    cancelamentoMotivo: texto(o.cancelamento_motivo),
  }
}

// ── Escrita (rascunho) ──────────────────────────────────────────────────────

export type DadosOficio = {
  tipo: TipoOficio
  data: string | null
  sede_id: string | null
  destinatario_empresa_id: string | null
  destinatario_texto: string | null
  aos_cuidados: string | null
  assunto: string | null
  corpo: string | null
  saudacao: string
  fecho: string
  assinante_integrante_id: string | null
  /** Demais assinantes, só o integrante (o retrato de nome e cargo vem na emissão). */
  coassinantes: { integrante_id: string }[]
  departamento_id: string | null
}

export async function criarOficio(
  dados: DadosOficio,
  redatorId?: string
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("oficios")
    .insert({
      ...dados,
      ...(redatorId ? { redator_id: redatorId } : {}),
      situacao: "Rascunho",
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Falha ao criar ofício: ${mensagemErro(error)}` }
  }
  return { id: data.id as string }
}

export async function atualizarOficio(
  id: string,
  dados: DadosOficio
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("oficios")
    .update({ ...dados, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "Rascunho")
  if (error) return { erro: `Falha ao salvar ofício: ${mensagemErro(error)}` }
  return {}
}

// ── Emissão (numeração atômica) ─────────────────────────────────────────────

/** Próximo número disponível para o ano do documento (default do campo de emissão). */
export async function proximoNumeroDoAno(data: string | null): Promise<number> {
  return proximoNumero(anoDe(data))
}

async function proximoNumero(ano: number): Promise<number> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("oficios")
    .select("numero")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("ano", ano)
    .not("numero", "is", null)
    .order("numero", { ascending: false })
    .limit(1)
  const max = data?.[0]?.numero as number | undefined
  return (max ?? 0) + 1
}

export type PreparoEmissao = {
  ano: number
  /** Número já reservado (envio recusado ou cancelado que voltou ao rascunho). */
  numeroAtual: number | null
  assinanteIntegranteId: string
  assinanteNome: string | null
  assinanteCargo: string | null
  /** Todos, na ordem do documento (o primeiro é o principal acima). */
  assinantes: { integranteId: string; nome: string | null; cargo: string | null }[]
}

/** Confere se o rascunho pode sair (assinantes, destinatário) e tira o snapshot dos assinantes. */
export async function prepararEmissao(
  id: string
): Promise<{ erro: string } | PreparoEmissao> {
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("oficios")
    .select(
      "situacao, data, numero, ano, assinante_integrante_id, coassinantes, destinatario_empresa_id, destinatario_texto"
    )
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!o) return { erro: "Ofício não encontrado." }
  if (o.situacao !== "Rascunho") return { erro: "O ofício já foi emitido, enviado para assinatura ou cancelado." }
  if (!o.assinante_integrante_id) return { erro: "Selecione o assinante (diretoria) antes de emitir." }
  if (!o.destinatario_empresa_id && !texto(o.destinatario_texto))
    return { erro: "Informe o destinatário antes de emitir." }

  const ids = [
    String(o.assinante_integrante_id),
    ...lerCoassinantes(o.coassinantes).map((c) => c.integranteId as string),
  ]
  if (new Set(ids).size !== ids.length) return { erro: "A mesma pessoa aparece mais de uma vez entre os assinantes." }
  const { data: integrantes } = await admin
    .from("diretoria_integrantes")
    .select("id, nome, cargo")
    .in("id", ids)
  const porId = new Map((integrantes ?? []).map((i) => [String(i.id), i]))
  if (ids.some((i) => !porId.has(i))) return { erro: "Assinante não encontrado na diretoria." }
  const assinantes = ids.map((i) => ({
    integranteId: i,
    nome: texto(porId.get(i)!.nome),
    cargo: texto(porId.get(i)!.cargo),
  }))

  const ano = anoDe(texto(o.data))
  return {
    ano,
    numeroAtual: o.numero != null && o.ano === ano ? (o.numero as number) : null,
    assinanteIntegranteId: assinantes[0].integranteId,
    assinanteNome: assinantes[0].nome,
    assinanteCargo: assinantes[0].cargo,
    assinantes,
  }
}

/**
 * Atribui o número do ano e grava `campos` na mesma operação (só a partir do
 * rascunho). Número já reservado é mantido; em colisão do unique, recomputa.
 */
export async function numerarOficio(
  id: string,
  preparo: PreparoEmissao,
  numeroManual: number | null,
  campos: Record<string, unknown>
): Promise<{ erro?: string; numero?: number; ano?: number }> {
  const admin = await createAdminClient()
  const { ano } = preparo
  const gravar = (numero: number) =>
    admin
      .from("oficios")
      .update({
        numero,
        ano,
        assinante_nome: preparo.assinanteNome,
        assinante_cargo: preparo.assinanteCargo,
        coassinantes: preparo.assinantes
          .slice(1)
          .map((a) => ({ integrante_id: a.integranteId, nome: a.nome, cargo: a.cargo })),
        ...campos,
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("situacao", "Rascunho")

  if (preparo.numeroAtual != null && (!numeroManual || numeroManual === preparo.numeroAtual)) {
    const { error } = await gravar(preparo.numeroAtual)
    return error ? { erro: `Falha ao emitir: ${mensagemErro(error)}` } : { numero: preparo.numeroAtual, ano }
  }

  // Tenta atribuir número; em colisão (unique), recomputa e repete.
  for (let tentativa = 0; tentativa < 6; tentativa++) {
    const numero = numeroManual && tentativa === 0 ? numeroManual : await proximoNumero(ano)
    const { error } = await gravar(numero)
    if (!error) return { numero, ano }
    if (error.code !== "23505") return { erro: `Falha ao emitir: ${mensagemErro(error)}` }
    // 23505 = número já usado; se foi manual, avisa; senão repete com max+1.
    if (numeroManual && tentativa === 0) {
      return { erro: `O número ${numeroManual}/${ano} já existe. Deixe em branco para usar o próximo.` }
    }
  }
  return { erro: "Não foi possível atribuir o número. Tente novamente." }
}

/** Emissão sem assinatura eletrônica (documento assinado à mão). */
export async function emitirOficio(
  id: string,
  numeroManual?: number | null
): Promise<{ erro?: string; numero?: number; ano?: number }> {
  const preparo = await prepararEmissao(id)
  if ("erro" in preparo) return preparo
  return numerarOficio(id, preparo, numeroManual ?? null, {
    situacao: "Emitido",
    emitido_em: new Date().toISOString(),
  })
}

/**
 * Cancela o ofício em qualquer situação (rascunho, aguardando assinatura ou
 * emitido — assinado eletronicamente, à mão ou sem assinatura).
 *
 * Cancelar é um ato POSTERIOR: só o ofício muda (situação + quando, quem e
 * por quê). Número, conteúdo, envelope de assinatura, hash, PDF assinado e
 * trilha ficam como estão — o número não volta para reuso, porque
 * proximoNumero() conta também os cancelados. O que acontece com a
 * assinatura (link pendente que deixa de valer, evento novo na trilha do
 * envelope assinado, avisos) fica em registrarCancelamentoNaAssinatura
 * (lib/db/oficios-assinatura.ts), chamada pela action logo depois.
 */
export async function cancelarOficio(
  id: string,
  dados: { motivo: string; usuarioId: string }
): Promise<{ erro?: string; situacaoAnterior?: string | null }> {
  const motivo = dados.motivo.trim()
  if (motivo.length < MOTIVO_CANCELAMENTO_MIN) {
    return { erro: `Conte o motivo do cancelamento (pelo menos ${MOTIVO_CANCELAMENTO_MIN} caracteres).` }
  }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: o } = await admin
    .from("oficios")
    .select("situacao")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!o) return { erro: "Ofício não encontrado." }
  const anterior = texto(o.situacao)
  if (anterior === "Cancelado") return { erro: "Este ofício já está cancelado." }

  const agora = new Date().toISOString()
  // A trava na situação anterior evita cancelar por cima de uma mudança
  // simultânea (ex.: a assinatura chegando no mesmo instante).
  const gravar = (campos: Record<string, unknown>) => {
    const q = admin
      .from("oficios")
      .update({ situacao: "Cancelado", updated_at: agora, ...campos })
      .eq("id", id)
      .eq("emp_proprietaria_id", emp)
    return (anterior ? q.eq("situacao", anterior) : q.is("situacao", null)).select("id")
  }
  let { data: gravado, error } = await gravar({
    cancelado_em: agora,
    cancelado_por_id: dados.usuarioId,
    cancelamento_motivo: motivo,
  })
  if (error && esquemaAusente(error)) {
    // Sem as colunas não há onde guardar quem, quando e por quê: ofício
    // emitido não se cancela assim. Rascunho e envio pendente seguem como antes.
    if (anterior === "Emitido") {
      return {
        // Falta aplicar supabase/oficios-cancelamento.sql.
        erro: "O cancelamento de ofício emitido ainda não está ativado nesta instalação. Avise o suporte do Confluir.",
      }
    }
    ;({ data: gravado, error } = await gravar({}))
  }
  if (error) return { erro: `Falha ao cancelar: ${mensagemErro(error)}` }
  if (!gravado?.length) {
    return { erro: "O ofício mudou de situação enquanto você cancelava. Recarregue a página e confira." }
  }
  return { situacaoAnterior: anterior }
}

// ── Lista de filiados (automáticos) ─────────────────────────────────────────

export type CandidatoFiliado = {
  vinculoId: string
  filiacaoId: string | null
  nome: string | null
  matricula: string | null
  data: string | null
}

/**
 * Filiados/desfiliados de uma fonte pagadora ainda não incluídos em ofício
 * emitido — candidatos para um novo ofício automático.
 */
export async function candidatosDaEmpresa(
  empresaId: string,
  tipo: "desfiliacao" | "filiacao",
  janela: { de?: string; ate?: string } = {}
): Promise<CandidatoFiliado[]> {
  const admin = await createAdminClient()
  const campoData = tipo === "desfiliacao" ? "data_desfiliacao" : "data_filiacao"

  const emp = await tenantAtual()
  // Todos os vínculos da janela (paginado). Antes pegava os 500 mais recentes
  // e só DEPOIS tirava os já oficiados — os mais antigos nunca apareciam.
  let todos: Record<string, unknown>[]
  try {
    todos = await lerEmLotes<Record<string, unknown>>((de, ate) => {
      let query = admin
        .from("filiacao_vinculos")
        .select("id, filiado_id, matricula, fonte_pg_matricula, " + campoData)
        .eq("emp_proprietaria_id", emp)
        .eq("fonte_pagadora_id", empresaId)
        .not(campoData, "is", null)
      if (janela.de) query = query.gte(campoData, janela.de)
      if (janela.ate) query = query.lte(campoData, janela.ate)
      return query.order(campoData, { ascending: false }).order("id").range(de, ate)
    })
  } catch (e) {
    throw new Error(`Falha ao buscar candidatos: ${e instanceof Error ? mensagemErro(e) : "?"}`)
  }
  if (todos.length === 0) return []

  // Exclui os já oficiados (em ofício não cancelado) e só então limita a
  // tela aos 500 mais recentes.
  const jaOficiados = await vinculosJaOficiados(todos.map((v) => v.id as string))
  const vinculos = todos.filter((v) => !jaOficiados.has(v.id as string)).slice(0, 500)

  // Nomes dos filiados.
  const filiadoIds = [...new Set(vinculos.map((v) => v.filiado_id).filter(Boolean))] as string[]
  const nomes = new Map<string, string>()
  for (let i = 0; i < filiadoIds.length; i += 200) {
    const { data: fs } = await admin
      .from("filiacoes")
      .select("id, nome_completo")
      .in("id", filiadoIds.slice(i, i + 200))
    for (const f of fs ?? []) {
      const n = texto(f.nome_completo)
      if (n) nomes.set(f.id as string, n)
    }
  }

  return vinculos
    .map((v) => {
      const filiadoId = texto(v.filiado_id)
      return {
        vinculoId: v.id as string,
        filiacaoId: filiadoId,
        nome: filiadoId ? (nomes.get(filiadoId) ?? null) : null,
        matricula: texto(v.matricula) ?? texto(v.fonte_pg_matricula),
        data: texto(v[campoData]),
      }
    })
}

async function vinculosJaOficiados(vinculoIds: string[]): Promise<Set<string>> {
  const usados = new Set<string>()
  const ids = [...new Set(vinculoIds.filter(Boolean))]
  if (ids.length === 0) return usados
  const admin = await createAdminClient()
  // Em fatias (a URL do .in() tem limite) e paginado.
  const data = await lerEmLotesPorIds<{ vinculo_id: string | null }>(ids, (fatia, de, ate) =>
    admin
      .from("oficios_filiados")
      .select("id, vinculo_id, oficios!inner(situacao)")
      .in("vinculo_id", fatia)
      .neq("oficios.situacao", "Cancelado")
      .order("id")
      .range(de, ate)
  )
  for (const r of data) {
    const v = (r as { vinculo_id: string | null }).vinculo_id
    if (v) usados.add(v)
  }
  return usados
}

export async function adicionarFiliados(
  oficioId: string,
  itens: { vinculoId?: string | null; filiacaoId?: string | null; nome: string; matricula: string | null }[]
): Promise<{ erro?: string; adicionados?: number }> {
  if (itens.length === 0) return { adicionados: 0 }
  const admin = await createAdminClient()
  const { error } = await admin.from("oficios_filiados").insert(
    itens.map((it, i) => ({
      oficio_id: oficioId,
      vinculo_id: it.vinculoId ?? null,
      filiacao_id: it.filiacaoId ?? null,
      nome: it.nome,
      matricula: it.matricula,
      ordem: i,
    }))
  )
  if (error) return { erro: `Falha ao adicionar filiados: ${mensagemErro(error)}` }
  return { adicionados: itens.length }
}

export async function removerFiliado(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("oficios_filiados").delete().eq("id", id)
  if (error) return { erro: `Falha ao remover: ${mensagemErro(error)}` }
  return {}
}

// ── Dados de impressão ──────────────────────────────────────────────────────

export type DadosImpressao = {
  oficio: DetalheOficio
  cidade: string | null
  organizacao: {
    nomeRazao: string | null
    nomeFantasia: string | null
    cnpjCpf: string | null
    logoUrl: string | null
  }
  sedes: { nome: string | null; linha1: string | null; cep: string | null; telefones: string | null }[]
}

export async function dadosImpressao(id: string): Promise<DadosImpressao | null> {
  const oficio = await obterOficio(id)
  if (!oficio) return null
  return dadosImpressaoDe(oficio)
}

/**
 * Prévia (rota /oficio/previa): o ofício como está no FORMULÁRIO, sem gravar.
 * Parte do rascunho salvo (número reservado, lista de filiados) quando há um,
 * e põe por cima os campos digitados, com nome e cargo dos assinantes de agora.
 */
export async function oficioDaPrevia(base: DetalheOficio | null, dados: DadosOficio): Promise<DetalheOficio> {
  const admin = await createAdminClient()
  const ids = [dados.assinante_integrante_id, ...dados.coassinantes.map((c) => c.integrante_id)].filter(
    (v): v is string => Boolean(v)
  )
  const [nomes, { data: integrantes }] = await Promise.all([
    dados.destinatario_empresa_id ? nomesDasEmpresas([dados.destinatario_empresa_id]) : Promise.resolve(new Map<string, string>()),
    ids.length
      ? admin.from("diretoria_integrantes").select("id, nome, cargo").in("id", ids)
      : Promise.resolve({ data: [] as { id: string; nome: string | null; cargo: string | null }[] }),
  ])
  const porId = new Map((integrantes ?? []).map((i) => [String(i.id), i]))
  const assinante = (id: string) => ({ integranteId: id, nome: texto(porId.get(id)?.nome), cargo: texto(porId.get(id)?.cargo) })
  const [principal, ...demais] = ids.map(assinante)
  return {
    id: base?.id ?? "previa",
    tipo: dados.tipo,
    numero: base?.numero ?? null,
    ano: base?.ano ?? null,
    data: dados.data,
    sedeId: dados.sede_id,
    destinatarioEmpresaId: dados.destinatario_empresa_id,
    destinatarioNome: dados.destinatario_empresa_id ? (nomes.get(dados.destinatario_empresa_id) ?? null) : null,
    destinatarioTexto: dados.destinatario_texto,
    aosCuidados: dados.aos_cuidados,
    assunto: dados.assunto,
    corpo: dados.corpo,
    saudacao: dados.saudacao,
    fecho: dados.fecho,
    assinanteIntegranteId: principal?.integranteId ?? null,
    assinanteNome: principal?.nome ?? null,
    assinanteCargo: principal?.cargo ?? null,
    coassinantes: demais,
    situacao: "Rascunho",
    filiados: base?.filiados ?? [],
    departamentoId: dados.departamento_id,
    departamentoNome: null,
    redatorNome: null,
    arquivoAssinadoUrl: null,
    respostas: [],
    canceladoEm: null,
    canceladoPorNome: null,
    cancelamentoMotivo: null,
  }
}

/** Cabeçalho, sedes e logo da entidade em volta de um ofício já montado. */
export async function dadosImpressaoDe(oficio: DetalheOficio): Promise<DadosImpressao> {
  const admin = await createAdminClient()

  const [{ data: emp }, { data: sedeCab }, { data: sedes }] = await Promise.all([
    admin
      .from("empresa")
      .select("nome_razao, nome_fantasia, cnpj_cpf, logomarca")
      .eq("id", await tenantAtual())
      .maybeSingle(),
    oficio.sedeId
      ? admin.from("empresa_sede").select("cidade, nome").eq("id", oficio.sedeId).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("empresa_sede")
      .select("nome, logradouro, numero, bairro, cidade, estado, cep, telefones")
      .eq("emp_proprietaria_id", await tenantAtual())
      .order("nome", { ascending: true }),
  ])

  let logoUrl: string | null = null
  const logo = texto(emp?.logomarca)
  if (logo) {
    if (/^(https?:)?\/\//.test(logo)) logoUrl = logo.startsWith("//") ? `https:${logo}` : logo
    else logoUrl = admin.storage.from("organizacao").getPublicUrl(logo).data.publicUrl
  }

  return {
    oficio,
    cidade: texto(sedeCab?.cidade) ?? texto(sedeCab?.nome),
    organizacao: {
      nomeRazao: texto(emp?.nome_razao),
      nomeFantasia: texto(emp?.nome_fantasia),
      cnpjCpf: texto(emp?.cnpj_cpf),
      logoUrl,
    },
    sedes: (sedes ?? []).map((s) => ({
      nome: texto(s.nome),
      linha1: [
        [texto(s.logradouro), texto(s.numero)].filter(Boolean).join(", "),
        texto(s.bairro),
        [texto(s.cidade), texto(s.estado)].filter(Boolean).join("/"),
      ]
        .filter(Boolean)
        .join(" — ") || null,
      cep: texto(s.cep),
      telefones: texto(s.telefones),
    })),
  }
}

export function eAutomaticoTipo(tipo: string | null): boolean {
  return eAutomatico(tipo)
}
