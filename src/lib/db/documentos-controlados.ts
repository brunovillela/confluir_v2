import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { nomesDosUsuarios, texto } from "@/lib/db/comum"
import { aprovadorDoVigente, departamentosDasVersoes, revisoesAbertas } from "@/lib/db/documentos-acesso"
import {
  ehTipoRedigido,
  impedimentosDoEnvio,
  partesDoTipo,
  type Aprovador,
  type PapelAprovador,
  type SituacaoVersao,
} from "@/lib/documentos-constantes"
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
  numero: number
  motivo: string | null
  situacao: SituacaoVersao
  departamentos: OpcaoDepartamento[]
  partes: ParteRevisao[]
  elaboradoPor: string | null
  enviadoPor: string | null
  enviadoEm: string | null
  vigenteDesde: string | null
  hash: string | null
  decisoes: { decisao: string; papel: PapelAprovador; quem: string | null; emNomeDe: string | null; motivo: string | null; em: string }[]
}

/** A revisão completa. Quem chama confere antes se a pessoa pode abri-la. */
export async function obterRevisao(versaoId: string): Promise<Revisao | null> {
  if (!UUID.test(versaoId)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin
    .from("fa_documentos_versao")
    .select("id, documento_id, titulo, codigo, revisao, motivo, situacao, elaborado_por, enviado_por, enviado_em, vigente_desde")
    .eq("id", versaoId)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!v) return null
  const [{ data: d }, { data: partes, error: erroPartes }, { data: decisoes, error: erroDecisoes }, deptos, resumo] = await Promise.all([
    admin.from("fa_documentos").select("id, tipo, controlado, restrito").eq("id", v.documento_id).eq("emp_proprietaria_id", emp).maybeSingle(),
    admin.from("fa_documentos_partes").select("chave, titulo, ordem, texto, omitida, updated_at").eq("versao_id", versaoId).order("ordem"),
    admin
      .from("fa_documentos_aprovacoes")
      .select("decisao, papel, usuario_id, em_nome_de, motivo, created_at")
      .eq("versao_id", versaoId)
      .order("created_at", { ascending: false }),
    departamentosDasVersoes(admin, [versaoId]),
    rpc("fa_documento_hash", { p_versao: versaoId }),
  ])
  if (erroPartes ?? erroDecisoes) throw erroPartes ?? erroDecisoes
  if (!d || d.controlado !== true) return null
  const ids = deptos.get(versaoId) ?? []
  const [nomes, todos] = await Promise.all([
    nomesDosUsuarios(
      [v.elaborado_por, v.enviado_por, ...(decisoes ?? []).flatMap((x) => [x.usuario_id, x.em_nome_de])].map((x) => String(x ?? ""))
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
    motivo: texto(v.motivo),
    situacao: String(v.situacao) as SituacaoVersao,
    departamentos: todos.filter((x) => ids.includes(x.id)),
    partes: (partes ?? []).map((p) => ({
      chave: String(p.chave),
      titulo: String(p.titulo),
      ordem: Number(p.ordem),
      texto: texto(p.texto),
      omitida: p.omitida === true,
      carimbo: String(p.updated_at),
    })),
    elaboradoPor: nome(v.elaborado_por),
    enviadoPor: nome(v.enviado_por),
    enviadoEm: texto(v.enviado_em),
    vigenteDesde: texto(v.vigente_desde),
    hash: typeof resumo.data === "string" ? resumo.data : null,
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

export type AprovadorNomeado = { aprovador: Aprovador; nomes: string[] }

/** Quem decide a revisão aberta do documento, com os nomes. */
export async function aprovadorDaRevisao(documentoId: string): Promise<AprovadorNomeado | null> {
  const admin = await createAdminClient()
  const [aberta] = await revisoesAbertas(admin, await tenantAtual(), documentoId)
  if (!aberta) return null
  const nomes = await nomesDosUsuarios(aberta.aprovador.decisores)
  return { aprovador: aberta.aprovador, nomes: aberta.aprovador.decisores.map((id) => nomes.get(id) ?? "(sem nome)") }
}

export type ItemParaAprovar = { versaoId: string; titulo: string; codigo: string | null; tipo: string | null; numero: number; enviadoPor: string | null; enviadoEm: string | null }

/** O que espera a decisão da pessoa (Meu perfil › Documentos). */
export async function revisoesParaAprovar(usuarioId: string): Promise<ItemParaAprovar[]> {
  const admin = await createAdminClient()
  const minhas = (await revisoesAbertas(admin, await tenantAtual())).filter(
    (r) => r.situacao === "em_aprovacao" && r.aprovador.decisores.includes(usuarioId)
  )
  if (minhas.length === 0) return []
  const revisoes = await Promise.all(minhas.map((r) => obterRevisao(r.versaoId)))
  return revisoes
    .filter((r): r is Revisao => r !== null)
    .map((r) => ({
      versaoId: r.id,
      titulo: r.titulo,
      codigo: r.codigo,
      tipo: r.tipo,
      numero: r.numero,
      enviadoPor: r.enviadoPor,
      enviadoEm: r.enviadoEm,
    }))
    .sort((a, b) => String(a.enviadoEm).localeCompare(String(b.enviadoEm)))
}

/** A pessoa aprovaria uma revisão deste documento hoje? (Só o aprovador o torna obsoleto.) */
export async function aprovaVigente(versaoId: string, usuarioId: string): Promise<boolean> {
  const admin = await createAdminClient()
  return (await aprovadorDoVigente(admin, await tenantAtual(), versaoId)).decisores.includes(usuarioId)
}

// ── Escrita ──────────────────────────────────────────────────────────────────

export async function criarControlado(
  d: { titulo: string; tipo: string; codigo: string; restrito: boolean; departamentos: string[] },
  usuarioId: string
): Promise<{ id?: string; erro?: string }> {
  if (!ehTipoRedigido(d.tipo)) return { erro: "Escolha o tipo do documento." }
  if (!d.titulo.trim()) return { erro: "Informe o título do documento." }
  const departamentos = d.departamentos.filter((x) => UUID.test(x))
  if (departamentos.length === 0) return { erro: "Escolha pelo menos um departamento." }
  const { data, erro } = await rpc("fa_documento_criar_controlado", {
    p_usuario: usuarioId,
    p_titulo: d.titulo,
    p_tipo: d.tipo,
    p_codigo: d.codigo,
    p_restrito: d.restrito,
    p_departamentos: departamentos,
    p_partes: partesDoTipo(d.tipo),
  })
  return erro ? { erro } : { id: String(data) }
}

export async function abrirRevisao(documentoId: string, motivo: string, usuarioId: string): Promise<{ erro?: string }> {
  const { erro } = await rpc("fa_documento_abrir_revisao", { p_documento: documentoId, p_usuario: usuarioId, p_motivo: motivo })
  return { erro }
}

export async function salvarCabecalho(
  versaoId: string,
  d: { titulo: string; codigo: string; motivo: string; departamentos: string[] },
  usuarioId: string
): Promise<{ erro?: string }> {
  const { erro } = await rpc("fa_documento_salvar_cabecalho", {
    p_versao: versaoId,
    p_usuario: usuarioId,
    p_titulo: d.titulo,
    p_codigo: d.codigo,
    p_motivo: d.motivo,
    p_departamentos: d.departamentos.filter((x) => UUID.test(x)),
  })
  return { erro }
}

/** Grava uma parte do rascunho, se ninguém a salvou depois de a pessoa abrir a tela. */
export async function salvarParte(
  versaoId: string,
  chave: string,
  d: { texto: string; omitida: boolean; carimbo: string },
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_partes")
    .update({
      texto: normalizarCorpo(d.texto) || null,
      omitida: d.omitida,
      origem: "pessoa",
      atualizado_por: usuarioId,
      updated_at: new Date().toISOString(),
    })
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("versao_id", versaoId)
    .eq("chave", chave)
    .eq("updated_at", d.carimbo)
    .select("id")
  if (error) return { erro: mensagemErro(error) }
  if ((data ?? []).length === 0) {
    return { erro: "Outra pessoa salvou esta parte depois que você abriu a tela. Copie o seu texto, recarregue a página e junte os dois." }
  }
  return {}
}

export async function enviarParaAprovacao(versaoId: string, hash: string, usuarioId: string): Promise<{ erro?: string }> {
  const r = await obterRevisao(versaoId)
  if (!r) return { erro: "Revisão não encontrada." }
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
): Promise<{ documentoId?: string; erro?: string }> {
  if (decisao === "devolvida" && !d.motivo.trim()) return { erro: "Diga o que precisa ser ajustado." }
  const usuarioId = String(sessao.usuario.id)
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: v } = await admin.from("fa_documentos_versao").select("documento_id").eq("id", versaoId).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!v) return { erro: "Revisão não encontrada." }
  // Recalculado na hora: quem deixou a coordenação já não decide.
  const aberta = (await revisoesAbertas(admin, emp, String(v.documento_id))).find((r) => r.versaoId === versaoId)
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
  return erro ? { erro } : { documentoId: String(v.documento_id) }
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
