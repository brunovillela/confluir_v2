import "server-only"
import { hojeSP, lerEmLotes } from "@/lib/db/comum"
import { lerDocumentoTitular, mesmoTitular, validarCnpj, validarCpf, validarNitPis } from "@/lib/cpf"
import { conferirTitularPix } from "@/lib/pix-titular"
import { formatarCnpjCpf } from "@/lib/formato"
import { casaBusca } from "@/lib/texto"
import { tenantAtual } from "@/lib/tenant"
import { mensagemErro } from "@/lib/erro-amigavel"

/** CPF (11) ou CNPJ (14) com dígitos verificadores corretos. */
function documentoValido(d: string): boolean {
  return d.length === 11 ? validarCpf(d) : d.length === 14 ? validarCnpj(d) : false
}

import { createAdminClient } from "@/lib/supabase/admin"
import { esquemaAusente } from "@/lib/db/comum"
import { ligarOrdensSemForma } from "@/lib/db/ordens-destino"
import { avisoRepetida, dadoRepetido } from "@/lib/db/dados-bancarios-repetida"
import { donosDaPessoa } from "@/lib/db/dados-bancarios-pessoa"
import { chaveDaConta, chaveDoPix, normalizarBanco, validarAgencia, validarChavePix, validarConta } from "@/lib/bancos"
import { TIPOS_CHAVE_PIX } from "@/lib/contracheques-constantes"

/**
 * Fornecedores — cadastro completo sobre linhas de `empresa`, com:
 * - endereços na tabela migrada `enderecos` (coluna nova `empresa_id`, via
 *   supabase/fornecedores.sql — leituras degradam até o SQL rodar);
 * - dados bancários na tabela migrada `dados_bancarios` (fornecedor_id);
 * - contratos (somente leitura aqui; módulo Contratos fica para depois);
 * - ordens de pagamento onde a empresa é favorecida (as legadas migraram
 *   SEM esse vínculo — a lista cobre as novas até a re-migração).
 */

// SQL: supabase/fornecedores.sql.
const AVISO_SQL =
  "O cadastro de fornecedores ainda não está completo nesta instalação. Avise o suporte do Confluir."

export type Fornecedor = {
  id: string
  nome_fantasia: string | null
  nome_razao: string | null
  /** Nome de exibição (fantasia > razão). */
  nome: string
  cnpj_cpf: string | null
  pessoa_juridica: boolean
  fornecedor_bloqueado: boolean
  /** Plataforma de venda (Mercado Livre, Amazon…): a nota vem depois, do vendedor. */
  marketplace: boolean
  /** NIT/PIS do autônomo (pessoa física), 11 dígitos — relatório de RPAs da contabilidade. */
  nit_pis: string | null
  inativa: boolean
  inativa_data: string | null
  created_at: string | null
  legado: boolean
}

export type EnderecoFornecedor = {
  id: string
  nome_endereco: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
}

export type ContaBancaria = {
  id: string
  banco: string | null
  /** Código COMPE do banco (lib/bancos). */
  banco_codigo?: string | null
  agencia: string | null
  conta: string | null
  tipo_conta: string | null
  pix: string | null
  /** Tipo da chave Pix (TIPOS_CHAVE_PIX). */
  pix_tipo?: string | null
  favorecido: string | null
  titular_documento?: string | null
  /** Arquivada: fora das escolhas de pagamento; as ordens antigas seguem com ela. */
  arquivada_em?: string | null
}

export type ContratoFornecedor = {
  id: string
  codigo: string | null
  objeto: string | null
  vigencia_inicio: string | null
  vigencia_termino: string | null
  ativo: boolean
  arquivo_contrato: string | null
  vigente: boolean
}

export type OrdemFornecedor = {
  id: string
  codigo: string | null
  descricao: string | null
  tipo: string | null
  situacao: string | null
  valor_inicial_cobranca: number | null
  valor_pago: number | null
  vencimento: string | null
  data_pagamento: string | null
  /** Detalhe da compra, quando a ordem veio de um processo de aquisição. */
  processo_compra_id: string | null
  processoCodigo: string | null
  processoProduto: string | null
}

export type FornecedorDetalhe = {
  fornecedor: Fornecedor
  /** null = coluna empresa_id ausente (rodar supabase/fornecedores.sql). */
  enderecos: EnderecoFornecedor[] | null
  contas: ContaBancaria[]
  contratosVigentes: ContratoFornecedor[]
  contratosTerminados: ContratoFornecedor[]
  ordens: OrdemFornecedor[]
}

function normalizarFornecedor(e: Record<string, unknown>): Fornecedor {
  return {
    id: String(e.id),
    nome_fantasia: (e.nome_fantasia as string | null) ?? null,
    nome_razao: (e.nome_razao as string | null) ?? null,
    nome:
      [e.nome_fantasia, e.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
    cnpj_cpf: (e.cnpj_cpf as string | null) ?? null,
    pessoa_juridica: e.pessoa_juridica === true,
    fornecedor_bloqueado: e.fornecedor_bloqueado === true || e.bloqueado === true,
    marketplace: e.marketplace === true,
    nit_pis: (e.nit_pis as string | null) ?? null,
    inativa: e.inativa === true,
    inativa_data: (e.inativa_data as string | null) ?? null,
    created_at: (e.created_at as string | null) ?? null,
    legado: Boolean(e.bubble_id),
  }
}

export async function buscarFornecedor(
  id: string
): Promise<FornecedorDetalhe | null> {
  const admin = await createAdminClient()
  const { data: e, error } = await admin
    .from("empresa")
    .select("*")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error) throw new Error(`Falha ao buscar o fornecedor: ${mensagemErro(error)}`)
  if (!e) return null

  const [enderecosRes, contasRes, contratosRes, ordensRes] = await Promise.all([
    admin
      .from("enderecos")
      .select("*")
      .eq("empresa_id", id)
      .order("created_at", { ascending: true }),
    admin
      .from("dados_bancarios")
      .select("*")
      .eq("fornecedor_id", id)
      .order("created_at", { ascending: true }),
    admin
      .from("contratos")
      .select(
        "id, codigo, objeto, vigencia_inicio, vigencia_termino, ativo, arquivo_contrato, deletado"
      )
      .eq("fornecedor_id", id)
      .not("deletado", "is", true)
      .order("vigencia_termino", { ascending: false, nullsFirst: true }),
    admin
      .from("ordens_pagamento")
      .select(
        "id, codigo, descricao, tipo, situacao, valor_inicial_cobranca, valor_pago, vencimento, data_pagamento, processo_compra_id, excluido"
      )
      .or(`fornecedor_id.eq.${id},beneficiario_fornecedor_id.eq.${id}`)
      .eq("excluido", false)
      .order("created_at", { ascending: false })
      .limit(500),
  ])

  if (enderecosRes.error && !esquemaAusente(enderecosRes.error)) {
    throw new Error(`Falha ao buscar endereços: ${mensagemErro(enderecosRes.error)}`)
  }
  if (contasRes.error && !esquemaAusente(contasRes.error)) {
    throw new Error(`Falha ao buscar contas: ${mensagemErro(contasRes.error)}`)
  }

  const hoje = hojeSP()
  const contratos = (
    (contratosRes.data ?? []) as Record<string, unknown>[]
  ).map((c) => ({
    id: String(c.id),
    codigo: (c.codigo as string | null) ?? null,
    objeto: (c.objeto as string | null) ?? null,
    vigencia_inicio: (c.vigencia_inicio as string | null) ?? null,
    vigencia_termino: (c.vigencia_termino as string | null) ?? null,
    ativo: c.ativo !== false,
    arquivo_contrato: (c.arquivo_contrato as string | null) ?? null,
    vigente:
      c.ativo !== false &&
      (!c.vigencia_termino || String(c.vigencia_termino) >= hoje),
  }))

  const ordensBrutas = (ordensRes.data ?? []) as Record<string, unknown>[]
  const processoIds = [
    ...new Set(
      ordensBrutas
        .map((o) => o.processo_compra_id)
        .filter((v): v is string => Boolean(v))
    ),
  ]
  const processos = processoIds.length
    ? await admin
        .from("compras_solicitacoes")
        .select("id, codigo, solicitacao_produto")
        .in("id", processoIds)
    : { data: [] }
  const processoPorId = new Map(
    ((processos.data ?? []) as Record<string, unknown>[]).map((p) => [
      String(p.id),
      p,
    ])
  )

  return {
    fornecedor: normalizarFornecedor(e as Record<string, unknown>),
    enderecos: enderecosRes.error
      ? null
      : ((enderecosRes.data ?? []) as Record<string, unknown>[]).map((x) => ({
          id: String(x.id),
          nome_endereco: (x.nome_endereco as string | null) ?? null,
          cep: (x.cep as string | null) ?? null,
          logradouro: (x.logradouro as string | null) ?? null,
          numero: (x.numero as string | null) ?? null,
          complemento: (x.complemento as string | null) ?? null,
          bairro: (x.bairro as string | null) ?? null,
          cidade: (x.cidade as string | null) ?? null,
          estado: (x.estado as string | null) ?? null,
        })),
    contas: contasRes.error
      ? []
      : ((contasRes.data ?? []) as Record<string, unknown>[]).map((x) => ({
          id: String(x.id),
          banco: (x.banco as string | null) ?? null,
          banco_codigo: (x.banco_codigo as string | null) ?? null,
          agencia: (x.agencia as string | null) ?? null,
          conta: (x.conta as string | null) ?? null,
          tipo_conta: (x.tipo_conta as string | null) ?? null,
          pix: (x.pix as string | null) ?? null,
          pix_tipo: (x.pix_tipo as string | null) ?? null,
          favorecido: (x.favorecido as string | null) ?? null,
          arquivada_em: (x.arquivada_em as string | null) ?? null,
        })),
    contratosVigentes: contratos.filter((c) => c.vigente),
    contratosTerminados: contratos.filter((c) => !c.vigente),
    ordens: ordensBrutas.map((o) => {
      const processoId = (o.processo_compra_id as string | null) ?? null
      const processo = processoId ? processoPorId.get(processoId) : undefined
      return {
        id: String(o.id),
        codigo: (o.codigo as string | null) ?? null,
        descricao: (o.descricao as string | null) ?? null,
        tipo: (o.tipo as string | null) ?? null,
        situacao: (o.situacao as string | null) ?? null,
        valor_inicial_cobranca:
          (o.valor_inicial_cobranca as number | null) ?? null,
        valor_pago: (o.valor_pago as number | null) ?? null,
        vencimento: (o.vencimento as string | null) ?? null,
        data_pagamento: (o.data_pagamento as string | null) ?? null,
        processo_compra_id: processoId,
        processoCodigo: (processo?.codigo as string | null) ?? null,
        processoProduto:
          (processo?.solicitacao_produto as string | null) ?? null,
      }
    }),
  }
}

// ── CRUD do fornecedor ─────────────────────────────────────────────────────

export type DadosFornecedor = {
  nome_fantasia: string | null
  nome_razao: string | null
  /** Só dígitos. */
  cnpj_cpf: string | null
  pessoa_juridica: boolean
  fornecedor_bloqueado: boolean
  /** Marketplace (supabase/compras-marketplace.sql). Ausente = não mexe. */
  marketplace?: boolean
  /** NIT/PIS (só dígitos) da pessoa física. Ausente = não mexe; PJ grava nulo. */
  nit_pis?: string | null
}

/** Coluna do NIT/PIS: só para pessoa física; ausente no formulário = não mexe. */
function camposNit(dados: DadosFornecedor): { nit_pis?: string | null } {
  if (dados.nit_pis === undefined) return {}
  return { nit_pis: dados.pessoa_juridica ? null : dados.nit_pis }
}

function validarDados(dados: DadosFornecedor): string | null {
  if (!dados.nome_fantasia?.trim() && !dados.nome_razao?.trim()) {
    return "Informe o nome fantasia ou a razão social."
  }
  if (dados.cnpj_cpf) {
    const n = dados.cnpj_cpf.length
    if (n !== 11 && n !== 14) {
      return "CNPJ/CPF deve ter 14 ou 11 dígitos."
    }
  }
  if (dados.nit_pis && !dados.pessoa_juridica && !validarNitPis(dados.nit_pis)) {
    return "NIT/PIS inválido — confira os 11 dígitos (o último é o verificador)."
  }
  return null
}

/** Recusa CNPJ/CPF já cadastrado em outra empresa não-inativa. */
async function cnpjDuplicado(
  cnpj: string,
  ignorarId?: string
): Promise<boolean> {
  return (await outroComDocumento(cnpj, ignorarId)) !== null
}

/**
 * Outro cadastro ativo com o mesmo CNPJ/CPF (só dígitos; o legado do Bubble
 * guardava com pontuação — compara as duas formas).
 */
async function outroComDocumento(
  cnpj: string,
  ignorarId?: string
): Promise<{ id: string; nome: string } | null> {
  const admin = await createAdminClient()
  const formas = [cnpj, formatarCnpjCpf(cnpj)].filter((v, i, a) => v && a.indexOf(v) === i)
  let q = admin
    .from("empresa")
    .select("id, nome_fantasia, nome_razao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("cnpj_cpf", formas)
    .not("inativa", "is", true)
    .limit(1)
  if (ignorarId) q = q.neq("id", ignorarId)
  const { data } = await q
  const e = data?.[0]
  if (!e) return null
  return { id: String(e.id), nome: String(e.nome_fantasia || e.nome_razao || "(sem nome)") }
}

export type FornecedorEncontrado = {
  id: string
  nome: string
  cnpj_cpf: string | null
  bloqueado: boolean
  /** Como foi achado: CNPJ/CPF é certeza; nome é só indício. */
  por: "documento" | "nome"
}

/**
 * Procura um fornecedor ativo do tenant pelo CNPJ/CPF (só dígitos) e, sem
 * documento ou sem achar por ele, pela razão social/nome fantasia exatos
 * (sem diferença de maiúsculas). Usado pela leitura da nota na compra direta.
 */
export async function buscarFornecedorExistente({
  cnpjCpf,
  nomes,
}: {
  cnpjCpf: string | null
  nomes: string[]
}): Promise<FornecedorEncontrado | null> {
  const admin = await createAdminClient()
  const tenant = await tenantAtual()
  const colunas =
    "id, nome_fantasia, nome_razao, cnpj_cpf, fornecedor_bloqueado, bloqueado"
  const montar = (
    e: Record<string, unknown>,
    por: FornecedorEncontrado["por"]
  ): FornecedorEncontrado => ({
    id: String(e.id),
    nome:
      [e.nome_fantasia, e.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
    cnpj_cpf: (e.cnpj_cpf as string | null) ?? null,
    bloqueado: e.fornecedor_bloqueado === true || e.bloqueado === true,
    por,
  })

  if (cnpjCpf) {
    const { data } = await admin
      .from("empresa")
      .select(colunas)
      .eq("emp_proprietaria_id", tenant)
      .eq("cnpj_cpf", cnpjCpf)
      .not("inativa", "is", true)
      .limit(1)
    if (data?.[0]) return montar(data[0], "documento")
  }

  for (const nome of nomes) {
    const termo = nome.trim().replace(/[,()%_]/g, " ").trim()
    if (termo.length < 3) continue
    const { data } = await admin
      .from("empresa")
      .select(colunas)
      .eq("emp_proprietaria_id", tenant)
      .not("inativa", "is", true)
      .or(`nome_razao.ilike.${termo},nome_fantasia.ilike.${termo}`)
      .limit(1)
    // Mesmo nome com OUTRO CNPJ é outra empresa (filial, homônima).
    const achado = data?.[0]
    if (achado && (!cnpjCpf || !achado.cnpj_cpf)) return montar(achado, "nome")
  }
  return null
}

export async function criarFornecedor(
  dados: DadosFornecedor
): Promise<{ id?: string; erro?: string }> {
  const invalido = validarDados(dados)
  if (invalido) return { erro: invalido }
  if (dados.cnpj_cpf && (await cnpjDuplicado(dados.cnpj_cpf))) {
    return { erro: "Já existe um cadastro ativo com este CNPJ/CPF." }
  }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .insert({
      nome_fantasia: dados.nome_fantasia,
      nome_razao: dados.nome_razao,
      cnpj_cpf: dados.cnpj_cpf,
      pessoa_juridica: dados.pessoa_juridica,
      fornecedor_bloqueado: dados.fornecedor_bloqueado,
      ...(dados.marketplace ? { marketplace: true } : {}),
      ...camposNit(dados),
      empresa: false,
      bloqueado: false,
      inativa: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) return { erro: `Não foi possível cadastrar: ${mensagemErro(error)}` }
  return { id: data.id }
}

/**
 * Convidado externo do custeio (21/12/2026): mora no cadastro de fornecedores,
 * como pessoa física, para não haver dois cadastros da mesma pessoa. O CPF já
 * cadastrado (fornecedor, entidade) é reaproveitado — nada nele é alterado.
 * Contato e conta entram como no cadastro do fornecedor; se a conta for
 * recusada, a pessoa fica cadastrada e o motivo volta em `avisoConta`.
 */
export async function cadastrarPessoaComoFornecedor(dados: {
  nome: string
  /** Como digitado. */
  cpf: string | null
  email: string | null
  telefone: string | null
  conta: DadosConta | null
}): Promise<{ id?: string; erro?: string; existente?: boolean; avisoConta?: string }> {
  const nome = dados.nome.trim()
  if (!nome) return { erro: "Informe o nome do convidado." }
  const cpf = (dados.cpf ?? "").replace(/\D/g, "") || null
  if (cpf && cpf.length !== 11) return { erro: "O CPF deve ter 11 dígitos." }
  const existente = cpf ? await outroComDocumento(cpf) : null
  if (existente) return { id: existente.id, existente: true }

  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .insert({
      nome_fantasia: nome,
      nome_razao: nome,
      cnpj_cpf: cpf,
      pessoa_juridica: false,
      fornecedor_bloqueado: false,
      empresa: false,
      bloqueado: false,
      inativa: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) return { erro: `Não foi possível cadastrar: ${mensagemErro(error)}` }
  const id = String(data.id)

  if (dados.email?.trim() || dados.telefone?.trim()) {
    const c = await salvarContato(id, {
      nome,
      cargo: null,
      telefone: dados.telefone?.trim() || null,
      email: dados.email?.trim() || null,
      principal: true,
      observacao: null,
      recebeOrdemCompra: false,
      recebeComprovante: Boolean(dados.email?.trim()),
    })
    if (c.erro) console.warn(`convidado ${id}: contato não gravado (${c.erro})`)
  }
  let avisoConta: string | undefined
  if (dados.conta && (dados.conta.pix?.trim() || dados.conta.conta?.trim())) {
    const r = await salvarConta(id, dados.conta)
    if (r.erro) avisoConta = r.erro
  }
  return { id, avisoConta }
}

// ── Entidades apoiadas ──────────────────────────────────────────────────────
// Mesma lógica do cadastro de fornecedores (linhas de `empresa`), recortadas
// pela flag `entidade_apoiada`. São os favorecidos possíveis de uma ajuda
// institucional. Reusa atualizar/excluir/endereços/contas do fornecedor.

export type EntidadeApoiadaLinha = {
  id: string
  nome: string
  nome_razao: string | null
  cnpj_cpf: string | null
  pessoa_juridica: boolean
  bloqueado: boolean
  inativa: boolean
}

/**
 * Entidades apoiadas do tenant. As inativas ficam de fora (somem das buscas da
 * ajuda), salvo com `incluirInativas` — a lista de Entidades apoiadas as mostra
 * para que se chegue ao botão Reativar.
 */
export async function listarEntidadesApoiadas(
  busca = "",
  opcoes: { incluirInativas?: boolean } = {}
): Promise<EntidadeApoiadaLinha[]> {
  const admin = await createAdminClient()
  const base = admin
    .from("empresa")
    .select(
      "id, nome_fantasia, nome_razao, cnpj_cpf, pessoa_juridica, fornecedor_bloqueado, bloqueado, inativa"
    )
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("entidade_apoiada", true)
  const q = opcoes.incluirInativas ? base : base.not("inativa", "is", true)
  // A busca é feita em memória, sem acento e por palavras (casaBusca): a
  // lista de entidades é pequena, e o ilike cru não achava nome com acento
  // diferente ou com espaço repetido.
  const termo = busca.trim()
  let data: Record<string, unknown>[]
  try {
    // Em lotes (U8): o PostgREST corta em 1.000 linhas.
    data = await lerEmLotes<Record<string, unknown>>((de, ate) =>
      q.order("nome_fantasia", { ascending: true, nullsFirst: false }).order("id").range(de, ate)
    )
  } catch (error) {
    if (esquemaAusente(error as { code?: string })) return [] // coluna entidade_apoiada ainda não existe
    throw new Error(`Falha ao listar entidades apoiadas: ${mensagemErro(error)}`)
  }
  if (termo) {
    const digitos = termo.replace(/\D/g, "")
    data = data.filter(
      (e) =>
        casaBusca(`${e.nome_fantasia ?? ""} ${e.nome_razao ?? ""}`, termo) ||
        (digitos.length >= 3 && String(e.cnpj_cpf ?? "").replace(/\D/g, "").includes(digitos))
    )
  }
  return data.map((e) => ({
    id: String(e.id),
    nome:
      [e.nome_fantasia, e.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
    nome_razao: (e.nome_razao as string | null) ?? null,
    cnpj_cpf: (e.cnpj_cpf as string | null) ?? null,
    pessoa_juridica: e.pessoa_juridica === true,
    bloqueado: e.fornecedor_bloqueado === true || e.bloqueado === true,
    inativa: e.inativa === true,
  }))
}

/**
 * Marca um cadastro existente como entidade apoiada — usado quando uma ajuda
 * institucional é salva com um fornecedor comum como favorecido, para que ele
 * passe a constar em Entidades apoiadas. Idempotente.
 */
export async function marcarEntidadeApoiada(
  id: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ entidade_apoiada: true })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("entidade_apoiada", "is", true)
  if (error && !esquemaAusente(error)) {
    return { erro: `Falha ao marcar a entidade apoiada: ${mensagemErro(error)}` }
  }
  return {}
}

export async function criarEntidadeApoiada(
  dados: DadosFornecedor
): Promise<{ id?: string; erro?: string; existente?: boolean }> {
  const invalido = validarDados(dados)
  if (invalido) return { erro: invalido }
  // O CPF/CNPJ já tem cadastro (de fornecedor ou de entidade): não cria outro
  // — passa a valer como entidade apoiada e é ele que se abre (25/11/2026: a
  // recusa "já existe" travava quem não achava a entidade na busca, e Mesclar
  // não aparece porque não há dois cadastros).
  const existente = dados.cnpj_cpf ? await outroComDocumento(dados.cnpj_cpf) : null
  if (existente) {
    const marcou = await marcarEntidadeApoiada(existente.id)
    if (marcou.erro) return { erro: marcou.erro }
    return { id: existente.id, existente: true }
  }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .insert({
      nome_fantasia: dados.nome_fantasia,
      nome_razao: dados.nome_razao,
      cnpj_cpf: dados.cnpj_cpf,
      pessoa_juridica: dados.pessoa_juridica,
      fornecedor_bloqueado: dados.fornecedor_bloqueado,
      entidade_apoiada: true,
      empresa: false,
      bloqueado: false,
      inativa: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) {
      return {
        // SQL: supabase/institucional-ajudas.sql.
        erro: "O cadastro de entidades apoiadas ainda não está ativado nesta instalação. Avise o suporte do Confluir.",
      }
    }
    return { erro: `Não foi possível cadastrar: ${mensagemErro(error)}` }
  }
  return { id: data.id }
}

export async function atualizarFornecedor(
  id: string,
  dados: DadosFornecedor
): Promise<{ erro?: string }> {
  const invalido = validarDados(dados)
  if (invalido) return { erro: invalido }
  const admin = await createAdminClient()
  // Cadastro que JÁ divide o CNPJ/CPF com outro (duplicidade antiga) segue
  // editável — nome, bloqueio, endereço… A recusa é só para quem TROCA o
  // documento por um que já é de outro cadastro. Duplicados se resolvem
  // mesclando (Fornecedores → Cadastros duplicados).
  const { data: atual } = await admin
    .from("empresa")
    .select("cnpj_cpf")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (!atual) return { erro: "Fornecedor não encontrado." }
  const documentoAntes = String(atual.cnpj_cpf ?? "").replace(/\D/g, "")
  if (dados.cnpj_cpf && dados.cnpj_cpf !== documentoAntes) {
    const outro = await outroComDocumento(dados.cnpj_cpf, id)
    if (outro) {
      return {
        erro: `Este CNPJ/CPF já é do cadastro "${outro.nome}". Para juntar os dois, use Mesclar em Fornecedores → Cadastros duplicados.`,
      }
    }
  }
  const { data, error } = await admin
    .from("empresa")
    .update({
      nome_fantasia: dados.nome_fantasia,
      nome_razao: dados.nome_razao,
      cnpj_cpf: dados.cnpj_cpf,
      pessoa_juridica: dados.pessoa_juridica,
      fornecedor_bloqueado: dados.fornecedor_bloqueado,
      ...(dados.marketplace === undefined ? {} : { marketplace: dados.marketplace }),
      ...camposNit(dados),
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Fornecedor não encontrado." }
  return {}
}

export async function definirInativa(
  id: string,
  inativa: boolean
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({
      inativa,
      inativa_data: inativa ? hojeSP() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  return {}
}

/**
 * Exclui o fornecedor APENAS sem vínculos (ordens, propostas, fornecimentos,
 * contratos, cupons…). Com histórico, o caminho é inativar.
 */
export async function excluirFornecedor(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const refs: [string, string][] = [
    ["ordens_pagamento", "fornecedor_id"],
    ["ordens_pagamento", "beneficiario_fornecedor_id"],
    ["compras_propostas", "fornecedor_id"],
    ["compras_fornecimentos", "fornecedor_id"],
    ["compras_fornecimentos", "vendedor_id"],
    ["contratos", "fornecedor_id"],
    ["compras_solicitacoes", "compra_fornecedor_id"],
  ]
  for (const [tabela, coluna] of refs) {
    const { count, error } = await admin
      .from(tabela)
      .select("id", { count: "exact", head: true })
      .eq(coluna, id)
    if (!error && (count ?? 0) > 0) {
      return {
        erro: `Este fornecedor tem registros vinculados (${tabela}) — inative o cadastro em vez de excluir.`,
      }
    }
  }
  // Cadastro auxiliar sai junto.
  await admin.from("dados_bancarios").delete().eq("fornecedor_id", id)
  const enderecosDel = await admin
    .from("enderecos")
    .delete()
    .eq("empresa_id", id)
  if (enderecosDel.error && !esquemaAusente(enderecosDel.error)) {
    return { erro: `Falha ao limpar endereços: ${mensagemErro(enderecosDel.error)}` }
  }
  const { error } = await admin
    .from("empresa")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return {}
}

/**
 * Exclui a entidade apoiada apenas se NÃO houver ajuda cadastrada para ela
 * (contrato com apoio_institucional=true). Com ajuda, o registro fica.
 * Demais vínculos (ordens, contratos comuns…) caem na guarda de excluirFornecedor.
 */
export async function excluirEntidadeApoiada(
  id: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { count } = await admin
    .from("contratos")
    .select("id", { count: "exact", head: true })
    .eq("fornecedor_id", id)
    .eq("apoio_institucional", true)
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("deletado", "is", true)
  if ((count ?? 0) > 0) {
    return {
      erro: `Esta entidade tem ${count} ajuda(s) cadastrada(s) — não pode ser excluída.`,
    }
  }
  return excluirFornecedor(id)
}

// ── Endereços ──────────────────────────────────────────────────────────────

export type DadosEndereco = {
  nome_endereco: string | null
  cep: string | null
  logradouro: string | null
  numero: string | null
  complemento: string | null
  bairro: string | null
  cidade: string | null
  estado: string | null
}

export async function salvarEndereco(
  fornecedorId: string,
  dados: DadosEndereco,
  enderecoId?: string
): Promise<{ erro?: string }> {
  if (!dados.logradouro?.trim() && !dados.cidade?.trim()) {
    return { erro: "Informe ao menos logradouro ou cidade." }
  }
  const admin = await createAdminClient()
  const { error } = enderecoId
    ? await admin
        .from("enderecos")
        .update({ ...dados })
        .eq("id", enderecoId)
        .eq("empresa_id", fornecedorId)
    : await admin.from("enderecos").insert({
        ...dados,
        empresa_id: fornecedorId,
        emp_proprietaria_id: await tenantAtual(),
      })
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível salvar o endereço: ${mensagemErro(error)}` }
  }
  return {}
}

// ── Contatos (supabase/fornecedores-contatos.sql) ──────────────────────────

export type ContatoFornecedor = {
  id: string
  nome: string
  cargo: string | null
  telefone: string | null
  email: string | null
  principal: boolean
  observacao: string | null
  /** Recebe a ordem de compra por e-mail (supabase/fornecedores-contatos-ordem-compra.sql). */
  recebeOrdemCompra: boolean
  /** Recebe os comprovantes de pagamento por e-mail (migração 20261031160553). */
  recebeComprovante: boolean
}

export type DadosContato = Omit<ContatoFornecedor, "id">

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Contatos do fornecedor, o principal primeiro. null = SQL ainda não rodado. */
export async function listarContatos(fornecedorId: string): Promise<ContatoFornecedor[] | null> {
  const admin = await createAdminClient()
  const consulta = (colunas: string) =>
    admin
      .from("empresa_contatos")
      .select(colunas)
      .eq("empresa_id", fornecedorId)
      .order("principal", { ascending: false })
      .order("nome", { ascending: true })
  let { data, error } = await consulta(
    "id, nome, cargo, telefone, email, principal, observacao, recebe_ordem_compra, recebe_comprovante"
  )
  // Sem as colunas novas: lista igual, ninguém marcado.
  if (error?.code === "42703") ({ data, error } = await consulta("id, nome, cargo, telefone, email, principal, observacao"))
  if (error) {
    if (esquemaAusente(error)) return null
    throw new Error(`Falha ao buscar contatos: ${mensagemErro(error)}`)
  }
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((c) => ({
    id: String(c.id),
    nome: String(c.nome ?? ""),
    cargo: (c.cargo as string | null) ?? null,
    telefone: (c.telefone as string | null) ?? null,
    email: (c.email as string | null) ?? null,
    principal: c.principal === true,
    observacao: (c.observacao as string | null) ?? null,
    recebeOrdemCompra: c.recebe_ordem_compra === true,
    recebeComprovante: c.recebe_comprovante === true,
  }))
}

export async function salvarContato(
  fornecedorId: string,
  dados: DadosContato,
  contatoId?: string
): Promise<{ erro?: string }> {
  if (!dados.nome.trim()) return { erro: "Informe o nome do contato." }
  if (!dados.telefone?.trim() && !dados.email?.trim()) {
    return { erro: "Informe ao menos o telefone ou o e-mail do contato." }
  }
  if (dados.email && !EMAIL_VALIDO.test(dados.email)) return { erro: "E-mail inválido." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: dono } = await admin
    .from("empresa")
    .select("id")
    .eq("id", fornecedorId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!dono) return { erro: "Fornecedor não encontrado." }
  // Um só principal por fornecedor.
  if (dados.principal) {
    let q = admin.from("empresa_contatos").update({ principal: false }).eq("empresa_id", fornecedorId)
    if (contatoId) q = q.neq("id", contatoId)
    await q
  }
  if (dados.recebeOrdemCompra && !dados.email?.trim()) {
    return { erro: "Para receber a ordem de compra, o contato precisa de e-mail." }
  }
  if (dados.recebeComprovante && !dados.email?.trim()) {
    return { erro: "Para receber os comprovantes de pagamento, o contato precisa de e-mail." }
  }
  const { recebeOrdemCompra, recebeComprovante, ...resto } = dados
  const linha = {
    ...resto,
    recebe_ordem_compra: recebeOrdemCompra,
    recebe_comprovante: recebeComprovante,
    updated_at: new Date().toISOString(),
  }
  const { error } = contatoId
    ? await admin.from("empresa_contatos").update(linha).eq("id", contatoId).eq("empresa_id", fornecedorId)
    : await admin.from("empresa_contatos").insert({ ...linha, empresa_id: fornecedorId, emp_proprietaria_id: emp })
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      // SQL: supabase/fornecedores-contatos-ordem-compra.sql.
      return { erro: "A marcação de quem recebe a ordem de compra ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    // SQL: supabase/fornecedores-contatos.sql.
    if (esquemaAusente(error)) return { erro: "Os contatos de fornecedores ainda não estão ativados nesta instalação. Avise o suporte do Confluir." }
    return { erro: `Não foi possível salvar o contato: ${mensagemErro(error)}` }
  }
  return {}
}

export async function excluirContato(fornecedorId: string, contatoId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.from("empresa_contatos").delete().eq("id", contatoId).eq("empresa_id", fornecedorId)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return {}
}

export async function excluirEndereco(
  fornecedorId: string,
  enderecoId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("enderecos")
    .delete()
    .eq("id", enderecoId)
    .eq("empresa_id", fornecedorId)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return {}
}

// ── Dados bancários ────────────────────────────────────────────────────────

export type DadosConta = {
  banco: string | null
  /** Código COMPE escolhido na lista (ou digitado); padroniza o nome do banco. */
  banco_codigo?: string | null
  agencia: string | null
  conta: string | null
  tipo_conta: string | null
  pix: string | null
  /** Tipo da chave Pix (TIPOS_CHAVE_PIX); obrigatório quando há chave. */
  pix_tipo?: string | null
  favorecido: string | null
  /** CPF/CNPJ do titular como digitado; vazio = não informado. */
  titular_documento?: string | null
}

/**
 * Confere a chave Pix com o documento do fornecedor. Chave CPF/CNPJ de outra
 * pessoa exige o nome do titular (Favorecido) e grava o documento da chave
 * como titular; a do próprio fornecedor preenche o titular se vazio.
 */
export async function conferirChaveDoFornecedor(
  fornecedorId: string,
  tipo: string | null,
  chave: string | null,
  favorecido: string | null | undefined,
  titularDocumento: string | null
): Promise<{ erro?: string; documento?: string }> {
  const admin = await createAdminClient()
  const { data: e } = await admin.from("empresa").select("cnpj_cpf").eq("id", fornecedorId).maybeSingle()
  const conf = conferirTitularPix(tipo, chave, (e?.cnpj_cpf as string | null) ?? null)
  if (conf.situacao === "nao_comparavel") return {}
  if (conf.situacao === "mesmo") return titularDocumento ? {} : { documento: conf.documento }
  if (!favorecido?.trim()) {
    return {
      erro: `${conf.mensagem} Se a chave é mesmo de outra pessoa (por exemplo, o CPF do dono de um MEI), informe o nome dela em Favorecido — ele aparece na ordem para quem paga conferir no banco.`,
    }
  }
  if (titularDocumento && !mesmoTitular(titularDocumento, conf.documento)) {
    return { erro: "O CPF/CNPJ do titular informado não é o da chave Pix. Corrija um dos dois." }
  }
  return { documento: conf.documento }
}

export async function salvarConta(
  fornecedorId: string,
  dados: DadosConta,
  contaId?: string
): Promise<{ erro?: string }> {
  if (!dados.pix?.trim() && !(dados.banco?.trim() && dados.conta?.trim())) {
    return { erro: "Informe uma chave Pix ou banco + conta." }
  }
  const titular = lerDocumentoTitular(dados.titular_documento)
  if (titular.erro) return { erro: titular.erro }
  dados = { ...dados, titular_documento: titular.documento }
  // Banco padronizado (com o código), agência/conta só com números e dígito.
  const agencia = validarAgencia(dados.agencia)
  if (agencia.erro) return { erro: agencia.erro }
  const numero = validarConta(dados.conta)
  if (numero.erro) return { erro: numero.erro }
  // Chave Pix com o tipo, conferida e padronizada como no Pix da compra.
  let pix: string | null = null
  let pixTipo: string | null = null
  if (dados.pix?.trim()) {
    pixTipo = (TIPOS_CHAVE_PIX as readonly string[]).includes(dados.pix_tipo ?? "") ? dados.pix_tipo! : null
    if (!pixTipo) return { erro: "Escolha o tipo da chave Pix." }
    const conferida = validarChavePix(pixTipo, dados.pix)
    if (conferida.erro) return { erro: conferida.erro }
    pix = conferida.valor
    // Chave CPF/CNPJ de outra pessoa (17/11/2026): só com o nome do titular,
    // que a ordem mostra para quem paga conferir no app do banco.
    const titularChave = await conferirChaveDoFornecedor(fornecedorId, pixTipo, pix, dados.favorecido, dados.titular_documento ?? null)
    if (titularChave.erro) return { erro: titularChave.erro }
    if (titularChave.documento) dados = { ...dados, titular_documento: titularChave.documento }
  }
  const banco = normalizarBanco(dados.banco, dados.banco_codigo)
  const linha = {
    ...dados,
    pix,
    pix_tipo: pixTipo,
    banco: banco.banco,
    banco_codigo: banco.codigo,
    agencia: agencia.valor,
    conta: numero.valor,
  }
  const repetida = await dadoRepetido(await donosDaPessoa("fornecedor", fornecedorId), linha, contaId ?? null)
  if (repetida) return { erro: avisoRepetida(repetida, "fornecedor") }
  const admin = await createAdminClient()
  const { data, error } = contaId
    ? await admin
        .from("dados_bancarios")
        .update(linha)
        .eq("id", contaId)
        .eq("fornecedor_id", fornecedorId)
        .select("id")
        .maybeSingle()
    : await admin
        .from("dados_bancarios")
        .insert({ ...linha, fornecedor_id: fornecedorId })
        .select("id")
        .single()
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível salvar a conta: ${mensagemErro(error)}` }
  }
  // Ordens antigas do fornecedor que esperavam a conta (sem forma) recebem esta.
  if (data?.id) await ligarOrdensSemForma(String(data.id)).catch((e) => console.error("ligarOrdensSemForma:", e))
  return {}
}

/**
 * Exclui a conta do fornecedor. Conta usada em ordens de pagamento fica no
 * histórico delas (a chave estrangeira não deixa apagar):
 * - se for duplicada de outra conta do MESMO fornecedor (mesma chave Pix ou
 *   mesma agência e conta), as ordens passam para a outra e esta é apagada —
 *   o destino do pagamento continua o mesmo;
 * - senão, a exclusão é recusada com os códigos das ordens.
 */
export async function excluirConta(
  fornecedorId: string,
  contaId: string
): Promise<{ erro?: string; ordensMovidas?: number }> {
  const admin = await createAdminClient()
  const { data: conta } = await admin
    .from("dados_bancarios")
    .select("id, banco, agencia, conta, pix")
    .eq("id", contaId)
    .eq("fornecedor_id", fornecedorId)
    .maybeSingle()
  if (!conta) return { erro: "Conta não encontrada neste fornecedor." }

  const { data: ordens, error: erroOrdens } = await admin
    .from("ordens_pagamento")
    .select("id, codigo")
    .eq("dados_bancarios_id", contaId)
  if (erroOrdens) return { erro: `Não foi possível conferir as ordens da conta: ${mensagemErro(erroOrdens)}` }

  if (ordens?.length) {
    const minhaConta = chaveDaConta(conta.agencia, conta.conta)
    const meuPix = chaveDoPix(conta.pix)
    const { data: outras } = await admin
      .from("dados_bancarios")
      .select("id, banco, agencia, conta, pix")
      .eq("fornecedor_id", fornecedorId)
      .neq("id", contaId)
    const gemea = ((outras ?? []) as Record<string, string | null>[]).find(
      (o) =>
        (minhaConta && chaveDaConta(o.agencia, o.conta) === minhaConta) ||
        (!minhaConta && meuPix && chaveDoPix(o.pix) === meuPix)
    )
    const codigos = ordens.map((o) => o.codigo ?? "(sem código)").join(", ")
    if (!gemea) {
      return {
        erro:
          `Esta conta foi usada em ${ordens.length} ordem(ns) de pagamento (${codigos}) e fica no histórico delas, ` +
          "por isso não pode ser excluída. Para não usá-la mais, clique em Arquivar: ela sai das escolhas de pagamento e as ordens continuam com ela.",
      }
    }
    const { error: erroTroca } = await admin
      .from("ordens_pagamento")
      .update({ dados_bancarios_id: gemea.id })
      .eq("dados_bancarios_id", contaId)
    if (erroTroca) return { erro: `Não foi possível passar as ordens para a outra conta: ${mensagemErro(erroTroca)}` }
  }

  const { error } = await admin
    .from("dados_bancarios")
    .delete()
    .eq("id", contaId)
    .eq("fornecedor_id", fornecedorId)
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return { ordensMovidas: ordens?.length ?? 0 }
}

/**
 * Arquiva (ou desarquiva) a conta: arquivada, sai das escolhas de pagamento e
 * dos indicadores; as ordens que já a usam continuam apontando para ela.
 */
export async function arquivarConta(
  fornecedorId: string,
  contaId: string,
  arquivar: boolean,
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("dados_bancarios")
    .update(
      arquivar
        ? { arquivada_em: new Date().toISOString(), arquivada_por_usuario_id: usuarioId }
        : { arquivada_em: null, arquivada_por_usuario_id: null }
    )
    .eq("id", contaId)
    .eq("fornecedor_id", fornecedorId)
    .select("id")
  if (error) {
    if (esquemaAusente(error)) return { erro: AVISO_SQL }
    return { erro: `Não foi possível ${arquivar ? "arquivar" : "desarquivar"} a conta: ${mensagemErro(error)}` }
  }
  if (!data?.length) return { erro: "Conta não encontrada neste fornecedor." }
  return {}
}

// ── Mescla de cadastros duplicados ─────────────────────────────────────────

const ROTULO_TABELA: Record<string, string> = {
  ordens_pagamento: "ordens de pagamento",
  contratos: "contratos",
  compras_propostas: "propostas",
  compras_fornecimentos: "fornecimentos",
  compras_solicitacoes: "processos de compra",
  compras_ordem_compra: "ordens de compra",
  compras_rpa: "RPAs",
  dados_bancarios: "contas bancárias",
  enderecos: "endereços",
  patrimonio_nota_fiscal: "notas do patrimônio",
  viagens_itens: "itens de viagem",
  viagens_faturas: "faturas de viagem",
  veiculo_contratos_aluguel: "contratos de locação",
  danfes_recibos: "notas e recibos",
  prestadores_servico: "prestadores",
  pessoal_atividades_executores: "executores de atividades",
}

/**
 * Junta cadastros da MESMA empresa (mesmo CPF/CNPJ) no principal: tudo que
 * aponta para os incorporados passa a apontar para ele, e eles ficam
 * inativos com `mesclado_em_id` (supabase/fornecedores-edicao-mescla.sql).
 * Aqui só se confere que todos têm o MESMO documento — a função no banco
 * confere o tenant e faz a transação.
 */
export async function mesclarFornecedores(dados: {
  principal: string
  secundarios: string[]
  usuarioId: string
}): Promise<{ erro?: string; resumo?: string; pendentes?: string[] }> {
  const secundarios = [...new Set(dados.secundarios.filter((s) => s && s !== dados.principal))]
  if (secundarios.length === 0) return { erro: "Escolha ao menos um cadastro para incorporar." }
  const admin = await createAdminClient()
  const tenant = await tenantAtual()
  const { data: linhas, error } = await admin
    .from("empresa")
    .select("id, cnpj_cpf, nome_fantasia, nome_razao")
    .eq("emp_proprietaria_id", tenant)
    .in("id", [dados.principal, ...secundarios])
  if (error) return { erro: `Falha ao carregar os cadastros: ${mensagemErro(error)}` }
  if ((linhas ?? []).length !== secundarios.length + 1) {
    return { erro: "Algum dos cadastros não foi encontrado nesta entidade." }
  }
  // Mesma empresa = no máximo UM CPF/CNPJ válido no grupo. Os demais podem
  // estar vazios ou inválidos (o legado do Bubble tem os dois casos); dois
  // documentos válidos diferentes são empresas diferentes.
  const validos = new Map<string, string>()
  for (const l of linhas ?? []) {
    const d = String(l.cnpj_cpf ?? "").replace(/\D/g, "")
    if (documentoValido(d)) validos.set(d, String(l.nome_fantasia || l.nome_razao || "(sem nome)"))
  }
  if (validos.size > 1) {
    return {
      erro: `Os cadastros têm CPF/CNPJ válidos e diferentes (${[...validos.entries()].map(([d, n]) => `${n}: ${formatarCnpjCpf(d)}`).join("; ")}) — são empresas diferentes e não se mesclam.`,
    }
  }
  // O que fica sem documento válido herda o válido do grupo (a mescla no
  // banco só completa campos VAZIOS — o inválido ficaria).
  const docValido = [...validos.keys()][0] ?? null
  const principal = (linhas ?? []).find((l) => l.id === dados.principal)
  const docPrincipal = String(principal?.cnpj_cpf ?? "").replace(/\D/g, "")
  if (docValido && docPrincipal !== docValido) {
    const { error: erroDoc } = await admin
      .from("empresa")
      .update({ cnpj_cpf: docValido, pessoa_juridica: docValido.length === 14, updated_at: new Date().toISOString() })
      .eq("id", dados.principal)
      .eq("emp_proprietaria_id", tenant)
    if (erroDoc) return { erro: `Não foi possível corrigir o CPF/CNPJ do cadastro que fica: ${mensagemErro(erroDoc)}` }
  }

  const { data, error: erroRpc } = await admin.rpc("mesclar_fornecedores", {
    p_emp: tenant,
    p_principal: dados.principal,
    p_secundarios: secundarios,
    p_usuario: dados.usuarioId,
  })
  if (erroRpc) {
    if (/could not find the function/i.test(erroRpc.message)) {
      // SQL: supabase/fornecedores-edicao-mescla.sql.
      return { erro: "A mescla de fornecedores ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: mensagemErro(erroRpc) }
  }
  const r = (data ?? {}) as { movidos?: Record<string, number>; pendentes?: string[] }
  const porTabela = new Map<string, number>()
  for (const [chave, n] of Object.entries(r.movidos ?? {})) {
    const tabela = chave.split(".")[0]
    porTabela.set(tabela, (porTabela.get(tabela) ?? 0) + Number(n))
  }
  const partes = [...porTabela.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${n} ${ROTULO_TABELA[t] ?? t.replace(/_/g, " ")}`)
  return {
    resumo: partes.length ? partes.join(", ") : "nenhum registro vinculado",
    pendentes: r.pendentes ?? [],
  }
}

export type CadastroIncorporado = {
  id: string
  nome: string
  cnpj_cpf: string | null
  mesclado_em: string | null
}

/** Cadastros que este incorporou (mesclas anteriores). Vazio sem o SQL. */
export async function incorporadosPor(id: string): Promise<CadastroIncorporado[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .select("id, nome_fantasia, nome_razao, cnpj_cpf, mesclado_em")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("mesclado_em_id", id)
    .order("mesclado_em", { ascending: false })
  if (error) return []
  return ((data ?? []) as Record<string, unknown>[]).map((e) => ({
    id: String(e.id),
    nome:
      [e.nome_fantasia, e.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
    cnpj_cpf: (e.cnpj_cpf as string | null) ?? null,
    mesclado_em: (e.mesclado_em as string | null) ?? null,
  }))
}

/** Para onde este cadastro foi mesclado (null = não foi, ou sem o SQL). */
export async function mescladoEm(id: string): Promise<{ id: string; nome: string } | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .select("mesclado_em_id")
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  if (error || !data?.mesclado_em_id) return null
  const { data: p } = await admin
    .from("empresa")
    .select("id, nome_fantasia, nome_razao")
    .eq("id", String(data.mesclado_em_id))
    .maybeSingle()
  if (!p) return null
  return {
    id: String(p.id),
    nome:
      [p.nome_fantasia, p.nome_razao].find(
        (v): v is string => typeof v === "string" && v.trim() !== ""
      ) ?? "(sem nome)",
  }
}

/** Fornecedor com o comprovante de pagamento enviado automaticamente (migração 20261031160553). */
export async function comprovanteAutomatico(fornecedorId: string): Promise<boolean> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa")
    .select("comprovante_automatico")
    .eq("id", fornecedorId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return !error && data?.comprovante_automatico === true
}

export async function definirComprovanteAutomatico(fornecedorId: string, ligado: boolean): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("empresa")
    .update({ comprovante_automatico: ligado })
    .eq("id", fornecedorId)
    .eq("emp_proprietaria_id", await tenantAtual())
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

export type SugestaoFornecedor = {
  id: string
  nome: string
  razao: string | null
  documento: string | null
  inativa: boolean
  bloqueado: boolean
  apoiada: boolean
}

/**
 * Busca rápida de fornecedores (11/12/2026), como a de filiados: com 3+
 * caracteres, casa nome fantasia e razão social (sem acento, por palavras) ou
 * parte do CPF/CNPJ (com ou sem máscara). Vem primeiro o documento exato,
 * depois o nome que começa pelo termo; ativos antes de inativos.
 */
export async function sugerirFornecedores(busca: string, limite = 8): Promise<SugestaoFornecedor[]> {
  const termo = busca.replace(/\s+/g, " ").trim()
  if (termo.length < 3) return []
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin
      .from("empresa")
      .select("id, nome_fantasia, nome_razao, cnpj_cpf, inativa, bloqueado, fornecedor_bloqueado, entidade_apoiada")
      .eq("emp_proprietaria_id", emp)
      .order("id")
      .range(de, ate)
  )
  const digitos = termo.replace(/\D/g, "")
  const soDocumento = /^[\d.\-/\s]+$/.test(termo)
  const inicio = termo.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  const achados: (SugestaoFornecedor & { peso: number })[] = []
  for (const e of linhas) {
    const nome = String(e.nome_fantasia ?? e.nome_razao ?? "").trim()
    const razao = (e.nome_razao as string | null) ?? null
    const doc = String(e.cnpj_cpf ?? "").replace(/\D/g, "")
    let peso = -1
    if (digitos.length >= 3 && doc && doc.includes(digitos)) peso = doc === digitos ? 0 : 2
    if (peso < 0 && !soDocumento && casaBusca(`${nome} ${razao ?? ""}`, termo)) {
      const n = nome.toLocaleLowerCase("pt-BR").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      peso = n.startsWith(inicio) ? 1 : 3
    }
    if (peso < 0) continue
    const inativa = e.inativa === true
    achados.push({
      id: String(e.id),
      nome: nome || "(sem nome)",
      razao: razao && razao.trim() !== nome ? razao.trim() : null,
      documento: e.cnpj_cpf ? formatarCnpjCpf(String(e.cnpj_cpf)) : null,
      inativa,
      bloqueado: e.bloqueado === true || e.fornecedor_bloqueado === true,
      apoiada: e.entidade_apoiada === true,
      peso: peso + (inativa ? 10 : 0),
    })
  }
  return achados
    .sort((a, b) => a.peso - b.peso || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, limite)
    .map((s) => ({ id: s.id, nome: s.nome, razao: s.razao, documento: s.documento, inativa: s.inativa, bloqueado: s.bloqueado, apoiada: s.apoiada }))
}
