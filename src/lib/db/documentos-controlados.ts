import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { aprovadorDoVigente, departamentosDaPessoa, departamentosDasVersoes, esperaPor, revisoesAbertas } from "@/lib/db/documentos-acesso"
import { citacoesDaRevisao, citacoesPelasChaves, type Citacao } from "@/lib/db/documentos-base"
import {
  conferirProcedimento,
  criarFormulariosPadrao,
  definirCodigo,
  pelasRegrasEmVigor,
  regrasDaRevisao,
  regrasEmVigor,
} from "@/lib/db/documentos-regras"
import {
  ehTipoRedigido,
  impedimentosDoEnvio,
  type Aprovador,
  type PapelAprovador,
  type SituacaoVersao,
  type TipoControlado,
} from "@/lib/documentos-constantes"
import { gestaoConfirmaNumero, nomeDoCargo, partesPelasRegras } from "@/lib/documentos-regras"
import { leisConferidas, type AlcanceDasFontes } from "@/lib/documentos-base"
import { mensagemErro } from "@/lib/erro-amigavel"
import { normalizarCorpo } from "@/lib/oficio-formatacao"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"

/**
 * Documentos CONTROLADOS: texto por partes, aprovação e revisões numeradas.
 * Ligados por entidade (fa_documentos_ajustes.controle_ativo). Toda mudança de
 * situação é uma função do banco, numa transação só; aqui se resolve quem pode
 * pedir e quem aprova (documentos-acesso.ts › revisoesAbertas).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function rpc(nome: string, args: Record<string, unknown>): Promise<{ data?: unknown; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin.rpc(nome, { p_emp: await tenantAtual(), ...args })
  return error ? { erro: mensagemErro(error) } : { data }
}

/** A entidade já usa documentos controlados? */
export async function controleAtivo(): Promise<boolean> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_ajustes")
    .select("controle_ativo")
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return data?.controle_ativo === true
}

export type OpcaoDepartamento = { id: string; nome: string }

/** Departamentos ativos, mais os já marcados (um legado continua no documento). */
export async function departamentosParaDocumento(marcados: string[] = []): Promise<OpcaoDepartamento[]> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa_departamentos")
    .select("id, departamento, legado")
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("departamento")
  return (data ?? [])
    .filter((d) => d.legado !== true || marcados.includes(String(d.id)))
    .map((d) => ({ id: String(d.id), nome: texto(d.departamento) ?? "(sem nome)" }))
}

// ── Leitura ──────────────────────────────────────────────────────────────────

export type ParteRevisao = {
  chave: string
  titulo: string
  ordem: number
  texto: string | null
  omitida: boolean
  /** Escrita pelo sistema (regras ou treinamento): não se edita aqui. */
  travada: boolean
  /** Carimbo da última gravação, para não passar por cima do que outra pessoa salvou. */
  carimbo: string
}

export type Revisao = {
  id: string
  documentoId: string
  tipo: string | null
  restrito: boolean
  titulo: string
  codigo: string | null
  /** Número da revisão. */
  numero: number
  /** Número do documento no código. */
  sequencia: number | null
  norteador: boolean
  configId: string | null
  motivo: string | null
  situacao: SituacaoVersao
  departamentos: OpcaoDepartamento[]
  partes: ParteRevisao[]
  /** Em que cada parte se apoia. */
  citacoes: Citacao[]
  elaboradoPor: string | null
  enviadoPor: string | null
  enviadoEm: string | null
  vigenteDesde: string | null
  hash: string | null
  assinatura: { quem: string | null; emNomeDe: string | null; cargo: string; em: string } | null
  decisoes: { decisao: string; papel: PapelAprovador; quem: string | null; emNomeDe: string | null; motivo: string | null; em: string }[]
}

/** Sob qual revisão do procedimento a revisão foi feita. */
export async function procedimentoDaRevisao(versaoId: string): Promise<{ codigo: string | null; revisao: number } | null> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v, error } = await admin.from("fa_documentos_versao").select("norteador_versao_id").eq("id", versaoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (error) throw error
  if (!v?.norteador_versao_id) return null
  const { data: n } = await admin
    .from("fa_documentos_versao")
    .select("codigo, revisao")
    .eq("id", v.norteador_versao_id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  return n ? { codigo: texto(n.codigo), revisao: Number(n.revisao ?? 0) } : null
}

/** A revisão completa. Quem chama confere antes se a pessoa pode abri-la. */
export async function obterRevisao(versaoId: string): Promise<Revisao | null> {
  if (!UUID.test(versaoId)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin
    .from("fa_documentos_versao")
    .select("id, documento_id, titulo, codigo, numero, config_id, revisao, motivo, situacao, elaborado_por, enviado_por, enviado_em, vigente_desde")
    .eq("id", versaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!v) return null
  const [
    { data: d },
    { data: partes, error: erroPartes },
    { data: decisoes, error: erroDecisoes },
    { data: assinatura, error: erroAssinatura },
    deptos,
    resumo,
    citacoes,
  ] = await Promise.all([
    admin
      .from("fa_documentos")
      .select("id, tipo, controlado, restrito, norteador")
      .eq("id", v.documento_id)
      .eq("emp_proprietaria_id", emp)
      .maybeSingle(),
    admin.from("fa_documentos_partes").select("chave, titulo, ordem, texto, omitida, travada, updated_at").eq("versao_id", versaoId).order("ordem"),
    admin
      .from("fa_documentos_aprovacoes")
      .select("decisao, papel, usuario_id, em_nome_de, motivo, created_at")
      .eq("versao_id", versaoId)
      .order("created_at", { ascending: false }),
    admin.from("fa_documentos_assinaturas").select("usuario_id, em_nome_de, cargo, created_at").eq("versao_id", versaoId).maybeSingle(),
    departamentosDasVersoes(admin, [versaoId]),
    rpc("fa_documento_hash", { p_versao: versaoId }),
    citacoesDaRevisao(versaoId),
  ])
  if (erroPartes ?? erroDecisoes ?? erroAssinatura) throw erroPartes ?? erroDecisoes ?? erroAssinatura
  if (!d || d.controlado !== true) return null
  const ids = deptos.get(versaoId) ?? []
  const [nomes, todos] = await Promise.all([
    nomesDosUsuarios(
      [
        v.elaborado_por,
        v.enviado_por,
        assinatura?.usuario_id,
        assinatura?.em_nome_de,
        ...(decisoes ?? []).flatMap((x) => [x.usuario_id, x.em_nome_de]),
      ].map((x) => String(x ?? ""))
    ),
    departamentosParaDocumento(ids),
  ])
  const nome = (id: unknown) => (id ? (nomes.get(String(id)) ?? null) : null)
  return {
    id: String(v.id),
    documentoId: String(d.id),
    tipo: texto(d.tipo),
    restrito: d.restrito === true,
    titulo: texto(v.titulo) ?? "(sem título)",
    codigo: texto(v.codigo),
    numero: Number(v.revisao ?? 0),
    sequencia: typeof v.numero === "number" ? v.numero : null,
    norteador: d.norteador === true,
    configId: texto(v.config_id),
    motivo: texto(v.motivo),
    situacao: String(v.situacao) as SituacaoVersao,
    departamentos: todos.filter((x) => ids.includes(x.id)),
    partes: (partes ?? []).map((p) => ({
      chave: String(p.chave),
      titulo: String(p.titulo),
      ordem: Number(p.ordem),
      texto: texto(p.texto),
      omitida: p.omitida === true,
      travada: p.travada === true,
      carimbo: String(p.updated_at),
    })),
    citacoes,
    elaboradoPor: nome(v.elaborado_por),
    enviadoPor: nome(v.enviado_por),
    enviadoEm: texto(v.enviado_em),
    vigenteDesde: texto(v.vigente_desde),
    hash: typeof resumo.data === "string" ? resumo.data : null,
    assinatura: assinatura
      ? {
          quem: nome(assinatura.usuario_id),
          emNomeDe: nome(assinatura.em_nome_de),
          cargo: String(assinatura.cargo),
          em: String(assinatura.created_at),
        }
      : null,
    decisoes: (decisoes ?? []).map((x) => ({
      decisao: String(x.decisao),
      papel: String(x.papel) as PapelAprovador,
      quem: nome(x.usuario_id),
      emNomeDe: nome(x.em_nome_de),
      motivo: texto(x.motivo),
      em: String(x.created_at),
    })),
  }
}

/** Revisão vigente do documento, para comparar com a que está em aprovação. */
export async function revisaoVigente(documentoId: string): Promise<Revisao | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_versao")
    .select("id")
    .eq("documento_id", documentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("situacao", "vigente")
    .maybeSingle()
  return data ? obterRevisao(String(data.id)) : null
}

export type AprovadorNomeado = {
  aprovador: Aprovador
  nomes: string[]
  /** Quem assina, se espera a assinatura. */ assinantes: { ids: string[]; nomes: string[] } | null
}

/** Quem decide a revisão aberta do documento, com os nomes. */
export async function aprovadorDaRevisao(documentoId: string): Promise<AprovadorNomeado | null> {
  const admin = await createAdminClient()
  const [aberta] = await revisoesAbertas(admin, await tenantAtual(), documentoId)
  if (!aberta) return null
  const assinam = aberta.assinante?.assinantes ?? []
  const nomes = await nomesDosUsuarios([...aberta.aprovador.decisores, ...assinam])
  const nome = (id: string) => nomes.get(id) ?? "(sem nome)"
  return {
    aprovador: aberta.aprovador,
    nomes: aberta.aprovador.decisores.map(nome),
    assinantes: aberta.situacao === "aguardando_assinatura" ? { ids: assinam, nomes: assinam.map(nome) } : null,
  }
}

export type ItemParaAprovar = {
  versaoId: string
  titulo: string
  codigo: string | null
  tipo: string | null
  numero: number
  assinar: boolean
  enviadoPor: string | null
  enviadoEm: string | null
  hash: string
  /** Só muda o código e partes retiradas pelas regras: pode ser aprovada em lote. */
  mecanica: { codigoAntes: string | null; retiradas: string[] } | null
}

/** O que espera a decisão da pessoa (Meu perfil › Documentos). */
export async function revisoesParaAprovar(usuarioId: string): Promise<ItemParaAprovar[]> {
  const admin = await createAdminClient()
  const minhas = (await revisoesAbertas(admin, await tenantAtual())).filter((r) => esperaPor(r, usuarioId))
  if (minhas.length === 0) return []
  const ids = minhas.map((r) => r.versaoId)
  const [versoes, docs, mecanicas] = await Promise.all([
    lerEmLotesPorIds<Record<string, unknown>>(ids, (f, de, ate) =>
      admin.from("fa_documentos_versao").select("id, documento_id, titulo, codigo, revisao, situacao, enviado_por, enviado_em, hash_conteudo").in("id", f).order("id").range(de, ate)
    ),
    lerEmLotesPorIds<Record<string, unknown>>([...new Set(minhas.map((r) => r.documentoId))], (f, de, ate) =>
      admin.from("fa_documentos").select("id, tipo").in("id", f).order("id").range(de, ate)
    ),
    revisoesMecanicas(ids),
  ])
  const tipos = new Map(docs.map((d) => [String(d.id), texto(d.tipo)]))
  const nomes = await nomesDosUsuarios(versoes.map((v) => String(v.enviado_por ?? "")))
  return versoes
    .map((v) => ({
      versaoId: String(v.id),
      titulo: texto(v.titulo) ?? "(sem título)",
      codigo: texto(v.codigo),
      tipo: tipos.get(String(v.documento_id)) ?? null,
      numero: Number(v.revisao ?? 0),
      assinar: v.situacao === "aguardando_assinatura",
      enviadoPor: v.enviado_por ? (nomes.get(String(v.enviado_por)) ?? null) : null,
      enviadoEm: texto(v.enviado_em),
      hash: texto(v.hash_conteudo) ?? "",
      mecanica: v.situacao === "em_aprovacao" ? (mecanicas.get(String(v.id)) ?? null) : null,
    }))
    .sort((a, b) => String(a.enviadoEm).localeCompare(String(b.enviadoEm)))
}

async function revisoesMecanicas(ids: string[]): Promise<Map<string, { codigoAntes: string | null; retiradas: string[] }>> {
  const mapa = new Map<string, { codigoAntes: string | null; retiradas: string[] }>()
  for (let i = 0; i < ids.length; i += 300) {
    const { data, erro } = await rpc("fa_documentos_mecanicas", { p_versoes: ids.slice(i, i + 300) })
    if (erro) throw new Error(erro)
    for (const m of (data as Record<string, unknown>[] | null) ?? [])
      if (m.mecanica === true) mapa.set(String(m.versao_id), { codigoAntes: texto(m.codigo_antes), retiradas: (m.retiradas as string[]) ?? [] })
  }
  return mapa
}

/** A pessoa aprovaria uma revisão deste documento hoje? (Só o aprovador o torna obsoleto.) */
export async function aprovaVigente(versaoId: string, usuarioId: string): Promise<boolean> {
  const admin = await createAdminClient()
  return (await aprovadorDoVigente(admin, await tenantAtual(), versaoId)).decisores.includes(usuarioId)
}

// ── Escrita ──────────────────────────────────────────────────────────────────

/**
 * A pessoa pode elaborar documento destes departamentos? A permissão da área é
 * conferida antes; aqui vale a regra da entidade.
 */
export async function recusaDeElaborar(usuarioId: string, departamentos: string[]): Promise<string | null> {
  const vigor = await regrasEmVigor()
  if (vigor?.regras.elabora !== "departamento") return null
  const meus = new Set(await departamentosDaPessoa(usuarioId))
  return departamentos.some((d) => meus.has(d)) ? null : "Pelas regras da entidade, elabora quem faz parte de um dos departamentos do documento."
}

/** O documento controlado: papel, tipo e a revisão de que se parte. */
async function baseDoDocumento(documentoId: string, situacao: "rascunho" | "aberta" | "vigente") {
  if (!UUID.test(documentoId)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: d } = await admin
    .from("fa_documentos")
    .select("tipo, norteador")
    .eq("id", documentoId)
    .eq("emp_proprietaria_id", emp)
    .eq("controlado", true)
    .maybeSingle()
  if (!d) return null
  const { data: v } = await admin
    .from("fa_documentos_versao")
    .select("id, codigo, numero, titulo, motivo, config_id")
    .eq("documento_id", documentoId)
    .in("situacao", situacao === "aberta" ? ["rascunho", "em_aprovacao", "aguardando_assinatura"] : [situacao])
    .maybeSingle()
  const departamentos = v ? ((await departamentosDasVersoes(admin, [String(v.id)])).get(String(v.id)) ?? []) : []
  return {
    tipo: String(d.tipo) as TipoControlado,
    norteador: d.norteador === true,
    versaoId: v ? String(v.id) : null,
    codigo: texto(v?.codigo),
    numero: typeof v?.numero === "number" ? v.numero : null,
    titulo: texto(v?.titulo) ?? "",
    motivo: texto(v?.motivo) ?? "",
    configId: texto(v?.config_id),
    departamentos,
  }
}

/**
 * Por que a pessoa não pode mexer neste documento (null = pode). O procedimento
 * norteador é da gestão; os demais, de quem tem a permissão de editar e, se a
 * regra da entidade pedir, faz parte do departamento.
 */
export async function recusaDeEditar(documentoId: string, usuarioId: string, p: { edita: boolean; gestao: boolean }): Promise<string | null> {
  const base = await baseDoDocumento(documentoId, "aberta")
  if (base?.norteador) return p.gestao ? null : "O procedimento de documentos é cuidado pela gestão de Documentos."
  if (!p.edita) return "Você não tem permissão para editar este documento."
  if (!base) return null
  const deptos = base.versaoId ? base.departamentos : ((await baseDoDocumento(documentoId, "vigente"))?.departamentos ?? [])
  return deptos.length ? recusaDeElaborar(usuarioId, deptos) : null
}

/** A especificação de treinamento acompanha o cadastro em Pessoal. Se falhar, a página do documento avisa que o texto está diferente. */
async function acompanharCadastro(tipo: string, documentoId: string, usuarioId: string | null) {
  if (tipo !== "especificacao_treinamento") return
  const { preencherRascunho } = await import("@/lib/db/documentos-especificacao")
  const { erro } = await preencherRascunho(documentoId, usuarioId)
  if (erro) console.error("documentos: especificação não preenchida pelo treinamento:", documentoId, erro)
}

const SEM_REGRAS = "Antes de criar documentos controlados, a entidade precisa aprovar o procedimento com as regras."

export async function criarControlado(
  d: { titulo: string; tipo: string; restrito: boolean; departamentos: string[]; gestao: boolean },
  usuarioId: string
): Promise<{ id?: string; erro?: string }> {
  if (!ehTipoRedigido(d.tipo)) return { erro: "Escolha o tipo do documento." }
  if (!d.titulo.trim()) return { erro: "Informe o título do documento." }
  const departamentos = d.departamentos.filter((x) => UUID.test(x))
  if (departamentos.length === 0) return { erro: "Escolha pelo menos um departamento." }
  const vigor = await regrasEmVigor()
  if (!vigor) return { erro: SEM_REGRAS }
  const recusa = await recusaDeElaborar(usuarioId, departamentos)
  if (recusa) return { erro: recusa }
  const c = await definirCodigo({
    regras: vigor.regras,
    tipo: d.tipo,
    departamentos,
    informado: null,
    atual: { codigo: null, numero: null },
    gestao: d.gestao,
  })
  if (c.erro !== undefined) return { erro: c.erro }
  const { data, erro } = await rpc("fa_documento_criar_controlado", {
    p_usuario: usuarioId,
    p_titulo: d.titulo,
    p_tipo: d.tipo,
    p_codigo: c.codigo ?? "",
    p_restrito: d.restrito,
    p_departamentos: departamentos,
    p_partes: partesPelasRegras(vigor.regras, d.tipo),
    p_numero: c.numero,
  })
  return erro ? { erro } : { id: String(data) }
}

/** Revisão nova: parte da vigente e já segue as regras em vigor. */
export async function abrirRevisao(documentoId: string, motivo: string, usuarioId: string, gestao: boolean): Promise<{ erro?: string }> {
  const [vigor, base] = await Promise.all([regrasEmVigor(), baseDoDocumento(documentoId, "vigente")])
  if (!vigor) return { erro: SEM_REGRAS }
  if (!base?.versaoId) return { erro: "Este documento ainda não tem revisão vigente." }
  if (base.norteador) return { erro: "A revisão deste procedimento começa pelas regras." }
  const r = await pelasRegrasEmVigor({ ...base, regras: vigor.regras, documentoId, gestao })
  if (r.erro !== undefined) return { erro: r.erro }
  const { erro } = await rpc("fa_documento_abrir_revisao", {
    p_documento: documentoId,
    p_usuario: usuarioId,
    p_motivo: motivo,
    p_codigo: r.codigo,
    p_numero: r.numero,
    p_partes: r.partes,
  })
  if (!erro) await acompanharCadastro(base.tipo, documentoId, usuarioId)
  return { erro }
}

/** Rascunho que começou com regras antigas passa a seguir as que valem. */
export async function atualizarPelasRegras(documentoId: string, usuarioId: string, gestao: boolean): Promise<{ erro?: string }> {
  const [vigor, base] = await Promise.all([regrasEmVigor(), baseDoDocumento(documentoId, "rascunho")])
  if (!vigor) return { erro: SEM_REGRAS }
  if (!base?.versaoId) return { erro: "Este documento não tem rascunho aberto." }
  const r = await pelasRegrasEmVigor({ ...base, regras: vigor.regras, documentoId, gestao })
  if (r.erro !== undefined) return { erro: r.erro }
  const { erro } = await rpc("fa_documento_atualizar_rascunho", {
    p_versao: base.versaoId,
    p_usuario: usuarioId,
    p_codigo: r.codigo,
    p_numero: r.numero,
    p_partes: r.partes,
  })
  if (!erro) await acompanharCadastro(base.tipo, documentoId, usuarioId)
  return { erro }
}

function lerNumero(campo: string): { informado: number | null; erro?: string } {
  const informado = campo ? Number(campo) : null
  if (informado !== null && (!Number.isInteger(informado) || informado < 1 || informado > 99999))
    return { informado: null, erro: "O número do documento vai de 1 a 99999." }
  return { informado }
}

/** Rascunho cujo número a gestão confirma, pelas regras em vigor (null = não se aplica). */
export async function numeroAConfirmar(documentoId: string): Promise<{ versaoId: string; numero: number | null; codigo: string | null } | null> {
  const vigor = await regrasEmVigor()
  const base = await baseDoDocumento(documentoId, "rascunho")
  if (!base?.versaoId || !gestaoConfirmaNumero(vigor, base)) return null
  return { versaoId: base.versaoId, numero: base.numero, codigo: base.codigo }
}

/**
 * A gestão confirma o número sem abrir o texto: ela pode não ser do
 * departamento nem ter acesso ao documento restrito. Quem confirma não vira
 * autor, para continuar podendo aprovar.
 */
export async function confirmarNumero(
  documentoId: string,
  versaoId: string,
  numero: string,
  usuarioId: string
): Promise<{ codigo?: string; erro?: string }> {
  const [vigor, base, aConfirmar] = await Promise.all([regrasEmVigor(), baseDoDocumento(documentoId, "rascunho"), numeroAConfirmar(documentoId)])
  if (!vigor || !base || aConfirmar?.versaoId !== versaoId) return { erro: "Este rascunho não espera a confirmação do número. Recarregue a página." }
  const { informado, erro: numeroInvalido } = lerNumero(numero)
  if (numeroInvalido) return { erro: numeroInvalido }
  const c = await definirCodigo({ regras: vigor.regras, tipo: base.tipo, departamentos: base.departamentos, informado, atual: base, gestao: true })
  if (c.erro !== undefined) return { erro: c.erro }
  const { erro } = await rpc("fa_documento_salvar_cabecalho", {
    p_versao: versaoId,
    p_usuario: null,
    p_titulo: base.titulo,
    p_codigo: c.codigo ?? "",
    p_motivo: base.motivo,
    p_departamentos: base.departamentos,
    p_numero: c.numero,
  })
  if (erro) return { erro }
  const evento = await rpc("fa_documento_evento", {
    p_documento: documentoId,
    p_versao: versaoId,
    p_tipo: "numero_confirmado",
    p_detalhe: c.codigo,
    p_usuario: usuarioId,
  })
  if (evento.erro) console.error("Número confirmado sem registro no histórico:", versaoId, evento.erro)
  return { codigo: c.codigo ?? undefined }
}

export async function salvarCabecalho(
  documentoId: string,
  versaoId: string,
  d: { titulo: string; numero: string; motivo: string; departamentos: string[]; gestao: boolean },
  usuarioId: string
): Promise<{ erro?: string }> {
  const [vigor, base] = await Promise.all([regrasEmVigor(), baseDoDocumento(documentoId, "rascunho")])
  if (!vigor) return { erro: SEM_REGRAS }
  if (!base || base.versaoId !== versaoId) return { erro: "Esta revisão não está em rascunho e não pode ser alterada." }
  const departamentos = d.departamentos.filter((x) => UUID.test(x))
  if (departamentos.length === 0) return { erro: "Escolha pelo menos um departamento." }
  const recusa = await recusaDeElaborar(usuarioId, departamentos)
  if (recusa) return { erro: recusa }
  const { informado, erro: numeroInvalido } = lerNumero(d.numero)
  if (numeroInvalido) return { erro: numeroInvalido }
  const c = await definirCodigo({ regras: vigor.regras, tipo: base.tipo, departamentos, informado, atual: base, gestao: d.gestao })
  if (c.erro !== undefined) return { erro: c.erro }
  const { erro } = await rpc("fa_documento_salvar_cabecalho", {
    p_versao: versaoId,
    p_usuario: usuarioId,
    // O título da especificação é o nome do treinamento.
    p_titulo: base.tipo === "especificacao_treinamento" ? base.titulo : d.titulo,
    p_codigo: c.codigo ?? "",
    p_motivo: d.motivo,
    p_departamentos: departamentos,
    p_numero: c.numero,
  })
  return { erro }
}

export type EdicaoDaParte = {
  texto: string
  omitida: boolean
  carimbo: string
  /** O texto partiu de uma sugestão da IA. */
  porIA: boolean
  /** Referências já gravadas que continuam (as outras saem). */
  manter: string[]
  /** Chaves das fontes novas, como vieram na sugestão. */
  fontes: string[]
  /** Leis e normas que a pessoa conferiu. */
  leis: string[]
  alcance: AlcanceDasFontes
}

/** Grava uma parte do rascunho e as referências dela, se ninguém a salvou depois de a pessoa abrir a tela. */
export async function salvarParte(
  documentoId: string,
  versaoId: string,
  chave: string,
  d: EdicaoDaParte,
  usuarioId: string
): Promise<{ erro?: string }> {
  const { citacoes, erro: fonteFora } = d.omitida ? { citacoes: [] } : await citacoesPelasChaves(d.fontes, documentoId, d.alcance)
  if (fonteFora) return { erro: fonteFora }
  const { data, erro } = await rpc("fa_documento_salvar_parte", {
    p_versao: versaoId,
    p_usuario: usuarioId,
    p_chave: chave,
    p_texto: normalizarCorpo(d.texto),
    p_omitida: d.omitida,
    p_carimbo: d.carimbo,
    p_ia: d.porIA,
    p_manter: d.manter.filter((x) => UUID.test(x)),
    p_novas: [...citacoes, ...leisConferidas(d.texto, d.leis).map((rotulo) => ({ tipo: "lei", rotulo }))],
  })
  if (erro) return { erro }
  if (data !== true) {
    return { erro: "Outra pessoa salvou esta parte depois que você abriu a tela. Copie o seu texto, recarregue a página e junte os dois." }
  }
  return {}
}

export async function enviarParaAprovacao(versaoId: string, hash: string, usuarioId: string): Promise<{ erro?: string }> {
  const r = await obterRevisao(versaoId)
  if (!r) return { erro: "Revisão não encontrada." }
  if (r.norteador) {
    const { erro } = await conferirProcedimento(r.partes, usuarioId)
    if (erro) return { erro }
  }
  if (r.tipo === "especificacao_treinamento") {
    const { treinamentoDaEspecificacao } = await import("@/lib/db/documentos-especificacao")
    if ((await treinamentoDaEspecificacao(r.documentoId))?.desatualizada)
      return { erro: "O treinamento mudou em Pessoal. Atualize o rascunho antes de enviar." }
  }
  const faltas = impedimentosDoEnvio({ codigo: r.codigo, departamentos: r.departamentos.map((d) => d.id), partes: r.partes })
  if (faltas.length) return { erro: faltas[0] }
  const quem = await aprovadorDaRevisao(r.documentoId)
  if (quem?.aprovador.bloqueio !== undefined) return { erro: `Não há quem aprove: ${quem.aprovador.bloqueio}` }
  const { erro } = await rpc("fa_documento_enviar", { p_versao: versaoId, p_usuario: usuarioId, p_hash: hash })
  return { erro }
}

export async function retirarDaAprovacao(versaoId: string, usuarioId: string): Promise<{ erro?: string }> {
  const { erro } = await rpc("fa_documento_voltar_rascunho", { p_versao: versaoId, p_usuario: usuarioId })
  return { erro }
}

export async function decidirRevisao(
  versaoId: string,
  decisao: "aprovada" | "devolvida",
  d: { motivo: string; hash: string },
  sessao: SessaoPainel
): Promise<{ documentoId?: string; /** Aprovada, falta a assinatura. */ assinar?: boolean; erro?: string }> {
  if (decisao === "devolvida" && !d.motivo.trim()) return { erro: "Diga o que precisa ser ajustado." }
  const usuarioId = String(sessao.usuario.id)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin.from("fa_documentos_versao").select("documento_id").eq("id", versaoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!v) return { erro: "Revisão não encontrada." }
  // Recalculado na hora: quem deixou a coordenação já não decide.
  const aberta = (await revisoesAbertas(admin, emp, String(v.documento_id))).find((r) => r.versaoId === versaoId)
  if (aberta?.situacao === "aguardando_assinatura" && decisao === "devolvida") {
    // Quem assinaria também pode devolver.
    if (!esperaPor(aberta, usuarioId)) return { erro: "Você não é quem assina esta revisão." }
    const { erro } = await rpc("fa_documento_decidir", {
      p_versao: versaoId,
      p_usuario: usuarioId,
      p_em_nome_de: aberta.assinante!.titularId,
      p_papel: "maximo",
      p_decisao: decisao,
      p_motivo: d.motivo,
      p_hash: d.hash,
    })
    return erro ? { erro } : { documentoId: String(v.documento_id) }
  }
  if (!aberta || aberta.situacao !== "em_aprovacao") return { erro: "Esta revisão não está mais em aprovação." }
  const a = aberta.aprovador
  if (a.bloqueio !== undefined || !a.decisores.includes(usuarioId)) return { erro: "Você não é quem aprova esta revisão." }
  const { erro } = await rpc("fa_documento_decidir", {
    p_versao: versaoId,
    p_usuario: usuarioId,
    p_em_nome_de: a.titularId,
    p_papel: a.papel,
    p_decisao: decisao,
    p_motivo: d.motivo,
    p_hash: d.hash,
  })
  if (erro) return { erro }
  if (decisao === "aprovada" && aberta.norteador) await depoisDoProcedimento()
  return { documentoId: String(v.documento_id), assinar: decisao === "aprovada" && (await situacaoDa(versaoId)) === "aguardando_assinatura" }
}

export const MAXIMO_DO_LOTE = 100

/**
 * Aprova de uma vez revisões que só têm mudança mecânica (o banco confere). A
 * decisão fica registrada em cada documento; o que não puder ser aprovado não
 * impede os outros.
 */
export async function aprovarEmLote(itens: { versaoId: string; hash: string }[], usuarioId: string): Promise<{ aprovadas: number; recusas: string[]; erro?: string }> {
  const pedidas = new Map(itens.filter((i) => UUID.test(i.versaoId) && i.hash).map((i) => [i.versaoId, i.hash]))
  if (pedidas.size === 0) return { aprovadas: 0, recusas: [], erro: "Marque pelo menos um documento." }
  if (pedidas.size > MAXIMO_DO_LOTE) return { aprovadas: 0, recusas: [], erro: `Aprove até ${MAXIMO_DO_LOTE} documentos por vez.` }
  const admin = await createAdminClient()
  const minhas = (await revisoesAbertas(admin, await tenantAtual())).filter(
    (r) => pedidas.has(r.versaoId) && r.situacao === "em_aprovacao" && !r.norteador && esperaPor(r, usuarioId)
  )
  const { data: nomes } = await admin.from("fa_documentos_versao").select("id, codigo, titulo").in("id", [...pedidas.keys()])
  const nome = (id: string) => {
    const v = nomes?.find((x) => x.id === id)
    return texto(v?.codigo) ?? texto(v?.titulo) ?? "Documento"
  }
  const lote = crypto.randomUUID()
  const recusas = [...pedidas.keys()].filter((id) => !minhas.some((r) => r.versaoId === id)).map((id) => `${nome(id)}: não espera mais a sua aprovação.`)
  let aprovadas = 0
  for (const r of minhas) {
    if (r.aprovador.bloqueio !== undefined) continue
    const { erro } = await rpc("fa_documento_decidir", {
      p_versao: r.versaoId,
      p_usuario: usuarioId,
      p_em_nome_de: r.aprovador.titularId,
      p_papel: r.aprovador.papel,
      p_decisao: "aprovada",
      p_motivo: null,
      p_hash: pedidas.get(r.versaoId),
      p_lote: lote,
    })
    if (erro) recusas.push(`${nome(r.versaoId)}: ${erro}`)
    else aprovadas++
  }
  return { aprovadas, recusas }
}

async function situacaoDa(versaoId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_versao")
    .select("situacao")
    .eq("id", versaoId)
    .eq("emp_proprietaria_id", await tenantAtual())
    .maybeSingle()
  return texto(data?.situacao)
}

/**
 * Com o procedimento em vigor, nascem os formulários padrão (se falhar, a tela
 * das regras oferece criar) e começa a revisão em cadeia.
 */
async function depoisDoProcedimento() {
  try {
    if (!(await regrasEmVigor())) return // ainda espera a assinatura
    const { erro } = await criarFormulariosPadrao()
    if (erro) console.error("documentos: formulários padrão não criados:", erro)
  } catch (e) {
    console.error("documentos: formulários padrão não criados:", e)
  }
  // Os itens já estão gravados; se isto falhar, a tarefa agendada começa.
  const { comecarCadeia } = await import("@/lib/db/documentos-cadeia")
  await comecarCadeia().catch((e) => console.error("documentos: revisão em cadeia não começou:", e))
}

/** Assinatura do cargo máximo em nome da entidade. */
export async function assinarRevisao(versaoId: string, hash: string, usuarioId: string): Promise<{ erro?: string }> {
  const r = await obterRevisao(versaoId)
  if (!r) return { erro: "Revisão não encontrada." }
  const admin = await createAdminClient()
  const aberta = (await revisoesAbertas(admin, await tenantAtual(), r.documentoId)).find((x) => x.versaoId === versaoId)
  if (aberta?.situacao !== "aguardando_assinatura") return { erro: "Esta revisão não está aguardando assinatura." }
  if (!esperaPor(aberta, usuarioId)) return { erro: "Você não é quem assina esta revisão." }
  const { erro } = await rpc("fa_documento_assinar", {
    p_versao: versaoId,
    p_usuario: usuarioId,
    p_em_nome_de: aberta.assinante!.titularId,
    p_cargo: nomeDoCargo((await regrasDaRevisao(r.configId))?.aprova.cargoMaximo ?? "") || "Cargo máximo da entidade",
    p_hash: hash,
  })
  if (erro) return { erro }
  if (r.norteador) await depoisDoProcedimento()
  return {}
}

export async function descartarRascunho(versaoId: string, motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  const { erro } = await rpc("fa_documento_descartar", { p_versao: versaoId, p_usuario: usuarioId, p_motivo: motivo })
  return { erro }
}

export async function tornarObsoleto(versaoId: string, motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  const r = await obterRevisao(versaoId)
  if (!r || r.situacao !== "vigente") return { erro: "Este documento não tem revisão vigente." }
  if (!(await aprovaVigente(versaoId, usuarioId))) return { erro: "Só quem aprova o documento pode torná-lo obsoleto." }
  const { erro } = await rpc("fa_documento_obsoletar", { p_documento: r.documentoId, p_usuario: usuarioId, p_motivo: motivo })
  return { erro }
}
