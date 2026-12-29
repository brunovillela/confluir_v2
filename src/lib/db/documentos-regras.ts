import "server-only"

import type { SupabaseClient } from "@supabase/supabase-js"

import { diaSP } from "@/lib/agenda-calendario"
import { usuariosDoPainel } from "@/lib/db/auditoria"
import { hojeSP, lerEmLotes, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { departamentosDasVersoes } from "@/lib/db/documentos-acesso"
import type { TipoControlado } from "@/lib/documentos-constantes"
import {
  compararRegras,
  comNumero,
  documentoAtingido,
  faltasDasRegras,
  FORMULARIOS_PADRAO,
  gerarProcedimento,
  identidadeDoProcedimento,
  lerRegras,
  MODELO_PROCEDIMENTO,
  partesPelasRegras,
  prefixoCodigo,
  somarPrazo,
  type Departamento,
  type MudancaDeRegra,
  type ParteGerada,
  type RegrasDocumentos,
} from "@/lib/documentos-regras"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Regras da gestão documental da entidade e o procedimento norteador. As
 * regras só valem junto com o procedimento aprovado: gravar as regras regrava
 * o texto dele na mesma transação (fa_documentos_config_gravar).
 */

type Linha = Record<string, unknown>
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Departamentos ativos: os que precisam de sigla. */
export async function departamentosAtivos(): Promise<Departamento[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("empresa_departamentos")
    .select("id, departamento, legado")
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("departamento")
  if (error) throw error
  return (data ?? []).filter((d) => d.legado !== true).map((d) => ({ id: String(d.id), nome: texto(d.departamento) ?? "(sem nome)" }))
}

export type RegrasEmVigor = { configId: string; regras: RegrasDocumentos }

export async function regrasEmVigor(): Promise<RegrasEmVigor | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_config")
    .select("id, regras")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "vigente")
    .maybeSingle()
  if (error) throw error
  return data ? { configId: String(data.id), regras: lerRegras(data.regras) } : null
}

/** As regras de uma revisão (rodapé, cargo), mesmo depois de substituídas. */
export async function regrasDaRevisao(configId: string | null): Promise<RegrasDocumentos | null> {
  if (!configId) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_config")
    .select("regras")
    .eq("id", configId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return data ? lerRegras(data.regras) : null
}

export type Configuracao = {
  vigente: RegrasEmVigor | null
  aberta: { id: string; regras: RegrasDocumentos; carimbo: string; situacao: "rascunho" | "em_aprovacao"; motivo: string | null } | null
  pessoas: { maximoId: string | null; alternativoId: string | null }
  /** O procedimento: documento, revisão vigente e revisão aberta. */
  procedimento: { documentoId: string; codigo: string | null; vigenteId: string | null; abertaId: string | null } | null
}

export async function obterConfiguracao(): Promise<Configuracao> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [configs, ajustes, doc] = await Promise.all([
    admin
      .from("fa_documentos_config")
      .select("id, situacao, regras, motivo, updated_at")
      .eq("emp_proprietaria_id", emp)
      .in("situacao", ["vigente", "rascunho", "em_aprovacao"]),
    admin.from("fa_documentos_ajustes").select("aprovador_maximo_id, aprovador_alternativo_id").eq("emp_proprietaria_id", emp).maybeSingle(),
    admin.from("fa_documentos").select("id, codigo").eq("emp_proprietaria_id", emp).eq("norteador", true).eq("situacao", "ativo").maybeSingle(),
  ])
  const erro = configs.error ?? ajustes.error ?? doc.error
  if (erro) throw erro
  const vigente = configs.data?.find((c) => c.situacao === "vigente")
  const aberta = configs.data?.find((c) => c.situacao !== "vigente")
  let procedimento: Configuracao["procedimento"] = null
  if (doc.data) {
    const { data: versoes, error } = await admin
      .from("fa_documentos_versao")
      .select("id, situacao")
      .eq("documento_id", doc.data.id)
      .in("situacao", ["vigente", "rascunho", "em_aprovacao", "aguardando_assinatura"])
    if (error) throw error
    const v = versoes?.find((x) => x.situacao === "vigente")
    const a = versoes?.find((x) => x.situacao !== "vigente")
    procedimento = {
      documentoId: String(doc.data.id),
      codigo: texto(doc.data.codigo),
      vigenteId: v ? String(v.id) : null,
      abertaId: a ? String(a.id) : null,
    }
  }
  return {
    vigente: vigente ? { configId: String(vigente.id), regras: lerRegras(vigente.regras) } : null,
    aberta: aberta
      ? {
          id: String(aberta.id),
          regras: lerRegras(aberta.regras),
          carimbo: String(aberta.updated_at),
          situacao: aberta.situacao as "rascunho" | "em_aprovacao",
          motivo: texto(aberta.motivo),
        }
      : null,
    pessoas: { maximoId: texto(ajustes.data?.aprovador_maximo_id), alternativoId: texto(ajustes.data?.aprovador_alternativo_id) },
    procedimento,
  }
}

async function nomeDaEntidade(client: SupabaseClient, emp: string): Promise<string> {
  const { data } = await client.from("empresa").select("nome_razao, nome_fantasia").eq("id", emp).maybeSingle()
  return texto(data?.nome_razao) ?? texto(data?.nome_fantasia) ?? "a entidade"
}

export async function textoDoProcedimento(regras: RegrasDocumentos, departamentos: Departamento[]): Promise<ParteGerada[]> {
  const admin = await createAdminClient()
  return gerarProcedimento(regras, { entidade: await nomeDaEntidade(admin, await tenantAtual()), departamentos })
}

/** Abre a configuração inicial ou a mudança das regras em vigor. */
export async function abrirConfiguracao(motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.rpc("fa_documentos_config_abrir", { p_emp: await tenantAtual(), p_usuario: usuarioId, p_motivo: motivo })
  return error ? { erro: mensagemErro(error) } : {}
}

/** Desiste da mudança enquanto o procedimento não foi gerado. */
export async function descartarConfiguracao(configId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_config")
    .update({ situacao: "descartada", updated_at: new Date().toISOString() })
    .eq("id", configId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "rascunho")
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Não há mudança aberta para descartar." }
}

/** Grava as regras e o texto do procedimento, se ele já foi gerado (ou com `gerar`). */
export async function gravarConfiguracao(
  d: { configId: string; carimbo: string; regras: RegrasDocumentos; gerar?: boolean },
  usuarioId: string
): Promise<{ documentoId?: string; erro?: string }> {
  const admin = await createAdminClient()
  const departamentos = await departamentosAtivos()
  const ident = identidadeDoProcedimento(d.regras)
  if (d.gerar) {
    const { pessoas } = await obterConfiguracao()
    const faltas = faltasDasRegras(d.regras, departamentos, pessoas)
    if (faltas.length) return { erro: `Falta informar: ${faltas[0].texto}` }
    if (!ident.codigo) return { erro: "Confira as siglas e o formato do código." }
  }
  const { data, error } = await admin.rpc("fa_documentos_config_gravar", {
    p_emp: await tenantAtual(),
    p_usuario: usuarioId,
    p_config: d.configId,
    p_carimbo: d.carimbo,
    p_regras: d.regras,
    p_modelo: MODELO_PROCEDIMENTO,
    p_gerar: d.gerar === true,
    p_titulo: d.regras.titulo,
    p_codigo: ident.codigo,
    p_numero: ident.numero,
    p_revisao: ident.revisao,
    p_motivo: ident.motivo,
    p_partes: await textoDoProcedimento(d.regras, departamentos),
    p_departamentos: departamentos.map((x) => x.id),
  })
  if (error) return { erro: mensagemErro(error) }
  return { documentoId: texto(data) ?? undefined }
}

/**
 * Antes de enviar o procedimento: confere as regras e regrava o texto. Se algo
 * mudou desde a geração (nome de departamento, modelo de texto), a pessoa lê
 * de novo antes de enviar.
 */
export async function conferirProcedimento(partes: { chave: string; texto: string | null }[], usuarioId: string): Promise<{ erro?: string }> {
  const c = await obterConfiguracao()
  if (!c.aberta || c.aberta.situacao !== "rascunho") return { erro: "As regras deste procedimento não estão em rascunho." }
  const departamentos = await departamentosAtivos()
  const faltas = faltasDasRegras(c.aberta.regras, departamentos, c.pessoas)
  if (faltas.length) return { erro: `Falta nas regras: ${faltas[0].texto}` }
  const geradas = (await textoDoProcedimento(c.aberta.regras, departamentos)).filter((p) => p.travada)
  if (geradas.every((p) => (partes.find((x) => x.chave === p.chave)?.texto ?? "") === p.texto)) return {}
  const { erro } = await gravarConfiguracao({ configId: c.aberta.id, carimbo: c.aberta.carimbo, regras: c.aberta.regras }, usuarioId)
  return { erro: erro ?? "O texto foi atualizado, porque os dados da entidade mudaram desde a geração. Confira e envie de novo." }
}

// ── O que muda ───────────────────────────────────────────────────────────────

type DocVigente = {
  id: string
  titulo: string
  codigo: string | null
  tipo: string | null
  restrito: boolean
  configId: string | null
  departamentos: string[]
  vigenteDesde: string | null
}

/** Controlados em vigor, fora o próprio procedimento. */
async function controladosVigentes(): Promise<DocVigente[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const docs = await lerEmLotes<Linha>((de, ate) =>
    admin
      .from("fa_documentos")
      .select("id, documento, codigo, tipo, restrito")
      .eq("emp_proprietaria_id", emp)
      .eq("controlado", true)
      .eq("norteador", false)
      .eq("situacao", "ativo")
      .order("id")
      .range(de, ate)
  )
  if (docs.length === 0) return []
  const versoes = await lerEmLotesPorIds<Linha>(
    docs.map((d) => String(d.id)),
    (f, de, ate) =>
      admin
        .from("fa_documentos_versao")
        .select("id, documento_id, config_id, vigente_desde")
        .eq("situacao", "vigente")
        .in("documento_id", f)
        .order("id")
        .range(de, ate)
  )
  const deptos = await departamentosDasVersoes(
    admin,
    versoes.map((v) => String(v.id))
  )
  const porDoc = new Map(versoes.map((v) => [String(v.documento_id), v]))
  return docs.flatMap((d) => {
    const v = porDoc.get(String(d.id))
    if (!v) return []
    return {
      id: String(d.id),
      titulo: texto(d.documento) ?? "(sem título)",
      codigo: texto(d.codigo),
      tipo: texto(d.tipo),
      restrito: d.restrito === true,
      configId: texto(v.config_id),
      departamentos: deptos.get(String(v.id)) ?? [],
      vigenteDesde: v.vigente_desde ? diaSP(String(v.vigente_desde)) : null,
    }
  })
}

export type ResumoDaMudanca = { mudancas: MudancaDeRegra[]; atingidos: number; total: number }

/** O que as regras novas mudam em relação às vigentes, e quantos documentos atingem. */
export async function resumoDaMudanca(novas: RegrasDocumentos): Promise<ResumoDaMudanca | null> {
  const atual = await regrasEmVigor()
  if (!atual) return null
  const admin = await createAdminClient()
  const [departamentos, docs, configs] = await Promise.all([
    departamentosAtivos(),
    controladosVigentes(),
    admin.from("fa_documentos_config").select("id, regras").eq("emp_proprietaria_id", await tenantAtual()).in("situacao", ["vigente", "substituida"]),
  ])
  if (configs.error) throw configs.error
  // Cada documento é comparado pelas regras em que foi feito, como na revisão em cadeia.
  const desde = new Map((configs.data ?? []).map((c) => [String(c.id), compararRegras(lerRegras(c.regras), novas, departamentos)]))
  return {
    mudancas: compararRegras(atual.regras, novas, departamentos),
    atingidos: docs.filter((d) => documentoAtingido(desde.get(d.configId ?? "") ?? [], d)).length,
    total: docs.length,
  }
}

export type DocumentoARevisar = { id: string; titulo: string; codigo: string | null; restrito: boolean; motivo: "regras" | "periodica"; ate: string }

/**
 * Documentos em vigor que precisam de revisão: porque uma mudança de regra os
 * atingiu, ou porque a revisão periódica venceu ou vence em 60 dias.
 */
export async function documentosARevisar(documentoId?: string): Promise<DocumentoARevisar[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: linhas, error } = await admin
    .from("fa_documentos_config")
    .select("id, numero, situacao, regras")
    .eq("emp_proprietaria_id", emp)
    .in("situacao", ["vigente", "substituida"])
    .order("numero")
  if (error) throw error
  const configs = (linhas ?? []).map((c) => ({ id: String(c.id), vigente: c.situacao === "vigente", regras: lerRegras(c.regras) }))
  const atual = configs.find((c) => c.vigente)
  if (!atual) return []
  const [docs, departamentos, revisoes] = await Promise.all([
    controladosVigentes(),
    departamentosAtivos(),
    admin
      .from("fa_documentos_versao")
      .select("config_id, vigente_desde, fa_documentos!fa_documentos_versao_documento_fkey!inner(norteador)")
      .eq("emp_proprietaria_id", emp)
      .eq("fa_documentos.norteador", true)
      .not("vigente_desde", "is", null),
  ])
  if (revisoes.error) throw revisoes.error
  const desde = new Map((revisoes.data ?? []).map((v) => [String(v.config_id), diaSP(String(v.vigente_desde))]))
  const limite = somarPrazo(hojeSP(), { dias: 60 })
  const mudancas = new Map<string, MudancaDeRegra[]>()
  const entre = (a: number, b: number) => {
    const k = `${a}:${b}`
    if (!mudancas.has(k)) mudancas.set(k, compararRegras(configs[a].regras, configs[b].regras, departamentos))
    return mudancas.get(k)!
  }
  return docs
    .filter((d) => !documentoId || d.id === documentoId)
    .flatMap((d): DocumentoARevisar[] => {
      const base = { id: d.id, titulo: d.titulo, codigo: d.codigo, restrito: d.restrito }
      const de = configs.findIndex((c) => c.id === d.configId)
      const fim = configs.indexOf(atual)
      // Só conta se ainda difere do que vale hoje; o prazo corre da primeira mudança que o atingiu.
      if (de >= 0 && de < fim && documentoAtingido(entre(de, fim), d)) {
        for (let i = de + 1; i <= fim; i++) {
          const em = desde.get(configs[i].id)
          if (em && documentoAtingido(entre(de, i), d))
            return [{ ...base, motivo: "regras", ate: somarPrazo(em, { dias: configs[i].regras.prazos.aposMudancaDias }) }]
        }
      }
      if (!d.vigenteDesde) return []
      const ate = somarPrazo(d.vigenteDesde, { meses: atual.regras.prazos.periodicaMeses })
      return ate <= limite || documentoId ? [{ ...base, motivo: "periodica", ate }] : []
    })
    .sort((a, b) => a.ate.localeCompare(b.ate))
}

// ── Código ───────────────────────────────────────────────────────────────────

export type CodigoDefinido = { codigo: string | null; numero: number | null; erro?: undefined } | { erro: string }

async function proximoNumero(regras: RegrasDocumentos, p: { prefixo: string; serie: string }): Promise<CodigoDefinido> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc("fa_documento_proximo_numero", { p_emp: await tenantAtual(), p_serie: p.serie, p_prefixo: p.prefixo })
  if (error) return { erro: mensagemErro(error) }
  return { codigo: comNumero(regras, p.prefixo, Number(data)), numero: Number(data) }
}

/** O código já é de outro documento? */
async function codigoDeOutro(codigo: string, documentoId: string | null): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_codigos")
    .select("documento_id")
    .eq("emp_proprietaria_id", await tenantAtual())
    .ilike("codigo", codigo.replace(/[\\%_]/g, "\\$&"))
    .maybeSingle()
  return Boolean(data) && String(data!.documento_id) !== documentoId
}

/**
 * Código do documento pelas regras. O sistema sugere o próximo número; quem
 * confirma (autor ou gestão) pode trocar. Quem não confirma só mantém o que já
 * está definido.
 */
export async function definirCodigo(d: {
  regras: RegrasDocumentos
  tipo: TipoControlado
  departamentos: string[]
  informado: number | null
  atual: { codigo: string | null; numero: number | null }
  gestao: boolean
}): Promise<CodigoDefinido> {
  const p = prefixoCodigo(d.regras, d.tipo, d.departamentos)
  if (p.erro !== undefined) return { erro: p.erro }
  const { atual, informado } = d
  const segue = atual.numero !== null && atual.codigo === comNumero(d.regras, p.prefixo, atual.numero)
  if (d.regras.codigo.confirma === "gestao" && !d.gestao) return segue ? atual : { codigo: null, numero: null }
  // Mudou a abrangência sem mexer no número: vale o próximo da nova sequência.
  if (informado !== null && (informado !== atual.numero || segue)) return { codigo: comNumero(d.regras, p.prefixo, informado), numero: informado }
  return segue ? atual : proximoNumero(d.regras, p)
}

/** Código e partes de um documento que passa às regras em vigor: mantém o número, se couber. */
export async function pelasRegrasEmVigor(d: {
  regras: RegrasDocumentos
  tipo: TipoControlado
  documentoId: string
  departamentos: string[]
  numero: number | null
  gestao: boolean
}): Promise<{ codigo: string | null; numero: number | null; partes: { chave: string; titulo: string }[]; erro?: undefined } | { erro: string }> {
  const p = prefixoCodigo(d.regras, d.tipo, d.departamentos)
  if (p.erro !== undefined) return { erro: p.erro }
  const partes = partesPelasRegras(d.regras, d.tipo)
  const mesmo = d.numero === null ? null : comNumero(d.regras, p.prefixo, d.numero)
  if (mesmo && !(await codigoDeOutro(mesmo, d.documentoId))) return { codigo: mesmo, numero: d.numero, partes }
  if (d.regras.codigo.confirma === "gestao" && !d.gestao) return { codigo: null, numero: null, partes }
  const c = await proximoNumero(d.regras, p)
  return c.erro !== undefined ? { erro: c.erro } : { ...c, partes }
}

// ── Formulários padrão ───────────────────────────────────────────────────────

/** Formulários padrão que a entidade ainda não tem. */
export async function formulariosFaltando(): Promise<string[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos")
    .select("formulario_padrao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("formulario_padrao", "is", null)
  if (error) throw error
  const tem = new Set((data ?? []).map((d) => String(d.formulario_padrao)))
  return FORMULARIOS_PADRAO.filter((f) => !tem.has(f.chave)).map((f) => f.titulo)
}

/** Cria os formulários padrão como rascunho, sem autor. Pode ser repetido: cada um nasce uma vez só. */
export async function criarFormulariosPadrao(): Promise<{ criados: number; erro?: string }> {
  const vigor = await regrasEmVigor()
  if (!vigor) return { criados: 0, erro: "A entidade ainda não tem regras em vigor." }
  const { regras } = vigor
  const depto = regras.departamentoFormularios
  if (!depto) return { criados: 0, erro: "As regras não dizem o departamento responsável pelos formulários padrão." }
  const faltando = new Set(await formulariosFaltando())
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  let criados = 0
  for (const f of FORMULARIOS_PADRAO.filter((x) => faltando.has(x.titulo))) {
    const c = await definirCodigo({
      regras,
      tipo: "formulario",
      departamentos: [depto],
      informado: null,
      atual: { codigo: null, numero: null },
      gestao: regras.codigo.confirma !== "gestao",
    })
    if (c.erro !== undefined) return { criados, erro: c.erro }
    const { error } = await admin.rpc("fa_documento_criar_controlado", {
      p_emp: emp,
      p_usuario: null,
      p_titulo: f.titulo,
      p_tipo: "formulario",
      p_codigo: c.codigo ?? "",
      p_restrito: false,
      p_departamentos: [depto],
      p_partes: partesPelasRegras(regras, "formulario").map((p) => ({ ...p, texto: f.textos[p.chave] ?? "" })),
      p_numero: c.numero,
      p_formulario: f.chave,
    })
    if (error) return { criados, erro: mensagemErro(error) }
    criados++
  }
  return { criados }
}

// ── Pessoas ──────────────────────────────────────────────────────────────────

/** Quem pode ser indicado para decidir: usa o painel e não é conta de função. */
export async function pessoasQueDecidem(): Promise<{ id: string; nome: string }[]> {
  const admin = await createAdminClient()
  const [pessoas, { data, error }] = await Promise.all([
    usuariosDoPainel(),
    admin
      .from("usuarios")
      .select("id")
      .eq("emp_proprietaria_id", await tenantAtual())
      .or("conta_funcao.is.true,inativo.is.true,deletado.is.true"),
  ])
  if (error) throw error
  const fora = new Set((data ?? []).map((u) => String(u.id)))
  return pessoas.filter((p) => !fora.has(p.id))
}

/** A pessoa pode decidir pelo sistema: ativa, desta entidade e não é conta de função. */
async function podeDecidir(ids: string[]): Promise<boolean> {
  const unicos = [...new Set(ids)]
  if (unicos.some((id) => !UUID.test(id))) return false
  const admin = await createAdminClient()
  const { data } = await admin
    .from("usuarios")
    .select("id, inativo, deletado, conta_funcao")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("id", unicos)
  return (data ?? []).filter((u) => u.inativo !== true && u.deletado !== true && u.conta_funcao !== true).length === unicos.length
}

export async function salvarPessoas(d: { maximoId: string; alternativoId: string }): Promise<{ erro?: string }> {
  if (!d.maximoId || !d.alternativoId) return { erro: "Indique quem ocupa o cargo máximo e o aprovador alternativo." }
  if (d.maximoId === d.alternativoId) return { erro: "O aprovador alternativo precisa ser outra pessoa: ele decide quando o cargo máximo é o autor." }
  if (!(await podeDecidir([d.maximoId, d.alternativoId])))
    return { erro: "Escolha pessoas ativas. Contas de função, como a da recepção, não aprovam." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_ajustes")
    .update({ aprovador_maximo_id: d.maximoId, aprovador_alternativo_id: d.alternativoId, updated_at: new Date().toISOString() })
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Os documentos controlados não estão ativos nesta entidade." }
}

export type Substituto = { id: string; titular: string; substituto: string; inicio: string; fim: string }

/** Substituições em curso e futuras. */
export async function listarSubstitutos(): Promise<Substituto[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_substitutos")
    .select("id, titular_id, substituto_id, inicio, fim")
    .eq("emp_proprietaria_id", await tenantAtual())
    .gte("fim", hojeSP())
    .order("inicio")
  if (error) throw error
  const nomes = await nomesDosUsuarios((data ?? []).flatMap((s) => [String(s.titular_id), String(s.substituto_id)]))
  return (data ?? []).map((s) => ({
    id: String(s.id),
    titular: nomes.get(String(s.titular_id)) ?? "(sem nome)",
    substituto: nomes.get(String(s.substituto_id)) ?? "(sem nome)",
    inicio: String(s.inicio),
    fim: String(s.fim),
  }))
}

const DATA = /^\d{4}-\d{2}-\d{2}$/

export async function incluirSubstituto(
  d: { titularId: string; substitutoId: string; inicio: string; fim: string },
  usuarioId: string
): Promise<{ erro?: string }> {
  if (!d.titularId || !d.substitutoId) return { erro: "Escolha quem aprova e quem substitui." }
  if (d.titularId === d.substitutoId) return { erro: "O substituto precisa ser outra pessoa." }
  if (!DATA.test(d.inicio) || !DATA.test(d.fim)) return { erro: "Informe o período." }
  if (d.fim < d.inicio) return { erro: "O fim do período é anterior ao início." }
  if (d.fim < hojeSP()) return { erro: "O período já terminou." }
  if (!(await podeDecidir([d.titularId, d.substitutoId])))
    return { erro: "Escolha pessoas ativas. Contas de função, como a da recepção, não aprovam." }
  const admin = await createAdminClient()
  const { error } = await admin.from("fa_documentos_substitutos").insert({
    emp_proprietaria_id: await tenantAtual(),
    titular_id: d.titularId,
    substituto_id: d.substitutoId,
    inicio: d.inicio,
    fim: d.fim,
    criado_por: usuarioId,
  })
  return error ? { erro: mensagemErro(error) } : {}
}

export async function retirarSubstituto(id: string): Promise<{ erro?: string }> {
  if (!UUID.test(id)) return { erro: "Substituição não encontrada." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_substitutos")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  return data?.length ? {} : { erro: "Esta substituição já foi retirada." }
}
