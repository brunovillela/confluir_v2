import "server-only"
import type { Apontamento } from "@/lib/auditoria-confirmacao"
import {
  inserirOrdensVerificadasCompat,
  type Confirmacao,
} from "@/lib/db/ordens-verificacao"
import { conferirNotaDaOrdem, lerNotaParaConferencia } from "@/lib/db/nota-leitura"
import { receberDocumentoFiscal } from "@/lib/db/ordens-documento"
import {
  camposAutorizacaoInicial,
  camposRecorrenteAutorizada,
  corrigirOrdem,
  motivoDispensaContrato,
  registrarEvento,
  SITUACAO_A_PAGAR,
  SITUACAO_AGUARDANDO_DOCUMENTO,
  SITUACOES_ENCERRADAS,
  SITUACOES_NAO_AUTORIZADAS,
  usuarioDaTrilha,
} from "@/lib/db/ordens-ciclo"
import { esquemaAusente, lerEmLotes, texto } from "@/lib/db/comum"
import { casaBusca } from "@/lib/texto"
import { getSessaoPainel } from "@/lib/auth"
import { tenantAtual } from "@/lib/tenant"

import {
  gerarCodigoProcesso,
  hojeSP,
  listarDepartamentos,
  listarCentrosCustoParaCompra,
  listarFornecedores,
  subirComprovanteCompras,
  urlArquivoCompras,
} from "@/lib/db/compras"
import type { DetalhePagamento } from "@/lib/db/compras-pagamento"
import { listarEntidadesApoiadas } from "@/lib/db/fornecedores"
import { listarUsuariosAtivos } from "@/lib/db/veiculos"
import {
  vigenciaDe,
  vencimentoParcela,
  MAX_PARCELAS,
  naturezaDaOrdem,
  valorSugeridoDasParcelas,
  DIAS_FINALIZACAO_LOTE,
  podeAnexarNotaPeloContrato,
  SITUACOES_QUE_LIBERAM_VENCIMENTO,
  type NaturezaPagamentoContrato,
  type Periodicidade,
  type SituacaoContrato,
  type Vigencia,
} from "@/lib/contratos-constantes"
import { TIPO_ORDEM_RPA } from "@/lib/rpa-calculo"
import { createAdminClient } from "@/lib/supabase/admin"
import { mensagemErro } from "@/lib/erro-amigavel"

/**
 * Contratos — módulo de Aquisição sobre a tabela migrada `contratos` (480
 * linhas do Bubble). Decisões em supabase/contratos.sql.
 *
 * Regras de negócio que fogem do óbvio:
 * - Vigência é SEMPRE derivada das datas (vigenciaDe), nunca do campo `ativo`
 *   legado — 319 linhas têm ativo=true, mas 239 já venceram.
 * - `valor` é coluna nova; leituras usam `select *` para degradar sem erro
 *   caso contratos.sql ainda não tenha rodado.
 * - Ordens de pagamento: o contrato GERA as suas (gerarOrdensContrato) e o
 *   detalhe as lista pelo vínculo direto ordens_pagamento.contrato_id
 *   (contratos-ordens.sql). Antes dessa coluna existir, cai na via indireta do
 *   fornecedor (legado) — ver ordensDoContrato.
 */

function nomeEmpresa(e: Record<string, unknown> | undefined): string | null {
  if (!e) return null
  return (
    [e.nome_fantasia, e.nome_razao].find(
      (v): v is string => typeof v === "string" && v.trim() !== ""
    ) ?? null
  )
}

export type ContratoLista = {
  id: string
  codigo: string | null
  objeto: string | null
  valor: number | null
  vigencia_inicio: string | null
  vigencia_termino: string | null
  fornecedorNome: string | null
  departamentoNome: string | null
  categoriaNome: string | null
  categoriaSigiloso: boolean
  aditivo: boolean
  sob_demanda: boolean
  apoio_institucional: boolean
  vigencia: Vigencia
  arquivo_contrato: string | null
}

export type Contrato = {
  id: string
  codigo: string | null
  objeto: string | null
  valor: number | null
  vigencia_inicio: string | null
  vigencia_termino: string | null
  aditivo: boolean
  sob_demanda: boolean
  apoio_institucional: boolean
  contrato_principal_id: string | null
  fornecedor_id: string | null
  departamento_id: string | null
  centro_custo_id: string | null
  responsavel_id: string | null
  categoria_id: string | null
  arquivo_contrato: string | null
  created_at: string | null
  updated_at: string | null
  vigencia: Vigencia
  /** Autorização do contrato: dá às parcelas recorrentes a autorização (05/10). */
  autorizado: boolean
  autorizadoEm: string | null
  autorizadorId: string | null
  /** Migrado do Bubble (tem bubble_id): sem o alerta de autorização. */
  legado: boolean
  /** Finalizado (26/11/2026): data, quem e o motivo. */
  finalizadoEm: string | null
  finalizadoPor: string | null
  finalizacaoMotivo: string | null
}

/** Categoria de contrato (`contratos_categorias`). `sigiloso` restringe a leitura. */
export type CategoriaContrato = {
  id: string
  nome: string | null
  sigiloso: boolean
  usos: number
}

type DadosCategoriaMapa = { nome: string | null; sigiloso: boolean }

export type OrdemContrato = {
  id: string
  codigo: string | null
  descricao: string | null
  tipo: string | null
  situacao: string | null
  valor: number | null
  vencimento: string | null
  data_pagamento: string | null
  processo_compra_id: string | null
  processoCodigo: string | null
  /** A ordem já tem a nota fiscal anexada. */
  temNota: boolean
  /** Parcela prevista, pagamento avulso ou do sistema anterior (26/11/2026). */
  natureza: NaturezaPagamentoContrato
}

export type ContratoDetalhe = {
  contrato: Contrato
  fornecedorNome: string | null
  departamentoNome: string | null
  categoriaNome: string | null
  categoriaSigiloso: boolean
  centroCustoNome: string | null
  responsavelNome: string | null
  arquivoUrl: string | null
  /** Resumo financeiro das ordens: previsto, pago e em aberto. */
  ordensResumo: { previsto: number; pago: number; aberto: number }
  /** Aditivos que apontam este contrato como principal. */
  aditivos: ContratoLista[]
  /** Contrato-principal, quando esta linha é um aditivo vinculado. */
  principal: { id: string; codigo: string | null; objeto: string | null } | null
  /** Marcado como aditivo mas sem principal vinculado (migração incompleta). */
  aditivoOrfao: boolean
  ordens: OrdemContrato[]
}

const SELECT_CONTRATO = "*"

function linhaContrato(
  c: Record<string, unknown>,
  hoje: string,
  fornecedores: Map<string, Record<string, unknown>>,
  departamentos: Map<string, string>,
  categorias: Map<string, DadosCategoriaMapa>
): ContratoLista {
  const fornecedorId = texto(c.fornecedor_id)
  const departamentoId = texto(c.departamento_id)
  const categoriaId = texto(c.categoria_id)
  const categoria = categoriaId ? categorias.get(categoriaId) : undefined
  return {
    id: String(c.id),
    codigo: texto(c.codigo),
    objeto: texto(c.objeto),
    valor: c.valor == null ? null : Number(c.valor),
    vigencia_inicio: texto(c.vigencia_inicio),
    vigencia_termino: texto(c.vigencia_termino),
    fornecedorNome: fornecedorId
      ? nomeEmpresa(fornecedores.get(fornecedorId))
      : null,
    departamentoNome: departamentoId
      ? (departamentos.get(departamentoId) ?? null)
      : null,
    categoriaNome: categoria?.nome ?? null,
    categoriaSigiloso: categoria?.sigiloso ?? false,
    aditivo: c.aditivo === true,
    sob_demanda: c.sob_demanda === true,
    apoio_institucional: c.apoio_institucional === true,
    vigencia: vigenciaDe(texto(c.vigencia_termino), hoje, texto(c.finalizado_em)),
    arquivo_contrato: texto(c.arquivo_contrato),
  }
}

/** Mapa id→{nome, sigiloso} de todas as categorias do tenant (poucas linhas). */
async function mapaCategorias(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  empId: string
): Promise<Map<string, DadosCategoriaMapa>> {
  const { data, error } = await admin
    .from("contratos_categorias")
    .select("id, nome, sigiloso")
    .eq("emp_proprietaria_id", empId)
  if (error) return new Map() // tabela/uso ausente → sem categorias
  return new Map(
    ((data ?? []) as Record<string, unknown>[]).map((c) => [
      String(c.id),
      { nome: texto(c.nome), sigiloso: c.sigiloso === true },
    ])
  )
}

/** Resolve nomes de fornecedores e departamentos de um conjunto de linhas. */
async function resolverNomes(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  linhas: Record<string, unknown>[]
) {
  const fornecedorIds = [
    ...new Set(linhas.map((c) => texto(c.fornecedor_id)).filter(Boolean)),
  ] as string[]
  const departamentoIds = [
    ...new Set(linhas.map((c) => texto(c.departamento_id)).filter(Boolean)),
  ] as string[]

  const [fornRes, deptRes] = await Promise.all([
    fornecedorIds.length
      ? admin
          .from("empresa")
          .select("id, nome_fantasia, nome_razao")
          .in("id", fornecedorIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
    departamentoIds.length
      ? admin
          .from("empresa_departamentos")
          .select("id, departamento")
          .in("id", departamentoIds)
      : Promise.resolve({ data: [] as Record<string, unknown>[] }),
  ])

  const fornecedores = new Map(
    ((fornRes.data ?? []) as Record<string, unknown>[]).map((e) => [
      String(e.id),
      e,
    ])
  )
  const departamentos = new Map(
    ((deptRes.data ?? []) as Record<string, unknown>[]).map((d) => [
      String(d.id),
      String(d.departamento ?? ""),
    ])
  )
  return { fornecedores, departamentos }
}

/** Opções de contrato para vincular a um hotel conveniado (select simples). */
export type OpcaoContrato = {
  id: string
  codigo: string | null
  objeto: string | null
  vigenciaTermino: string | null
  vigente: boolean
}

export async function opcoesContratos(): Promise<OpcaoContrato[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("contratos")
    .select("id, codigo, objeto, vigencia_termino, finalizado_em")
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("vigencia_termino", { ascending: false, nullsFirst: false })
  if (error) return []
  const hoje = hojeSP()
  return (data ?? [])
    .map((c) => {
      const termino = texto(c.vigencia_termino)
      return {
        id: String(c.id),
        codigo: texto(c.codigo),
        objeto: texto(c.objeto),
        vigenciaTermino: termino,
        vigente: !["vencido", "finalizado"].includes(vigenciaDe(termino, hoje, texto(c.finalizado_em))),
      }
    })
    .sort((a, b) =>
      `${a.codigo ?? ""} ${a.objeto ?? ""}`.localeCompare(
        `${b.codigo ?? ""} ${b.objeto ?? ""}`,
        "pt-BR"
      )
    )
}

export async function listarContratos(opcoes: {
  busca?: string
  situacao?: SituacaoContrato
  tipo?: string
  categoriaId?: string
  /** Falso = esconde contratos de categoria sigilosa (leitor sem edição). */
  verSigilosos?: boolean
  /**
   * Recorta pela origem: `false` = só contratos (Compras); `true` = só ajudas
   * institucionais; `undefined` = ambos. Ajudas e contratos compartilham a
   * tabela; a flag apoio_institucional os separa.
   */
  apoioInstitucional?: boolean
  /** Só os contratos do departamento (área do coordenador). */
  departamentoId?: string
}): Promise<ContratoLista[]> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  let data: Record<string, unknown>[]
  let categorias: Awaited<ReturnType<typeof mapaCategorias>>
  try {
    // Em lotes (U8): o PostgREST corta em 1.000 linhas.
    ;[data, categorias] = await Promise.all([
      lerEmLotes<Record<string, unknown>>((de, ate) =>
        admin
          .from("contratos")
          .select(SELECT_CONTRATO)
          .eq("emp_proprietaria_id", empId)
          .not("deletado", "is", true)
          .order("vigencia_termino", { ascending: false, nullsFirst: false })
          .order("id")
          .range(de, ate)
      ),
      mapaCategorias(admin, empId),
    ])
  } catch (error) {
    if (esquemaAusente(error as { code?: string })) return []
    throw new Error(`Falha ao listar contratos: ${mensagemErro(error)}`)
  }

  let brutos = data
  if (opcoes.apoioInstitucional !== undefined) {
    brutos = brutos.filter(
      (c) => (c.apoio_institucional === true) === opcoes.apoioInstitucional
    )
  }
  if (opcoes.verSigilosos === false) {
    brutos = brutos.filter((c) => {
      const cid = texto(c.categoria_id)
      return !(cid && categorias.get(cid)?.sigiloso)
    })
  }
  if (opcoes.categoriaId) {
    brutos = brutos.filter(
      (c) => texto(c.categoria_id) === opcoes.categoriaId
    )
  }
  if (opcoes.departamentoId) {
    brutos = brutos.filter((c) => texto(c.departamento_id) === opcoes.departamentoId)
  }

  const { fornecedores, departamentos } = await resolverNomes(admin, brutos)
  const hoje = hojeSP()
  let linhas = brutos.map((c) =>
    linhaContrato(c, hoje, fornecedores, departamentos, categorias)
  )

  const busca = (opcoes.busca ?? "").trim()
  if (busca) {
    // Sem acento e por palavras (casaBusca): o nome do fornecedor pode ter
    // acento ou espaço diferente do digitado.
    linhas = linhas.filter((c) => casaBusca([c.codigo, c.objeto, c.fornecedorNome].filter(Boolean).join(" "), busca))
  }

  const s = opcoes.situacao ?? "todos"
  if (s !== "todos") {
    linhas = linhas.filter((c) =>
      s === "vigentes"
        ? c.vigencia === "vigente" || c.vigencia === "vencendo"
        : s === "vencendo"
          ? c.vigencia === "vencendo"
          : s === "vencidos"
            ? c.vigencia === "vencido"
            : s === "finalizados"
              ? c.vigencia === "finalizado"
              : c.vigencia === "sem_termo"
    )
  }

  const tipo = opcoes.tipo
  if (tipo === "aditivo") linhas = linhas.filter((c) => c.aditivo)
  else if (tipo === "sob_demanda") linhas = linhas.filter((c) => c.sob_demanda)
  else if (tipo === "apoio_institucional")
    linhas = linhas.filter((c) => c.apoio_institucional)

  return linhas
}

export type ResumoContratos = {
  total: number
  vigentes: number
  vencendo: number
  vencidos: number
  semTermo: number
  /** Finalizados de propósito (cumpridos, rescindidos, substituídos). */
  finalizados: number
  /** false enquanto contratos.sql (coluna `valor`) não rodou. */
  esquemaCompleto: boolean
}

export async function resumoContratos(
  verSigilosos = true,
  apoioInstitucional?: boolean
): Promise<ResumoContratos> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const [linhasRes, valorRes, categorias] = await Promise.all([
    admin
      .from("contratos")
      .select("vigencia_termino, deletado, categoria_id, apoio_institucional, finalizado_em")
      .eq("emp_proprietaria_id", empId)
      .not("deletado", "is", true)
      .limit(5000),
    admin.from("contratos").select("valor").limit(1),
    mapaCategorias(admin, empId),
  ])

  const esquemaCompleto = !esquemaAusente(valorRes.error)
  if (linhasRes.error) {
    return {
      total: 0,
      vigentes: 0,
      vencendo: 0,
      vencidos: 0,
      semTermo: 0,
      finalizados: 0,
      esquemaCompleto,
    }
  }

  const hoje = hojeSP()
  let linhas = (linhasRes.data ?? []) as Record<string, unknown>[]
  if (apoioInstitucional !== undefined) {
    linhas = linhas.filter(
      (c) => (c.apoio_institucional === true) === apoioInstitucional
    )
  }
  if (!verSigilosos) {
    linhas = linhas.filter((c) => {
      const cid = texto(c.categoria_id)
      return !(cid && categorias.get(cid)?.sigiloso)
    })
  }
  const resumo = {
    total: linhas.length,
    vigentes: 0,
    vencendo: 0,
    vencidos: 0,
    semTermo: 0,
    finalizados: 0,
    esquemaCompleto,
  }
  for (const c of linhas) {
    const v = vigenciaDe(texto(c.vigencia_termino), hoje, texto(c.finalizado_em))
    if (v === "finalizado") resumo.finalizados++
    else if (v === "vigente") resumo.vigentes++
    else if (v === "vencendo") {
      resumo.vencendo++
      resumo.vigentes++
    } else if (v === "vencido") resumo.vencidos++
    else resumo.semTermo++
  }
  return resumo
}

/**
 * Ordens ligadas DIRETAMENTE ao contrato (contrato_id). Fallback para a via
 * indireta do fornecedor enquanto a coluna contrato_id não existe (legado,
 * antes de contratos-ordens.sql).
 */
async function ordensDoContrato(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  contratoId: string,
  fornecedorId: string | null,
  empId: string
): Promise<Record<string, unknown>[]> {
  const SEL =
    "id, codigo, descricao, tipo, situacao, valor_inicial_cobranca, valor_pago, vencimento, data_pagamento, processo_compra_id, excluido, fornecedor_id, beneficiario_fornecedor_id, arquivo_nota_fiscal, contrato_pagamento, bubble_id"
  const direto = await admin
    .from("ordens_pagamento")
    .select(SEL)
    .eq("contrato_id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .order("vencimento", { ascending: true, nullsFirst: false })
    .limit(500)
  if (!direto.error) return (direto.data ?? []) as Record<string, unknown>[]
  if (!esquemaAusente(direto.error)) {
    throw new Error(`Falha ao listar ordens: ${mensagemErro(direto.error)}`)
  }
  // coluna contrato_id ainda não existe → via indireta do fornecedor (legado)
  if (!fornecedorId) return []
  const indireto = await admin
    .from("ordens_pagamento")
    .select(SEL)
    .or(
      `fornecedor_id.eq.${fornecedorId},beneficiario_fornecedor_id.eq.${fornecedorId}`
    )
    .eq("emp_proprietaria_id", empId)
    .eq("excluido", false)
    .order("created_at", { ascending: false })
    .limit(200)
  return (indireto.data ?? []) as Record<string, unknown>[]
}

export async function buscarContrato(
  id: string,
  verSigilosos = true
): Promise<ContratoDetalhe | null> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const { data: c, error } = await admin
    .from("contratos")
    .select(SELECT_CONTRATO)
    .eq("id", id)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  if (error && !esquemaAusente(error)) {
    throw new Error(`Falha ao buscar o contrato: ${mensagemErro(error)}`)
  }
  if (!c) return null

  const hoje = hojeSP()
  const linha = c as Record<string, unknown>
  const fornecedorId = texto(linha.fornecedor_id)
  const departamentoId = texto(linha.departamento_id)
  const centroCustoId = texto(linha.centro_custo_id)
  const responsavelId = texto(linha.responsavel_id)
  const principalId = texto(linha.contrato_principal_id)
  const categoriaId = texto(linha.categoria_id)

  const [
    fornRes,
    deptRes,
    centroRes,
    respRes,
    aditivosRes,
    principalRes,
    ordensBrutas,
    categorias,
  ] = await Promise.all([
    fornecedorId
      ? admin
          .from("empresa")
          .select("id, nome_fantasia, nome_razao")
          .eq("id", fornecedorId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    departamentoId
      ? admin
          .from("empresa_departamentos")
          .select("departamento")
          .eq("id", departamentoId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    centroCustoId
      ? admin
          .from("centros_de_custo")
          .select("nome_da_conta")
          .eq("id", centroCustoId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    responsavelId
      ? admin
          .from("usuarios")
          .select("nome_completo, nome_guerra")
          .eq("id", responsavelId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("contratos")
      .select(SELECT_CONTRATO)
      .eq("contrato_principal_id", id)
      .not("deletado", "is", true)
      .order("vigencia_inicio", { ascending: true, nullsFirst: true }),
    principalId
      ? admin
          .from("contratos")
          .select("id, codigo, objeto")
          .eq("id", principalId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    ordensDoContrato(admin, id, fornecedorId, empId),
    mapaCategorias(admin, empId),
  ])

  const categoria = categoriaId ? categorias.get(categoriaId) : undefined
  // Contrato sigiloso é invisível a quem não tem edição.
  if (categoria?.sigiloso && !verSigilosos) return null

  const fornecedorNome = nomeEmpresa(
    (fornRes.data as Record<string, unknown>) ?? undefined
  )
  const departamentoNome = deptRes.data
    ? String((deptRes.data as Record<string, unknown>).departamento ?? "") ||
      null
    : null
  const centroCustoNome = centroRes.data
    ? texto((centroRes.data as Record<string, unknown>).nome_da_conta)
    : null
  const responsavelNome = respRes.data
    ? (nomeEmpresa({
        nome_fantasia: (respRes.data as Record<string, unknown>).nome_completo,
        nome_razao: (respRes.data as Record<string, unknown>).nome_guerra,
      }) ?? null)
    : null

  const aditivosBrutos = (aditivosRes.data ?? []) as Record<string, unknown>[]
  const nomes = await resolverNomes(admin, aditivosBrutos)
  const aditivos = aditivosBrutos.map((a) =>
    linhaContrato(a, hoje, nomes.fornecedores, nomes.departamentos, categorias)
  )

  const processoIds = [
    ...new Set(ordensBrutas.map((o) => texto(o.processo_compra_id)).filter(Boolean)),
  ] as string[]
  const processos = processoIds.length
    ? await admin
        .from("compras_solicitacoes")
        .select("id, codigo")
        .in("id", processoIds)
    : { data: [] as Record<string, unknown>[] }
  const processoPorId = new Map(
    ((processos.data ?? []) as Record<string, unknown>[]).map((p) => [
      String(p.id),
      texto(p.codigo),
    ])
  )

  const contrato: Contrato = {
    id: String(linha.id),
    codigo: texto(linha.codigo),
    objeto: texto(linha.objeto),
    valor: linha.valor == null ? null : Number(linha.valor),
    vigencia_inicio: texto(linha.vigencia_inicio),
    vigencia_termino: texto(linha.vigencia_termino),
    aditivo: linha.aditivo === true,
    sob_demanda: linha.sob_demanda === true,
    apoio_institucional: linha.apoio_institucional === true,
    contrato_principal_id: principalId,
    fornecedor_id: fornecedorId,
    departamento_id: departamentoId,
    centro_custo_id: centroCustoId,
    responsavel_id: responsavelId,
    categoria_id: categoriaId,
    arquivo_contrato: texto(linha.arquivo_contrato),
    created_at: texto(linha.created_at),
    updated_at: texto(linha.updated_at),
    vigencia: vigenciaDe(texto(linha.vigencia_termino), hoje, texto(linha.finalizado_em)),
    finalizadoEm: texto(linha.finalizado_em),
    finalizadoPor: texto(linha.finalizado_por),
    finalizacaoMotivo: texto(linha.finalizacao_motivo),
    autorizado: linha.autorizacao_esta_autorizado === true,
    autorizadoEm: texto(linha.autorizacao_data),
    autorizadorId: texto(linha.autorizacao_autorizador_id),
    legado: Boolean(texto(linha.bubble_id)),
  }

  // Resumo financeiro das ordens do contrato.
  let previsto = 0
  let pago = 0
  for (const o of ordensBrutas) {
    const vi =
      o.valor_inicial_cobranca != null
        ? Number(o.valor_inicial_cobranca)
        : o.valor_pago != null
          ? Number(o.valor_pago)
          : 0
    previsto += vi
    if (o.valor_pago != null) pago += Number(o.valor_pago)
  }
  const ordensResumo = {
    previsto,
    pago,
    aberto: Math.max(0, previsto - pago),
  }

  return {
    contrato,
    fornecedorNome,
    departamentoNome,
    categoriaNome: categoria?.nome ?? null,
    categoriaSigiloso: categoria?.sigiloso ?? false,
    centroCustoNome,
    responsavelNome,
    arquivoUrl: await urlArquivoCompras(contrato.arquivo_contrato),
    ordensResumo,
    aditivos,
    principal: principalRes.data
      ? {
          id: String((principalRes.data as Record<string, unknown>).id),
          codigo: texto((principalRes.data as Record<string, unknown>).codigo),
          objeto: texto((principalRes.data as Record<string, unknown>).objeto),
        }
      : null,
    aditivoOrfao: contrato.aditivo && !principalId,
    ordens: ordensBrutas.map((o) => {
      const processoId = texto(o.processo_compra_id)
      return {
        id: String(o.id),
        codigo: texto(o.codigo),
        descricao: texto(o.descricao),
        tipo: texto(o.tipo),
        situacao: texto(o.situacao),
        valor:
          o.valor_pago != null
            ? Number(o.valor_pago)
            : o.valor_inicial_cobranca != null
              ? Number(o.valor_inicial_cobranca)
              : null,
        vencimento: texto(o.vencimento),
        data_pagamento: texto(o.data_pagamento),
        processo_compra_id: processoId,
        processoCodigo: processoId
          ? (processoPorId.get(processoId) ?? null)
          : null,
        temNota: Boolean(texto(o.arquivo_nota_fiscal)),
        natureza: naturezaDaOrdem({
          contrato_pagamento: texto(o.contrato_pagamento),
          legado: Boolean(texto(o.bubble_id)),
          tipo: texto(o.tipo),
        }),
      }
    }),
  }
}

// ── Escrita ────────────────────────────────────────────────────────────────

export type DadosContrato = {
  objeto: string | null
  valor: number | null
  vigencia_inicio: string | null
  vigencia_termino: string | null
  fornecedor_id: string | null
  departamento_id: string | null
  centro_custo_id: string | null
  responsavel_id: string | null
  categoria_id: string | null
  aditivo: boolean
  sob_demanda: boolean
  apoio_institucional: boolean
  contrato_principal_id: string | null
  /** Caminho já gravável (upload feito na action); undefined = não mexer. */
  arquivo_contrato?: string | null
}

function payload(dados: DadosContrato): Record<string, unknown> {
  const p: Record<string, unknown> = {
    objeto: dados.objeto,
    valor: dados.valor,
    vigencia_inicio: dados.vigencia_inicio,
    vigencia_termino: dados.vigencia_termino,
    fornecedor_id: dados.fornecedor_id,
    departamento_id: dados.departamento_id,
    centro_custo_id: dados.centro_custo_id,
    responsavel_id: dados.responsavel_id,
    categoria_id: dados.categoria_id,
    aditivo: dados.aditivo,
    sob_demanda: dados.sob_demanda,
    apoio_institucional: dados.apoio_institucional,
    contrato_principal_id: dados.contrato_principal_id,
  }
  if (dados.arquivo_contrato !== undefined) {
    p.arquivo_contrato = dados.arquivo_contrato
  }
  return p
}

export async function criarContrato(
  dados: DadosContrato
): Promise<{ id?: string; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("contratos")
    .insert({
      ...payload(dados),
      codigo: gerarCodigoProcesso(),
      ativo: true,
      deletado: false,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) {
      // SQL: supabase/contratos.sql.
      return { erro: "O cadastro de contratos ainda não está ativado nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao cadastrar o contrato: ${mensagemErro(error)}` }
  }
  return { id: String(data.id) }
}

export async function atualizarContrato(
  id: string,
  dados: DadosContrato
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin
    .from("contratos")
    .update(payload(dados))
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) {
    if (esquemaAusente(error)) {
      // SQL: supabase/contratos.sql.
      return { erro: "O valor do contrato ainda não está ativado nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao salvar o contrato: ${mensagemErro(error)}` }
  }
  return {}
}

// ── Geração de ordens de pagamento ───────────────────────────────────────────

export type GerarOrdensParams = {
  periodicidade: Periodicidade
  valorParcela: number
  /** Primeiro vencimento (AAAA-MM-DD); os demais somam o período. */
  primeiroVencimento: string
  /** Nº de parcelas (>=1). Ignorado em "unica" (força 1). */
  quantidade: number
  /** Forma de pagamento (obrigatória — ver FORMAS_ORDEM_CONTRATO). */
  formaPagamento: string
  /**
   * Lê e confere o "para onde" da forma (chave/conta do fornecedor, código
   * Pix, caixa ou boletos). Recebe o favorecido do contrato, que só se
   * conhece aqui; boletos vêm um por parcela, na ordem dos vencimentos.
   */
  /**
   * Parcelas RECORRENTES (mensal/anual) nascem "Aguardando documento fiscal"
   * e só seguem para autorização quando a nota é anexada no contrato. Só
   * contratos de fornecedor — ajuda institucional não tem nota.
   */
  aguardarDocumento?: boolean
  /** Tela de confirmação da auditoria (Contratos): os alertas já confirmados. */
  confirmacao?: Confirmacao
  /** Pagamento avulso (periodicidade "única"): o que está sendo pago — vai na descrição. */
  motivoAvulso?: string | null
  /**
   * Nota fiscal enviada junto do lançamento (opcional, 22/12/2026) — só quando
   * nasce UMA ordem: o pagamento avulso ou uma única parcela. A parcela já não
   * espera o documento: segue para pagamento (valor autorizado) ou autorização.
   */
  nota?: File | null
  pagamento: (fornecedorId: string) => Promise<{
    detalhe?: DetalhePagamento
    boletos?: File[]
    erro?: string
  }>
}

export type ResultadoGeracao = {
  geradas?: number
  /** Vencimentos que já tinham ordem deste contrato (idempotência). */
  puladas?: number
  /** Situação em que nasceram (as ordens de uma geração nascem iguais). */
  situacao?: string
  /** A nota anexada não confere com a ordem, e quem registrou confirmou. */
  notaDivergente?: boolean
  erro?: string
  /** Análise da auditoria com o que confirmar ou ajustar — nada foi gravado. */
  apontamentos?: Apontamento[]
}

/**
 * Gera ordens de pagamento "Em autorização" a partir do contrato, uma por
 * competência (mensal/anual) ou uma só (única). Favorecido = fornecedor do
 * contrato; herda departamento e centro de custo. É IDEMPOTENTE: pula
 * vencimentos que já têm ordem deste contrato, então rodar de novo só
 * complementa (não duplica).
 */
export async function gerarOrdensContrato(
  contratoId: string,
  params: GerarOrdensParams
): Promise<ResultadoGeracao> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()

  const { data: c, error } = await admin
    .from("contratos")
    .select("id, codigo, objeto, valor, sob_demanda, fornecedor_id, departamento_id, centro_custo_id, autorizacao_esta_autorizado, autorizacao_autorizador_id, autorizacao_data, finalizado_em")
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  if (error) {
    if (esquemaAusente(error)) {
      // SQL: supabase/contratos.sql.
      return { erro: "A geração de ordens pelos contratos ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao carregar o contrato: ${mensagemErro(error)}` }
  }
  if (!c) return { erro: "Contrato não encontrado." }

  const linha = c as Record<string, unknown>
  const fornecedorId = texto(linha.fornecedor_id)
  if (!fornecedorId) {
    return {
      erro: "Contrato sem fornecedor — defina o favorecido antes de gerar ordens.",
    }
  }
  if (!(params.valorParcela > 0)) {
    return { erro: "Informe um valor de parcela maior que zero." }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(params.primeiroVencimento)) {
    return { erro: "Informe a data do primeiro vencimento." }
  }
  // Parcela RECORRENTE nasce autorizada pela autorização do contrato — sem
  // ela, não há o que herdar. Pagamento extraordinário (única) passa pela
  // autorização pontual.
  const recorrente = params.periodicidade !== "unica"
  // Contrato finalizado não ganha parcela nova; um pagamento avulso (o acerto
  // final, uma multa) ainda pode ser registrado.
  if (recorrente && texto(linha.finalizado_em)) {
    return { erro: "Contrato finalizado: não se geram parcelas novas. Para um acerto final, use Pagamento avulso — ou reabra o contrato." }
  }
  const contratoAutorizado = linha.autorizacao_esta_autorizado === true
  if (recorrente && params.aguardarDocumento === true && !contratoAutorizado) {
    return {
      erro: "Autorize o contrato antes de gerar parcelas recorrentes — elas nascem autorizadas pela autorização do contrato. Quem tem a permissão “Contratos — autorizar” vê o botão no topo desta página. Pagamento extraordinário (periodicidade única) pode ser gerado agora e passa pela autorização pontual.",
    }
  }
  const qtd =
    params.periodicidade === "unica"
      ? 1
      : Math.min(Math.max(Math.trunc(params.quantidade), 1), MAX_PARCELAS)

  const alvos = Array.from({ length: qtd }, (_, i) =>
    vencimentoParcela(params.primeiroVencimento, params.periodicidade, i)
  )

  // Idempotência: pula vencimentos que já têm ordem deste contrato. As ordens
  // de RPA também são do contrato, mas não são parcelas — ficam de fora.
  // Ordem CANCELADA não ocupa o vencimento: a parcela pode ser gerada de novo.
  const { data: existentes, error: erroExist } = await admin
    .from("ordens_pagamento")
    .select("vencimento, situacao, contrato_pagamento, bubble_id, tipo")
    .eq("contrato_id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .or(`tipo.is.null,tipo.neq.${TIPO_ORDEM_RPA}`)
  if (erroExist) {
    if (esquemaAusente(erroExist)) {
      // SQL: supabase/contratos-ordens.sql.
      return { erro: "A geração de ordens pelos contratos ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao checar ordens existentes: ${mensagemErro(erroExist)}` }
  }
  // Parcelas (26/11/2026): só parcela — e ordem do sistema anterior, que pode
  // ser a mensalidade — ocupa o vencimento. Pagamento avulso não pula nada: é
  // um pagamento a mais, mesmo no dia de uma parcela.
  const emVigor = (existentes ?? [])
    .filter((o) => !(SITUACOES_QUE_LIBERAM_VENCIMENTO as readonly string[]).includes(texto(o.situacao) ?? ""))
    .map((o) => ({
      venc: texto(o.vencimento)?.slice(0, 10) ?? null,
      natureza: naturezaDaOrdem({
        contrato_pagamento: texto(o.contrato_pagamento),
        legado: Boolean(texto(o.bubble_id)),
        tipo: texto(o.tipo),
      }),
    }))
  const jaTem = new Set(
    recorrente
      ? emVigor
          .filter((o) => o.natureza !== "avulso")
          .map((o) => o.venc)
          .filter((v): v is string => Boolean(v))
      : []
  )
  const parcelasExistentes = emVigor
    .filter((o) => o.natureza === "parcela" && o.venc)
    .map((o) => o.venc as string)
  const total = alvos.length
  const novos = alvos
    .map((venc, i) => ({ venc, parcela: i + 1 }))
    .filter((x) => !jaTem.has(x.venc))
  const puladas = total - novos.length
  const nota = params.nota ?? null
  if (nota && total > 1) {
    return { erro: "A nota fiscal só vai junto quando se lança um pagamento só. Gere as parcelas sem a nota e anexe a de cada competência depois." }
  }
  if (novos.length === 0) {
    // Com nota, "nada gerado" perderia o arquivo sem ninguém perceber.
    if (nota) {
      return { erro: `Já existe parcela com vencimento em ${dataBR(alvos[0])}. Anexe a nota na linha dela, em vez de gerar outra.` }
    }
    return { geradas: 0, puladas }
  }

  // Forma completa: sem ela (e sem o "para onde") a ordem não é paga.
  const pagamento = await params.pagamento(fornecedorId)
  if (pagamento.erro || !pagamento.detalhe) {
    return { erro: pagamento.erro ?? "Informe a forma de pagamento." }
  }
  const boletos = pagamento.boletos ?? []
  if (boletos.length > 0 && boletos.length !== novos.length) {
    return {
      erro: `Serão geradas ${novos.length} parcela${novos.length === 1 ? "" : "s"}${
        puladas ? ` (${puladas} vencimento${puladas === 1 ? " já tinha" : "s já tinham"} ordem)` : ""
      }: anexe ${novos.length} boleto${novos.length === 1 ? "" : "s"}, um por parcela — vieram ${boletos.length}.`,
    }
  }
  const caminhosBoletos: string[] = []
  let caminhoNota: string | null = null
  // Nada foi gravado: os arquivos já enviados não ficam órfãos.
  const descartarArquivos = async () => {
    const caminhos = [...caminhosBoletos, ...(caminhoNota ? [caminhoNota] : [])]
    if (caminhos.length) await admin.storage.from("compras").remove(caminhos)
  }
  for (let i = 0; i < boletos.length; i++) {
    const r = await subirComprovanteCompras(
      `boletos/contratos/${contratoId}/${novos[i].venc}`,
      boletos[i]
    )
    if (r.erro || !r.caminho) {
      await descartarArquivos()
      return { erro: r.erro ?? "Falha ao subir o boleto." }
    }
    caminhosBoletos.push(r.caminho)
  }
  if (nota) {
    const r = await subirComprovanteCompras(`notas/contratos/${contratoId}/${novos[0].venc}`, nota)
    if (r.erro || !r.caminho) {
      await descartarArquivos()
      return { erro: r.erro ?? "Falha ao subir a nota fiscal." }
    }
    caminhoNota = r.caminho
  }

  const departamentoId = texto(linha.departamento_id)
  const centroCustoId = texto(linha.centro_custo_id)
  const objeto = texto(linha.objeto) ?? "Contrato"
  // A IA confere a nota com o que foi digitado. Se não bate, a ordem não segue
  // direto para pagamento: quem autoriza vê o alerta e a justificativa.
  const notaLida = nota ? await lerNotaParaConferencia(nota) : null
  const notaDivergente = notaLida
    ? (await conferirNotaDaOrdem(notaLida, { valor: params.valorParcela, fornecedorId })).problemas.length > 0
    : false
  // Parcela ORDINÁRIA de valor FIXO (contrato não é sob demanda e a parcela é
  // o valor do contrato) já foi aprovada na assinatura: dispensa a alçada.
  // Valor variável ou pagamento extraordinário passa pela autorização.
  const valorContrato = linha.valor === null || linha.valor === undefined ? null : Number(linha.valor)
  const ordinariaFixa =
    linha.sob_demanda !== true &&
    valorContrato !== null &&
    Math.abs(valorContrato - params.valorParcela) < 0.005
  const aguardando = params.aguardarDocumento === true && recorrente
  // Regra de 05/10: recorrente de contrato autorizado nasce AUTORIZADA e
  // espera só o documento fiscal — salvo se o valor da parcela não for o
  // autorizado (contrato de valor fixo): aí espera o documento sem
  // autorização e vai para a autorização pontual. Extraordinária (única) vai
  // direto para a autorização pontual. Ajuda institucional (sem documento)
  // mantém a regra antiga da parcela fixa.
  const valorAutorizado = linha.sob_demanda === true || ordinariaFixa
  const dataAut = linha.autorizacao_data ? String(linha.autorizacao_data).slice(0, 10).split("-").reverse().join("/") : null
  // Com a nota no lançamento, a parcela nasce onde a nota a levaria: "A pagar"
  // no valor autorizado, "Em autorização" nos demais.
  const autorizacao: { situacao: string } & Record<string, unknown> = notaDivergente
    ? camposAutorizacaoInicial(null)
    : aguardando
    ? valorAutorizado
      ? {
          ...camposRecorrenteAutorizada(
            `Parcela recorrente do contrato ${texto(linha.codigo) ?? objeto}, autorizado${dataAut ? ` em ${dataAut}` : ""} — ${
              caminhoNota ? "documento fiscal recebido no lançamento" : "espera só o documento fiscal"
            }.`,
            texto(linha.autorizacao_autorizador_id)
          ),
          ...(caminhoNota ? { situacao: SITUACAO_A_PAGAR } : {}),
        }
      : caminhoNota
        ? camposAutorizacaoInicial(null)
        : { situacao: SITUACAO_AGUARDANDO_DOCUMENTO }
    : params.aguardarDocumento === true
      ? camposAutorizacaoInicial(null)
      : camposAutorizacaoInicial(
          ordinariaFixa ? motivoDispensaContrato(texto(linha.codigo)) : null
        )
  const registros = novos.map(({ venc }, i) => ({
    codigo: gerarCodigoProcesso(),
    tipo: "Contrato",
    descricao: recorrente
      ? descricaoParcelaContrato(objeto, venc, numeroDaParcela(parcelasExistentes, novos.map((n) => n.venc), venc))
      : descricaoAvulsoContrato(objeto, venc, params.motivoAvulso ?? null),
    contrato_pagamento: recorrente ? "parcela" : "avulso",
    ...autorizacao,
    valor_inicial_cobranca: params.valorParcela,
    forma_pagamento: params.formaPagamento,
    // Colunas de supabase/compras-pagamento.sql (o "para onde" da forma).
    ...pagamento.detalhe,
    arquivo_boleto: caminhosBoletos[i] ?? null,
    ...(caminhoNota ? { arquivo_nota_fiscal: caminhoNota } : {}),
    vencimento: venc,
    beneficiario_fornecedor_id: fornecedorId,
    departamento_id: departamentoId,
    centro_custo_despesa_id: centroCustoId,
    contrato_id: contratoId,
    excluido: false,
    emp_proprietaria_id: empId,
  }))
  const { data: criadas, error: erroIns } = await inserirOrdensVerificadasCompat(
    registros,
    { ...(params.confirmacao ? { confirmacao: params.confirmacao } : {}), ...(nota ? { notaLida } : {}) }
  )
  if (erroIns) {
    await descartarArquivos()
    if (erroIns.apontamentos) return { apontamentos: erroIns.apontamentos }
    if (esquemaAusente(erroIns)) {
      // SQL: supabase/contratos-ordens.sql.
      return { erro: "A geração de ordens pelos contratos ainda não está ativada nesta instalação. Avise o suporte do Confluir." }
    }
    return { erro: `Falha ao gerar as ordens: ${mensagemErro(erroIns)}` }
  }
  // Trilha: quem gerou (o contrato não guarda quem pediu cada parcela).
  const ids = (criadas ?? []).map((o) => String(o.id))
  const usuario = await usuarioDaTrilha()
  await registrarEvento(
    ids,
    "criada",
    usuario,
    `Gerada a partir do contrato ${texto(linha.codigo) ?? objeto}.${
      notaDivergente
        ? " A nota anexada não confere com a ordem: passa pela autorização pontual."
        : aguardando
        ? valorAutorizado
          ? ` Nasceu autorizada pela autorização do contrato${caminhoNota ? "" : "; aguarda o documento fiscal da competência"}.`
          : ` Valor diferente do autorizado no contrato: ${caminhoNota ? "" : "aguarda o documento fiscal e "}passa pela autorização pontual.`
        : !recorrente && params.aguardarDocumento === true
          ? " Pagamento extraordinário: passa pela autorização pontual."
          : ""
    }`
  )
  if (caminhoNota) {
    await registrarEvento(
      ids,
      "documento_fiscal",
      usuario,
      `Documento fiscal recebido no lançamento — seguiu para ${
        autorizacao.situacao === SITUACAO_A_PAGAR ? "pagamento" : "autorização"
      }.`,
      // A análise da criação já viu a nota.
      { arquivo_nota_fiscal: caminhoNota, reavaliada: true, ...(notaLida ? { nota: notaLida } : {}) }
    )
  }
  return { geradas: novos.length, puladas, situacao: autorizacao.situacao, notaDivergente }
}

/**
 * Descrição das ordens geradas pelo contrato (26/11/2026): a parcela leva o
 * NÚMERO NO CONTRATO (não na geração — gerar um mês por vez dava ordens sem
 * número) e o avulso diz que é avulso e o que paga. O total não vai na
 * descrição: muda a cada parcela gerada; a tela mostra "parcela 3 de 12".
 */
function dataBR(venc: string): string {
  return `${venc.slice(8, 10)}/${venc.slice(5, 7)}/${venc.slice(0, 4)}`
}

function descricaoParcelaContrato(objeto: string, venc: string, numero: number): string {
  return `${objeto} — parcela ${numero}, venc. ${dataBR(venc)}`
}

function descricaoAvulsoContrato(objeto: string, venc: string, motivo: string | null): string {
  return `${objeto} — pagamento avulso${motivo ? `: ${motivo}` : ""}, venc. ${dataBR(venc)}`
}

/** Número da parcela nova no contrato: as parcelas em vigor e as novas, por vencimento. */
function numeroDaParcela(existentes: string[], novas: string[], venc: string): number {
  return [...existentes, ...novas].sort().indexOf(venc) + 1
}

// ── Lookups para os formulários ──────────────────────────────────────────────

export type OpcoesContrato = {
  fornecedores: {
    id: string
    nome: string
    cnpj_cpf: string | null
    razao?: string | null
    bloqueado: boolean
    etiqueta?: string | null
  }[]
  departamentos: { id: string; nome: string }[]
  /** departamentoId: o formulário filtra os centros pelo departamento escolhido. */
  centrosCusto: { id: string; nome: string; departamentoId: string | null }[]
  usuarios: { id: string; nome: string }[]
  categorias: { id: string; nome: string; sigiloso: boolean }[]
}

/** Carrega de uma vez as opções dos selects do formulário de contrato. */
export async function carregarOpcoesContrato(): Promise<OpcoesContrato> {
  const [fornecedores, departamentos, centrosCusto, usuarios, categorias] =
    await Promise.all([
      listarFornecedores(),
      listarDepartamentos(),
      listarCentrosCustoParaCompra(),
      listarUsuariosAtivos(),
      listarCategoriasContrato(),
    ])
  return {
    fornecedores: fornecedores.map((f) => ({
      id: f.id,
      nome: f.nome,
      cnpj_cpf: f.cnpj_cpf,
      razao: f.nome_razao,
      bloqueado: f.bloqueado,
    })),
    departamentos,
    centrosCusto,
    usuarios,
    categorias: categorias.map((c) => ({
      id: c.id,
      nome: c.nome ?? "(sem nome)",
      sigiloso: c.sigiloso,
    })),
  }
}

/**
 * Opções do formulário de AJUDA institucional. O favorecido é, de preferência,
 * uma entidade apoiada — elas vêm primeiro —, mas os fornecedores comuns
 * também entram, etiquetados: ao salvar a ajuda, o escolhido ganha a marca
 * `entidade_apoiada` (ver marcarEntidadeApoiada). Os centros de custo levam o
 * departamento: o formulário só mostra os do departamento escolhido. Não há
 * categoria; as categorias vêm vazias para satisfazer o mesmo tipo do
 * formulário.
 */
export async function carregarOpcoesAjuda(): Promise<OpcoesContrato> {
  const [entidades, fornecedores, departamentos, centrosCusto, usuarios] =
    await Promise.all([
      listarEntidadesApoiadas(),
      listarFornecedores(),
      listarDepartamentos(),
      listarCentrosCustoParaCompra(),
      listarUsuariosAtivos(),
    ])
  const apoiadas = new Set(entidades.map((e) => e.id))
  return {
    fornecedores: [
      ...entidades.map((e) => ({
        id: e.id,
        nome: e.nome,
        cnpj_cpf: e.cnpj_cpf,
        razao: e.nome_razao,
        bloqueado: e.bloqueado,
      })),
      ...fornecedores
        .filter((f) => !apoiadas.has(f.id))
        .map((f) => ({
          id: f.id,
          nome: f.nome,
          cnpj_cpf: f.cnpj_cpf,
          razao: f.nome_razao,
          bloqueado: f.bloqueado,
          etiqueta: "Fornecedor",
        })),
    ],
    departamentos,
    centrosCusto,
    usuarios,
    categorias: [],
  }
}

/**
 * Contrato ou ajuda: o centro de custo precisa de um departamento escolhido e ser
 * desse departamento. Devolve a mensagem de erro, ou null quando está ok.
 */
export async function validarCentroDoDepartamento(
  centroCustoId: string | null | undefined,
  departamentoId: string | null | undefined
): Promise<string | null> {
  if (!centroCustoId) return null
  if (!departamentoId) return "Escolha o departamento antes do centro de custo."
  const admin = await createAdminClient()
  const { data } = await admin
    .from("centros_de_custo")
    .select("departamento_id")
    .eq("id", centroCustoId)
    .maybeSingle()
  if (!data || texto(data.departamento_id) !== departamentoId) {
    return "O centro de custo escolhido não é do departamento informado."
  }
  return null
}

export async function excluirContrato(id: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  // Parcelas e pagamentos em aberto (não pagos, cancelados nem estornados)
  // ficariam órfãos no Financeiro: o contrato só sai depois de resolvê-los.
  const { count, error: erroOrdens } = await admin
    .from("ordens_pagamento")
    .select("id", { count: "exact", head: true })
    .eq("contrato_id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("excluido", "is", true)
    .not("situacao", "in", `(${SITUACOES_ENCERRADAS.map((s) => `"${s}"`).join(",")})`)
  if (erroOrdens) return { erro: `Falha ao conferir as ordens do contrato: ${mensagemErro(erroOrdens)}` }
  if ((count ?? 0) > 0) {
    return {
      erro: `Há ${count} ordem${count === 1 ? "" : "s"} em aberto (nem paga nem cancelada). Exclua ou cancele essas ordens antes de excluir.`,
    }
  }
  const { error } = await admin
    .from("contratos")
    .update({ deletado: true, ativo: false })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao excluir o contrato: ${mensagemErro(error)}` }
  return {}
}

// ── Categorias de contrato ───────────────────────────────────────────────────

/** Lista as categorias do tenant com a contagem de contratos que as usam. */
export async function listarCategoriasContrato(): Promise<CategoriaContrato[]> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const [catRes, usoRes] = await Promise.all([
    admin
      .from("contratos_categorias")
      .select("id, nome, sigiloso")
      .eq("emp_proprietaria_id", empId)
      .order("nome", { ascending: true }),
    admin
      .from("contratos")
      .select("categoria_id")
      .eq("emp_proprietaria_id", empId)
      .not("deletado", "is", true)
      .not("categoria_id", "is", null)
      .limit(5000),
  ])
  if (catRes.error) return [] // tabela ausente → sem categorias

  const usos = new Map<string, number>()
  for (const c of (usoRes.data ?? []) as Record<string, unknown>[]) {
    const cid = texto(c.categoria_id)
    if (cid) usos.set(cid, (usos.get(cid) ?? 0) + 1)
  }
  return ((catRes.data ?? []) as Record<string, unknown>[]).map((c) => ({
    id: String(c.id),
    nome: texto(c.nome),
    sigiloso: c.sigiloso === true,
    usos: usos.get(String(c.id)) ?? 0,
  }))
}

export async function criarCategoriaContrato(
  nome: string,
  sigiloso: boolean
): Promise<{ id?: string; erro?: string }> {
  const nomeLimpo = nome.trim()
  if (!nomeLimpo) return { erro: "Informe o nome da categoria." }
  const admin = await createAdminClient()
  const sessao = await getSessaoPainel()
  const { data, error } = await admin
    .from("contratos_categorias")
    .insert({
      nome: nomeLimpo,
      sigiloso,
      criado_por_id: sessao?.usuario.id ?? null,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) {
    if (esquemaAusente(error)) {
      return {
        // SQL: supabase/contratos-categorias.sql.
        erro: "As categorias de contrato ainda não estão ativadas nesta instalação. Avise o suporte do Confluir.",
      }
    }
    return { erro: `Falha ao criar a categoria: ${mensagemErro(error)}` }
  }
  return { id: String(data.id) }
}

export async function atualizarCategoriaContrato(
  id: string,
  nome: string,
  sigiloso: boolean
): Promise<{ erro?: string }> {
  const nomeLimpo = nome.trim()
  if (!nomeLimpo) return { erro: "Informe o nome da categoria." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("contratos_categorias")
    .update({ nome: nomeLimpo, sigiloso })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Falha ao salvar a categoria: ${mensagemErro(error)}` }
  return {}
}

export async function excluirCategoriaContrato(
  id: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  // Guarda: não deixa contratos órfãos — bloqueia se a categoria está em uso.
  const { count } = await admin
    .from("contratos")
    .select("id", { count: "exact", head: true })
    .eq("categoria_id", id)
    .eq("emp_proprietaria_id", empId)
    .not("deletado", "is", true)
  if ((count ?? 0) > 0) {
    return {
      erro: `Categoria em uso por ${count} contrato(s). Reatribua-os antes de excluir.`,
    }
  }
  const { error } = await admin
    .from("contratos_categorias")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", empId)
  if (error) return { erro: `Falha ao excluir a categoria: ${mensagemErro(error)}` }
  return {}
}

// ── Parcelas aguardando documento fiscal ─────────────────────────────────────

/**
 * Recebe a nota (documento fiscal) de uma parcela recorrente do contrato e a
 * manda para a autorização. A regra da parcela fixa vale aqui: valor igual ao
 * do contrato (que não é sob demanda) segue "A pagar" com a dispensa
 * registrada; valor diferente (informado pela nota) passa pela alçada.
 */
export async function receberDocumentoOrdemContrato(
  contratoId: string,
  ordemId: string,
  dados: { arquivo: File; valor: number | null; confirmacao: Confirmacao }
): Promise<{ erro?: string; situacao?: string; apontamentos?: Apontamento[] }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("ordens_pagamento")
    .select("id, contrato_id")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .maybeSingle()
  if (!o || texto(o.contrato_id) !== contratoId) return { erro: "Ordem não encontrada neste contrato." }
  return receberDocumentoFiscal(ordemId, { ...dados, onde: "no contrato" })
}

/**
 * Autoriza o contrato (permissão `aquisicoes_contratos_autorizacao`). As
 * parcelas recorrentes que já esperam o documento sem autorização — no valor
 * autorizado — passam a constar como autorizadas.
 */
export async function autorizarContrato(
  contratoId: string,
  usuarioId: string
): Promise<{ erro?: string; parcelas?: number }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data: c } = await admin
    .from("contratos")
    .select("id, codigo, objeto, valor, sob_demanda, autorizacao_esta_autorizado")
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  if (!c) return { erro: "Contrato não encontrado." }
  if (c.autorizacao_esta_autorizado === true) return { erro: "Este contrato já está autorizado." }
  const hoje = hojeSP()
  const { error } = await admin
    .from("contratos")
    .update({
      autorizacao_esta_autorizado: true,
      autorizacao_autorizador_id: usuarioId,
      autorizacao_data: hoje,
      updated_at: new Date().toISOString(),
    })
    .eq("id", contratoId)
  if (error) return { erro: `Não foi possível autorizar: ${mensagemErro(error)}` }

  const { data: pendentes } = await admin
    .from("ordens_pagamento")
    .select("id, valor_inicial_cobranca")
    .eq("contrato_id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .eq("situacao", SITUACAO_AGUARDANDO_DOCUMENTO)
    .not("excluido", "is", true)
    .not("autorizacao_esta_autorizado", "is", true)
  const valorContrato = c.valor === null || c.valor === undefined ? null : Number(c.valor)
  const noValor = (pendentes ?? []).filter(
    (o) =>
      c.sob_demanda === true ||
      (valorContrato !== null && Math.abs(Number(o.valor_inicial_cobranca ?? 0) - valorContrato) < 0.005)
  )
  const motivo = `Parcela recorrente do contrato ${texto(c.codigo) ?? texto(c.objeto) ?? ""}, autorizado em ${hoje.split("-").reverse().join("/")} — espera só o documento fiscal.`
  if (noValor.length) {
    const ids = noValor.map((o) => String(o.id))
    const campos: Record<string, unknown> = { ...camposRecorrenteAutorizada(motivo, usuarioId) }
    delete campos.situacao
    await admin.from("ordens_pagamento").update(campos).in("id", ids).eq("situacao", SITUACAO_AGUARDANDO_DOCUMENTO)
    await registrarEvento(ids, "autorizacao_dispensada", usuarioId, motivo)
  }
  return { parcelas: noValor.length }
}

/**
 * Exclui (marca `excluido`) ordens do contrato que ainda NÃO foram
 * autorizadas. Ordens de RPA e de compra têm dono próprio e ficam de fora;
 * autorizadas ou pagas se resolvem no Financeiro (cancelamento).
 */
export async function excluirOrdensContrato(
  contratoId: string,
  ordemIds: string[]
): Promise<{ erro?: string; excluidas?: number; recusadas?: number }> {
  const ids = [...new Set(ordemIds.filter(Boolean))]
  if (ids.length === 0) return { erro: "Marque as ordens a excluir." }
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("ordens_pagamento")
    .select("id, situacao, tipo, processo_compra_id, data_pagamento")
    .eq("contrato_id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .in("id", ids)
  if (error) return { erro: `Falha ao carregar as ordens: ${mensagemErro(error)}` }
  const podem = (data ?? [])
    .filter(
      (o) =>
        SITUACOES_NAO_AUTORIZADAS.includes(String(o.situacao)) &&
        o.tipo !== TIPO_ORDEM_RPA &&
        !o.processo_compra_id &&
        !o.data_pagamento
    )
    .map((o) => String(o.id))
  if (podem.length === 0) {
    return { erro: "Nenhuma das ordens marcadas pode ser excluída — só as ainda não autorizadas." }
  }
  const { data: feitas, error: erroUpd } = await admin
    .from("ordens_pagamento")
    .update({ excluido: true })
    .in("id", podem)
    .in("situacao", SITUACOES_NAO_AUTORIZADAS)
    .select("id")
  if (erroUpd) return { erro: `Não foi possível excluir: ${mensagemErro(erroUpd)}` }
  const excluidasIds = (feitas ?? []).map((o) => String(o.id))
  await registrarEvento(excluidasIds, "excluida", await usuarioDaTrilha(), "Excluída pelo contrato (não autorizada).")
  return { excluidas: excluidasIds.length, recusadas: ids.length - excluidasIds.length }
}

// ── Ordem a ordem, pelo contrato ────────────────────────────────────────────

/**
 * Situações em que o contrato ainda mexe na ordem: não paga, não em
 * processamento (remessa bancária) e não encerrada. Vale para editar e para
 * excluir uma ordem avulsa pela tela do contrato.
 */
export const SITUACOES_TRAVADAS_CONTRATO = ["Paga", "Processando", ...SITUACOES_ENCERRADAS]

/** A ordem pode ser editada/excluída pela tela do contrato? */
export function ordemMexivelPeloContrato(o: {
  situacao: string | null
  tipo: string | null
  processo_compra_id: string | null
  data_pagamento: string | null
}): boolean {
  return (
    !SITUACOES_TRAVADAS_CONTRATO.includes(String(o.situacao ?? "")) &&
    o.tipo !== TIPO_ORDEM_RPA &&
    !o.processo_compra_id &&
    !o.data_pagamento
  )
}

async function ordemDoContrato(contratoId: string, ordemId: string) {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data: o, error } = await admin
    .from("ordens_pagamento")
    .select(
      "id, codigo, situacao, tipo, processo_compra_id, data_pagamento, contrato_id, descricao, valor_inicial_cobranca, vencimento, centro_custo_despesa_id, forma_pagamento, autorizacao_esta_autorizado"
    )
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .maybeSingle()
  if (error) return { erro: `Falha ao carregar a ordem: ${mensagemErro(error)}` }
  if (!o || texto(o.contrato_id) !== contratoId) return { erro: "Ordem não encontrada neste contrato." }
  if (!ordemMexivelPeloContrato(o as Parameters<typeof ordemMexivelPeloContrato>[0])) {
    return {
      erro: o.data_pagamento || o.situacao === "Paga"
        ? "A ordem já foi paga — ajustes só pelo Financeiro."
        : o.situacao === "Processando"
          ? "A ordem está em processamento bancário e não pode ser alterada."
          : o.processo_compra_id || o.tipo === TIPO_ORDEM_RPA
            ? "Esta ordem pertence a um processo de compra ou RPA — ajuste por lá."
            : "A ordem está encerrada.",
    }
  }
  return { ordem: o, admin }
}

export type EdicaoOrdemContrato = {
  descricao: string | null
  valor: number | null
  vencimento: string | null
}

/**
 * Edita descrição, valor e vencimento de uma ordem do contrato ainda não
 * paga, com motivo. Passa pela MESMA correção do Financeiro (corrigirOrdem):
 * o antes e o depois ficam no histórico e mudar o valor de uma ordem já
 * autorizada a devolve para autorização.
 */
export async function editarOrdemContrato(
  contratoId: string,
  ordemId: string,
  nova: EdicaoOrdemContrato,
  motivo: string
): Promise<{ erro?: string; voltouParaAutorizacao?: boolean }> {
  const r = await ordemDoContrato(contratoId, ordemId)
  if ("erro" in r) return { erro: r.erro }
  const o = r.ordem
  const usuario = await usuarioDaTrilha()
  if (!usuario) return { erro: "Sessão expirada — entre de novo." }
  return corrigirOrdem(
    ordemId,
    usuario,
    {
      descricao: nova.descricao ?? texto(o.descricao) ?? null,
      valor:
        nova.valor ??
        (o.valor_inicial_cobranca === null || o.valor_inicial_cobranca === undefined
          ? null
          : Number(o.valor_inicial_cobranca)),
      vencimento: nova.vencimento ?? texto(o.vencimento)?.slice(0, 10) ?? null,
      centroCustoDespesaId: texto(o.centro_custo_despesa_id) ?? null,
      formaPagamento: texto(o.forma_pagamento) ?? null,
    },
    motivo
  )
}

/**
 * Exclui (marca `excluido`) UMA ordem do contrato ainda não paga nem em
 * processamento — inclusive já autorizada ("A pagar"), caso em que o
 * histórico registra que a exclusão desfez uma autorização.
 */
export async function excluirOrdemContrato(
  contratoId: string,
  ordemId: string
): Promise<{ erro?: string; codigo?: string | null }> {
  const r = await ordemDoContrato(contratoId, ordemId)
  if ("erro" in r) return { erro: r.erro }
  const { ordem: o, admin } = r
  const { data, error } = await admin
    .from("ordens_pagamento")
    .update({ excluido: true })
    .eq("id", ordemId)
    .eq("situacao", String(o.situacao))
    .select("id")
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) {
    return { erro: "A ordem mudou de situação enquanto você decidia — recarregue a página." }
  }
  await registrarEvento(
    ordemId,
    "excluida",
    await usuarioDaTrilha(),
    o.autorizacao_esta_autorizado === true || o.situacao === "A pagar"
      ? `Excluída pelo contrato quando estava "${o.situacao}" (já autorizada).`
      : `Excluída pelo contrato quando estava "${o.situacao}".`
  )
  return { codigo: texto(o.codigo) ?? null }
}

/**
 * Nota fiscal anexada pela tela do contrato a uma ordem que ainda não tem nota
 * (a nota costuma chegar depois, mesmo da ordem já paga). Só a ordem do
 * próprio contrato: RPA tem o recibo, compra recebe a nota na compra, e a
 * parcela "Aguardando documento fiscal" usa o quadro dela (a nota a faz andar).
 * Trocar uma nota já anexada continua com o Financeiro (tela da ordem).
 */
export async function anexarNotaOrdemContrato(
  contratoId: string,
  ordemId: string,
  arquivo: File,
  /** Onde a nota foi recebida (vai para a trilha). */
  onde = "Pelo contrato"
): Promise<{ erro?: string }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data: o } = await admin
    .from("ordens_pagamento")
    .select("id, contrato_id, situacao, tipo, processo_compra_id, arquivo_nota_fiscal")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .maybeSingle()
  if (!o || texto(o.contrato_id) !== contratoId) return { erro: "Ordem não encontrada neste contrato." }
  if (!podeAnexarNotaPeloContrato({
    situacao: texto(o.situacao),
    tipo: texto(o.tipo),
    processo_compra_id: texto(o.processo_compra_id),
    temNota: Boolean(texto(o.arquivo_nota_fiscal)),
  })) {
    if (texto(o.arquivo_nota_fiscal)) return { erro: "Esta ordem já tem nota fiscal; para trocar, use a tela da ordem no Financeiro." }
    if (o.situacao === SITUACAO_AGUARDANDO_DOCUMENTO) return { erro: "Esta parcela recebe a nota no quadro Aguardando documento fiscal." }
    return { erro: "Esta ordem não recebe nota pelo contrato." }
  }
  const r = await subirComprovanteCompras(`notas/ordens/${ordemId}`, arquivo)
  if (r.erro || !r.caminho) return { erro: r.erro ?? "Falha ao subir a nota fiscal." }
  // Só grava se ninguém anexou outra nota no meio tempo.
  const { data: feita, error } = await admin
    .from("ordens_pagamento")
    .update({ arquivo_nota_fiscal: r.caminho })
    .eq("id", ordemId)
    .is("arquivo_nota_fiscal", null)
    .select("id")
  if (error) return { erro: `Não foi possível salvar a nota: ${mensagemErro(error)}` }
  if (!feita?.length) {
    await admin.storage.from("compras").remove([r.caminho])
    return { erro: "Outra pessoa anexou a nota desta ordem agora há pouco. Atualize a página." }
  }
  // Aqui não há tela de confirmação: se a nota não confere, a reavaliação que
  // vem com o evento registra o alerta na ordem.
  const notaLida = await lerNotaParaConferencia(arquivo)
  await registrarEvento(ordemId, "documento_fiscal", await usuarioDaTrilha(), `${onde}: nota fiscal anexada.`, {
    arquivo_nota_fiscal: r.caminho,
    ...(notaLida ? { nota: notaLida } : {}),
  })
  return {}
}

/**
 * Corrige a natureza de uma ordem do contrato — parcela prevista ou pagamento
 * avulso (26/11/2026). Muitas mensalidades foram geradas como "pagamento
 * extraordinário" (e ordens do sistema anterior não têm a informação): quem
 * opera reclassifica na tela, inclusive ordem já paga. Só muda a etiqueta e a
 * numeração das parcelas; autorização e valores ficam como estão. Fica na
 * trilha da ordem. RPA e ordem de compra não entram (têm dono próprio).
 */
export async function classificarOrdemContrato(
  contratoId: string,
  ordemId: string,
  natureza: "parcela" | "avulso"
): Promise<{ erro?: string }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { data: o, error } = await admin
    .from("ordens_pagamento")
    .select("id, contrato_id, tipo, processo_compra_id, contrato_pagamento, situacao")
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
    .maybeSingle()
  if (error) return { erro: `Falha ao carregar a ordem: ${mensagemErro(error)}` }
  if (!o || texto(o.contrato_id) !== contratoId) return { erro: "Ordem não encontrada neste contrato." }
  if (o.tipo === TIPO_ORDEM_RPA || o.processo_compra_id) {
    return { erro: "Ordem de RPA ou de compra não se reclassifica — é sempre um pagamento avulso." }
  }
  if (texto(o.contrato_pagamento) === natureza) return {}
  const { error: erroUpd } = await admin
    .from("ordens_pagamento")
    .update({ contrato_pagamento: natureza })
    .eq("id", ordemId)
    .eq("emp_proprietaria_id", empId)
  if (erroUpd) return { erro: `Falha ao reclassificar: ${mensagemErro(erroUpd)}` }
  await registrarEvento(
    ordemId,
    "corrigida",
    await usuarioDaTrilha(),
    natureza === "parcela"
      ? "Reclassificada como parcela do contrato (pagamento previsto)."
      : "Reclassificada como pagamento avulso do contrato (fora das parcelas).",
    { antes: { contrato_pagamento: texto(o.contrato_pagamento) }, depois: { contrato_pagamento: natureza }, reavaliada: true }
  )
  return {}
}

// ── Finalizar / reabrir (26/11/2026) ─────────────────────────────────────────

/**
 * Finaliza o contrato: cumprido, rescindido ou substituído — encerrado de
 * propósito, e não "vencido" (que sugere pendência). Opcionalmente exclui as
 * parcelas ainda NÃO autorizadas que vencem depois da data (o que já foi
 * autorizado segue para pagamento e é informado). Fica com data, quem e motivo.
 */
export async function finalizarContrato(
  contratoId: string,
  p: { data: string; motivo: string; excluirFuturas: boolean }
): Promise<{ erro?: string; excluidas?: number; emAberto?: number }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const usuario = await usuarioDaTrilha()
  if (!usuario) return { erro: "Sessão expirada — entre de novo." }
  const { data: c, error } = await admin
    .from("contratos")
    .select("id, finalizado_em")
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .maybeSingle()
  if (error) return { erro: `Falha ao carregar o contrato: ${mensagemErro(error)}` }
  if (!c) return { erro: "Contrato não encontrado." }
  if (texto(c.finalizado_em)) return { erro: "O contrato já está finalizado." }

  const { data: ordens } = await admin
    .from("ordens_pagamento")
    .select("id, situacao, tipo, processo_compra_id, data_pagamento, vencimento")
    .eq("contrato_id", contratoId)
    .eq("emp_proprietaria_id", empId)
    .not("excluido", "is", true)
  const abertas = (ordens ?? []).filter(
    (o) => !o.data_pagamento && !["Paga", "Cancelada"].includes(String(o.situacao))
  )
  let excluidas = 0
  if (p.excluirFuturas) {
    const futuras = abertas
      .filter(
        (o) =>
          (texto(o.vencimento)?.slice(0, 10) ?? "") > p.data &&
          SITUACOES_NAO_AUTORIZADAS.includes(String(o.situacao)) &&
          o.tipo !== TIPO_ORDEM_RPA &&
          !o.processo_compra_id
      )
      .map((o) => String(o.id))
    if (futuras.length) {
      const r = await excluirOrdensContrato(contratoId, futuras)
      if (r.erro) return { erro: r.erro }
      excluidas = r.excluidas ?? 0
    }
  }
  const { error: erroUpd } = await admin
    .from("contratos")
    .update({ finalizado_em: p.data, finalizado_por: usuario, finalizacao_motivo: p.motivo, ativo: false })
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", empId)
  if (erroUpd) return { erro: `Não foi possível finalizar: ${mensagemErro(erroUpd)}` }
  return { excluidas, emAberto: abertas.length - excluidas }
}

/** Desfaz a finalização (finalizado por engano): o contrato volta a seguir a vigência. */
export async function reabrirContrato(contratoId: string): Promise<{ erro?: string }> {
  const empId = await tenantAtual()
  const admin = await createAdminClient()
  const { error } = await admin
    .from("contratos")
    .update({ finalizado_em: null, finalizado_por: null, finalizacao_motivo: null, ativo: true })
    .eq("id", contratoId)
    .eq("emp_proprietaria_id", empId)
  if (error) return { erro: `Não foi possível reabrir: ${mensagemErro(error)}` }
  return {}
}

// ── Vencidos: pagamento em aberto e finalização em lote (26/11/2026) ─────────
//
// 459 dos 605 contratos apareciam como "vencidos" (218 há mais de um ano):
// contratos que acabaram, misturados aos poucos que pedem atenção — os 58
// pagamentos em aberto em contratos já vencidos. Separa os dois: o filtro
// "com pagamento em aberto" e a finalização em lote dos que só acabaram.

export type VencidoParaFinalizar = {
  id: string
  codigo: string | null
  objeto: string | null
  termino: string
  diasVencido: number
}

export type SituacaoVencidos = {
  /** Ordens em aberto (não pagas nem canceladas) por contrato vencido. */
  emAberto: Map<string, number>
  /** Vencidos sem ordem em aberto e sem aditivo em vigor: podem ser finalizados. */
  finalizaveis: VencidoParaFinalizar[]
}

const diasEntre = (de: string, ate: string) =>
  Math.round((Date.parse(ate.slice(0, 10)) - Date.parse(de.slice(0, 10))) / 86_400_000)

/** Os contratos de Aquisição vencidos, com o que cada um ainda tem em aberto. */
export async function situacaoDosVencidos(verSigilosos: boolean): Promise<SituacaoVencidos> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const hoje = hojeSP()
  const [brutos, categorias] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("contratos")
        .select("id, codigo, objeto, vigencia_termino, finalizado_em, apoio_institucional, contrato_principal_id, categoria_id")
        .eq("emp_proprietaria_id", empId)
        .not("deletado", "is", true)
        .order("id")
        .range(de, ate)
    ),
    mapaCategorias(admin, empId),
  ])
  const visivel = (c: Record<string, unknown>) => {
    const cid = texto(c.categoria_id)
    return verSigilosos || !(cid && categorias.get(cid)?.sigiloso)
  }
  const vencidos = brutos.filter(
    (c) =>
      c.apoio_institucional !== true &&
      visivel(c) &&
      vigenciaDe(texto(c.vigencia_termino), hoje, texto(c.finalizado_em)) === "vencido"
  )
  // Aditivo ainda em vigor: o principal continua valendo por ele.
  const comAditivoEmVigor = new Set(
    brutos
      .filter((c) => {
        const v = vigenciaDe(texto(c.vigencia_termino), hoje, texto(c.finalizado_em))
        return texto(c.contrato_principal_id) && v !== "vencido" && v !== "finalizado"
      })
      .map((c) => texto(c.contrato_principal_id) as string)
  )
  const ids = new Set(vencidos.map((c) => String(c.id)))
  const emAberto = new Map<string, number>()
  const abertas = await lerEmLotes<Record<string, unknown>>((de, ate) =>
    admin
      .from("ordens_pagamento")
      .select("contrato_id")
      .eq("emp_proprietaria_id", empId)
      .not("contrato_id", "is", null)
      .not("excluido", "is", true)
      .is("data_pagamento", null)
      .not("situacao", "in", "(Paga,Cancelada)")
      .order("id")
      .range(de, ate)
  )
  for (const o of abertas) {
    const cid = texto(o.contrato_id)
    if (cid && ids.has(cid)) emAberto.set(cid, (emAberto.get(cid) ?? 0) + 1)
  }
  const finalizaveis = vencidos
    .filter((c) => !emAberto.has(String(c.id)) && !comAditivoEmVigor.has(String(c.id)))
    .map((c) => ({
      id: String(c.id),
      codigo: texto(c.codigo),
      objeto: texto(c.objeto),
      termino: (texto(c.vigencia_termino) as string).slice(0, 10),
      diasVencido: diasEntre(texto(c.vigencia_termino) as string, hoje),
    }))
    .sort((a, b) => a.termino.localeCompare(b.termino))
  return { emAberto, finalizaveis }
}

/**
 * Finaliza em lote os vencidos há mais de N dias SEM ordem em aberto e sem
 * aditivo em vigor (a lista é recalculada aqui). A data da finalização é o
 * fim da vigência; o motivo diz que foi em lote. Cada um pode ser reaberto.
 */
export async function finalizarContratosEmLote(
  diasMinimos: number,
  verSigilosos: boolean
): Promise<{ erro?: string; finalizados?: number }> {
  if (!(DIAS_FINALIZACAO_LOTE as readonly number[]).includes(diasMinimos)) return { erro: "Escolha há quanto tempo venceram." }
  const usuario = await usuarioDaTrilha()
  if (!usuario) return { erro: "Sessão expirada — entre de novo." }
  const { finalizaveis } = await situacaoDosVencidos(verSigilosos)
  const alvo = finalizaveis.filter((c) => c.diasVencido > diasMinimos)
  if (alvo.length === 0) return { finalizados: 0 }
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const motivo = `Cumprido — objeto entregue / prazo encerrado — finalizado em lote (vencido há mais de ${diasMinimos} dias, sem pagamento em aberto)`
  let feitos = 0
  for (let i = 0; i < alvo.length; i += 25) {
    const lote = alvo.slice(i, i + 25)
    const r = await Promise.all(
      lote.map((c) =>
        admin
          .from("contratos")
          .update({ finalizado_em: c.termino, finalizado_por: usuario, finalizacao_motivo: motivo, ativo: false })
          .eq("id", c.id)
          .eq("emp_proprietaria_id", empId)
          .is("finalizado_em", null)
      )
    )
    const falha = r.find((x) => x.error)
    if (falha?.error) return { erro: `Parou depois de ${feitos}: ${mensagemErro(falha.error)}`, finalizados: feitos }
    feitos += lote.length
  }
  return { finalizados: feitos }
}

// ── Valor do contrato pelas parcelas (26/11/2026) ────────────────────────────

export type SugestaoValorContrato = {
  id: string
  codigo: string | null
  objeto: string | null
  valor: number
  repeticoes: number
  total: number
}

/** Ordens de contrato do tenant, agrupadas por contrato, no formato da sugestão. */
async function ordensPorContrato(contratoIds?: string[]) {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const linhas = await lerEmLotes<Record<string, unknown>>((de, ate) => {
    let q = admin
      .from("ordens_pagamento")
      .select("contrato_id, valor_inicial_cobranca, situacao, tipo, processo_compra_id, contrato_pagamento, bubble_id")
      .eq("emp_proprietaria_id", empId)
      .not("contrato_id", "is", null)
      .not("excluido", "is", true)
    if (contratoIds) q = q.in("contrato_id", contratoIds)
    return q.order("id").range(de, ate)
  })
  const por = new Map<string, Parameters<typeof valorSugeridoDasParcelas>[0]>()
  for (const o of linhas) {
    const cid = texto(o.contrato_id) as string
    const lista = por.get(cid) ?? []
    lista.push({
      natureza: naturezaDaOrdem({ contrato_pagamento: texto(o.contrato_pagamento), legado: Boolean(texto(o.bubble_id)), tipo: texto(o.tipo) }),
      situacao: texto(o.situacao),
      tipo: texto(o.tipo),
      processo_compra_id: texto(o.processo_compra_id),
      valor: o.valor_inicial_cobranca == null ? null : Number(o.valor_inicial_cobranca),
    })
    por.set(cid, lista)
  }
  return por
}

/** Contratos sem valor (não sob demanda) cujas parcelas repetem o mesmo valor. */
export async function sugestoesDeValorContrato(verSigilosos: boolean): Promise<SugestaoValorContrato[]> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const [contratos, categorias] = await Promise.all([
    lerEmLotes<Record<string, unknown>>((de, ate) =>
      admin
        .from("contratos")
        .select("id, codigo, objeto, valor, sob_demanda, apoio_institucional, categoria_id")
        .eq("emp_proprietaria_id", empId)
        .not("deletado", "is", true)
        .order("id")
        .range(de, ate)
    ),
    mapaCategorias(admin, empId),
  ])
  const sem = contratos.filter((c) => {
    const cid = texto(c.categoria_id)
    return (
      !(Number(c.valor) > 0) &&
      c.sob_demanda !== true &&
      c.apoio_institucional !== true &&
      (verSigilosos || !(cid && categorias.get(cid)?.sigiloso))
    )
  })
  if (!sem.length) return []
  const por = await ordensPorContrato()
  const saida: SugestaoValorContrato[] = []
  for (const c of sem) {
    const s = valorSugeridoDasParcelas(por.get(String(c.id)) ?? [])
    if (s) saida.push({ id: String(c.id), codigo: texto(c.codigo), objeto: texto(c.objeto), ...s })
  }
  return saida
}

/** A sugestão de valor de UM contrato (página do contrato). */
export async function sugestaoDeValorDoContrato(contratoId: string): Promise<{ valor: number; repeticoes: number; total: number } | null> {
  const por = await ordensPorContrato([contratoId])
  return valorSugeridoDasParcelas(por.get(contratoId) ?? [])
}

/**
 * Preenche o valor do contrato com o que as parcelas repetem (recalculado
 * aqui). Só contrato ainda sem valor e não sob demanda.
 */
export async function preencherValorPelasParcelas(contratoIds: string[]): Promise<{ erro?: string; preenchidos?: number }> {
  const ids = [...new Set(contratoIds.filter(Boolean))]
  if (!ids.length) return { preenchidos: 0 }
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const por = await ordensPorContrato(ids.length <= 200 ? ids : undefined)
  const { data: cs, error } = await admin
    .from("contratos")
    .select("id, valor, sob_demanda")
    .eq("emp_proprietaria_id", empId)
    .in("id", ids.slice(0, 1000))
  if (error) return { erro: `Falha ao carregar os contratos: ${mensagemErro(error)}` }
  let feitos = 0
  for (const c of cs ?? []) {
    if (Number(c.valor) > 0 || c.sob_demanda === true) continue
    const s = valorSugeridoDasParcelas(por.get(String(c.id)) ?? [])
    if (!s) continue
    const { error: e } = await admin
      .from("contratos")
      .update({ valor: s.valor })
      .eq("id", String(c.id))
      .eq("emp_proprietaria_id", empId)
      .or("valor.is.null,valor.eq.0")
    if (e) return { erro: `Parou depois de ${feitos}: ${mensagemErro(e)}`, preenchidos: feitos }
    feitos++
  }
  return { preenchidos: feitos }
}
