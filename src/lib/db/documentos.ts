import "server-only"
import { randomUUID } from "node:crypto"

import { hojeSP, lerEmLotes, lerEmLotesPorIds, nomesDosUsuarios, texto } from "@/lib/db/comum"
import { documentosAutorizados, documentosAVerificar, documentosSemNumero, revisoesAbertas } from "@/lib/db/documentos-acesso"
import { documentosComFonteAlterada } from "@/lib/db/documentos-fontes"
import { SITUACOES_ABERTAS, valeDesde, type SituacaoDocumento, type SituacaoVersao } from "@/lib/documentos-constantes"
import type { Guarda } from "@/lib/documentos-guarda"
import { mensagemErro } from "@/lib/erro-amigavel"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { casaBusca } from "@/lib/texto"

/**
 * Documentos da entidade (Ferramentas › Documentos).
 *
 *   fa_documentos  ──<  fa_documentos_versao   (documento_id)
 *   fa_documentos  >──<  fa_documentos_categorias  via junction
 *
 * Dois tipos: o COMUM (alvará, certidão, estatuto), um PDF com versões; e o
 * CONTROLADO (texto por partes, aprovação e revisões), em
 * documentos-controlados.ts. Uma versão está vigente por vez; quem decide a
 * situação é o banco (gatilho na inclusão e funções fa_documento_*), nunca a
 * data de envio. A versão sai de uso e o documento é arquivado; só o arquivo com o
 * prazo de guarda vencido pode ser apagado, com termo (documentos-guarda.ts).
 *
 * Quem abre cada documento (inclusive os restritos): documentos-acesso.ts.
 *
 * `arquivo_url` guarda o caminho no bucket `documentos` (ou, no legado, uma
 * URL externa — ver `urlArquivoDocumento`). `documento_raw` (o bubble_id do
 * documento) segue gravado pelo banco, em sintonia com documento_id.
 */

/** URL para abrir/baixar o arquivo: externa passa direto; caminho vira signed URL. */
export async function urlArquivoDocumento(
  caminho: string | null,
  segundos = 3600
): Promise<string | null> {
  if (!caminho) return null
  if (/^(https?:)?\/\//.test(caminho)) {
    return caminho.startsWith("//") ? `https:${caminho}` : caminho
  }
  const admin = await createAdminClient()
  const { data } = await admin.storage
    .from("documentos")
    .createSignedUrl(caminho, segundos)
  return data?.signedUrl ?? null
}

// ── Listagem ────────────────────────────────────────────────────────────────

export type AbaDocumentos = "vigentes" | "elaboracao" | "verificar" | "fonte" | "numero" | "aprovacao" | "arquivados"

export type DocumentoLinha = {
  id: string
  documento: string | null
  codigo: string | null
  tipo: string | null
  controlado: boolean
  restrito: boolean
  /** Restrito e a pessoa não está autorizada: só a gestão chega a ver a linha. */
  semAcesso: boolean
  visivelPerfil: boolean
  situacao: SituacaoDocumento
  categorias: string[]
  versoes: number
  atualizadoEm: string | null
  vigente: { id: string; nome: string | null; revisao: number | null; termino: string | null; semVigencia: boolean } | null
  aberta: { id: string; situacao: SituacaoVersao; revisao: number | null } | null
}

type Linha = Record<string, unknown>

export async function listarDocumentos(filtro: {
  usuarioId: string
  gestao: boolean
  aba?: AbaDocumentos
  busca?: string
  categoriaId?: string
  tipo?: string
  departamentoId?: string
}): Promise<DocumentoLinha[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const aba = filtro.aba ?? "vigentes"

  const documentos = await lerEmLotes<Linha>((de, ate) =>
    admin
      .from("fa_documentos")
      .select("id, documento, codigo, tipo, controlado, restrito, visivel_perfil, situacao, modified_at")
      .eq("emp_proprietaria_id", emp)
      .order("documento", { ascending: true })
      .order("id")
      .range(de, ate)
  )
  if (documentos.length === 0) return []
  const temRestrito = documentos.some((d) => d.restrito === true)
  const temBusca = Boolean(filtro.busca?.trim())

  const [junction, { data: cats }, versoes, codigos, autorizados, abertas, semNumero, aVerificar, comFonte] = await Promise.all([
    // Em fatias e paginado: o PostgREST corta em 1.000 linhas (a junção não
    // tem id — a ordem estável é o par documento/categoria).
    lerEmLotesPorIds<{ documento_id: string; categoria_id: string }>(documentos.map((d) => String(d.id)), (fatia, de, ate) =>
      admin
        .from("fa_documentos_categorias_junction")
        .select("documento_id, categoria_id")
        .in("documento_id", fatia)
        .order("documento_id")
        .order("categoria_id")
        .range(de, ate)
    ),
    admin.from("fa_documentos_categorias").select("id, nome").eq("emp_proprietaria_id", emp),
    lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos_versao")
        .select("id, documento_id, nome, revisao, situacao, vigencia_termino, sem_vigencia, created_at, modified_at, vigente_desde")
        .eq("emp_proprietaria_id", emp)
        .order("id")
        .range(de, ate)
    ),
    temBusca
      ? lerEmLotes<Linha>((de, ate) =>
          admin.from("fa_documentos_codigos").select("id, documento_id, codigo").eq("emp_proprietaria_id", emp).order("id").range(de, ate)
        )
      : Promise.resolve([] as Linha[]),
    temRestrito ? documentosAutorizados(filtro.usuarioId) : Promise.resolve(new Set<string>()),
    temRestrito ? revisoesAbertas(admin, emp) : Promise.resolve([]),
    aba === "numero" ? documentosSemNumero(admin, emp) : Promise.resolve(new Set<string>()),
    aba === "verificar" ? documentosAVerificar(admin, emp, filtro.usuarioId) : Promise.resolve(new Set<string>()),
    aba === "fonte" ? documentosComFonteAlterada(admin, emp, filtro.usuarioId) : Promise.resolve(new Set<string>()),
  ])

  const paraDecidir = new Set(
    abertas.filter((r) => r.situacao === "em_aprovacao" && r.aprovador.decisores.includes(filtro.usuarioId)).map((r) => r.documentoId)
  )
  const nomeCategoria = new Map((cats ?? []).map((c) => [String(c.id), texto(c.nome)]))
  const categoriasPorDoc = new Map<string, string[]>()
  for (const j of junction) categoriasPorDoc.set(j.documento_id, [...(categoriasPorDoc.get(j.documento_id) ?? []), j.categoria_id])
  const versoesPorDoc = new Map<string, Linha[]>()
  for (const v of versoes) versoesPorDoc.set(String(v.documento_id), [...(versoesPorDoc.get(String(v.documento_id)) ?? []), v])
  const codigosPorDoc = new Map<string, string[]>()
  for (const c of codigos) codigosPorDoc.set(String(c.documento_id), [...(codigosPorDoc.get(String(c.documento_id)) ?? []), String(c.codigo)])

  // Abrangência (só quando se filtra por departamento): da vigente ou da aberta.
  let noDepartamento: Set<string> | null = null
  if (filtro.departamentoId) {
    const linhas = await lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos_versao_departamentos")
        .select("id, versao_id")
        .eq("emp_proprietaria_id", emp)
        .eq("departamento_id", filtro.departamentoId!)
        .order("id")
        .range(de, ate)
    )
    noDepartamento = new Set(linhas.map((l) => String(l.versao_id)))
  }

  const saida: DocumentoLinha[] = []
  for (const d of documentos) {
    const id = String(d.id)
    const vs = versoesPorDoc.get(id) ?? []
    const vigente = vs.find((v) => v.situacao === "vigente")
    const aberta = vs.find((v) => (SITUACOES_ABERTAS as string[]).includes(String(v.situacao)))
    const situacao = String(d.situacao) as SituacaoDocumento
    const controlado = d.controlado === true

    const naAba =
      aba === "arquivados"
        ? situacao !== "ativo"
        : situacao === "ativo" &&
          (aba === "elaboracao"
            ? aberta?.situacao === "rascunho"
            : aba === "numero"
              ? semNumero.has(id)
            : aba === "verificar"
              ? aVerificar.has(id)
            : aba === "fonte"
              ? comFonte.has(id)
            : aba === "aprovacao"
              ? aberta?.situacao === "em_aprovacao" || aberta?.situacao === "aguardando_assinatura"
              : !controlado || Boolean(vigente))
    if (!naAba) continue
    const restrito = d.restrito === true
    const semAcesso = restrito && !autorizados.has(id) && !paraDecidir.has(id)
    if (semAcesso && !filtro.gestao) continue
    const idsCategorias = categoriasPorDoc.get(id) ?? []
    if (filtro.categoriaId && !idsCategorias.includes(filtro.categoriaId)) continue
    if (filtro.tipo && (filtro.tipo === "comum" ? controlado : d.tipo !== filtro.tipo)) continue
    if (noDepartamento && ![vigente, aberta].some((v) => v && noDepartamento.has(String(v.id)))) continue
    if (temBusca) {
      const alvo = [texto(d.documento), texto(d.codigo), ...(codigosPorDoc.get(id) ?? [])].filter(Boolean).join(" ")
      if (!casaBusca(alvo, filtro.busca!)) continue
    }
    const datas = vs.map((v) => texto(v.vigente_desde) ?? texto(v.created_at)).filter((x): x is string => !!x).sort()
    saida.push({
      id,
      documento: texto(d.documento),
      codigo: texto(d.codigo),
      tipo: texto(d.tipo),
      controlado,
      restrito,
      semAcesso,
      visivelPerfil: d.visivel_perfil === true,
      situacao,
      categorias: idsCategorias.map((c) => nomeCategoria.get(c)).filter((n): n is string => !!n),
      versoes: vs.filter((v) => v.situacao !== "descartada").length,
      atualizadoEm: datas.at(-1) ?? texto(d.modified_at),
      vigente: vigente
        ? {
            id: String(vigente.id),
            nome: texto(vigente.nome),
            revisao: typeof vigente.revisao === "number" ? vigente.revisao : null,
            termino: texto(vigente.vigencia_termino),
            semVigencia: vigente.sem_vigencia === true,
          }
        : null,
      aberta: aberta
        ? {
            id: String(aberta.id),
            situacao: String(aberta.situacao) as SituacaoVersao,
            revisao: typeof aberta.revisao === "number" ? aberta.revisao : null,
          }
        : null,
    })
  }
  return saida
}

export async function listarCategoriasDocumentos(): Promise<
  { id: string; nome: string }[]
> {
  const admin = await createAdminClient()
  const { data } = await admin
    .from("fa_documentos_categorias")
    .select("id, nome")
    .eq("emp_proprietaria_id", await tenantAtual())
    .order("nome", { ascending: true })
  return (data ?? [])
    .map((c) => ({ id: c.id as string, nome: texto(c.nome) ?? "(sem nome)" }))
}

// ── Detalhe ─────────────────────────────────────────────────────────────────

export type VersaoDocumento = {
  id: string
  nome: string | null
  situacao: SituacaoVersao
  revisao: number | null
  codigo: string | null
  motivo: string | null
  temArquivo: boolean
  /** Termo que autorizou apagar o arquivo desta versão. */
  descarteId: string | null
  vigenciaInicio: string | null
  vigenciaTermino: string | null
  semVigencia: boolean
  vigenteDesde: string | null
  encerradaEm: string | null
  criadoEm: string | null
}

export type DetalheDocumento = {
  id: string
  documento: string | null
  codigo: string | null
  tipo: string | null
  controlado: boolean
  /** O procedimento com as regras dos documentos. */
  norteador: boolean
  restrito: boolean
  visivelPerfil: boolean
  /** Marcado para pedir a confirmação de leitura (o tipo também pode pedir, pelas regras). */
  exigeCiencia: boolean
  situacao: SituacaoDocumento
  baixa: { em: string | null; por: string | null; motivo: string | null } | null
  categorias: string[]
  categoriaIds: string[]
  versoes: VersaoDocumento[]
}

export async function obterDocumento(id: string): Promise<DetalheDocumento | null> {
  if (!UUID.test(id)) return null
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: doc } = await admin
    .from("fa_documentos")
    .select("id, documento, codigo, tipo, controlado, norteador, restrito, visivel_perfil, exige_ciencia, situacao, baixa_em, baixa_por, baixa_motivo")
    .eq("id", id)
    .eq("emp_proprietaria_id", emp)
    .maybeSingle()
  if (!doc) return null

  const [{ data: junction }, { data: cats }, { data: versoes }, nomes] = await Promise.all([
    admin.from("fa_documentos_categorias_junction").select("categoria_id").eq("documento_id", id),
    admin.from("fa_documentos_categorias").select("id, nome").eq("emp_proprietaria_id", emp),
    admin
      .from("fa_documentos_versao")
      .select(
        "id, nome, situacao, revisao, codigo, motivo, arquivo_url, descarte_id, vigencia_inicio, vigencia_termino, sem_vigencia, vigente_desde, encerrada_em, created_at"
      )
      .eq("documento_id", id)
      .order("created_at", { ascending: false }),
    nomesDosUsuarios([String(doc.baixa_por ?? "")]),
  ])

  const nomeCategoria = new Map((cats ?? []).map((c) => [String(c.id), texto(c.nome)]))
  const categoriaIds = (junction ?? []).map((j) => String(j.categoria_id))
  return {
    id: String(doc.id),
    documento: texto(doc.documento),
    codigo: texto(doc.codigo),
    tipo: texto(doc.tipo),
    controlado: doc.controlado === true,
    norteador: doc.norteador === true,
    restrito: doc.restrito === true,
    visivelPerfil: doc.visivel_perfil === true,
    exigeCiencia: doc.exige_ciencia === true,
    situacao: String(doc.situacao) as SituacaoDocumento,
    baixa:
      doc.situacao === "ativo"
        ? null
        : { em: texto(doc.baixa_em), por: doc.baixa_por ? (nomes.get(String(doc.baixa_por)) ?? null) : null, motivo: texto(doc.baixa_motivo) },
    categorias: categoriaIds.map((c) => nomeCategoria.get(c)).filter((n): n is string => !!n),
    categoriaIds,
    versoes: (versoes ?? []).map((v) => ({
      id: String(v.id),
      nome: texto(v.nome),
      situacao: String(v.situacao) as SituacaoVersao,
      revisao: typeof v.revisao === "number" ? v.revisao : null,
      codigo: texto(v.codigo),
      motivo: texto(v.motivo),
      temArquivo: Boolean(texto(v.arquivo_url)) && !v.descarte_id,
      descarteId: texto(v.descarte_id),
      vigenciaInicio: texto(v.vigencia_inicio),
      vigenciaTermino: texto(v.vigencia_termino),
      semVigencia: v.sem_vigencia === true,
      vigenteDesde: texto(v.vigente_desde),
      encerradaEm: texto(v.encerrada_em),
      criadoEm: texto(v.created_at),
    })),
  }
}

export type EventoDocumento = { id: string; tipo: string; detalhe: string | null; quem: string | null; em: string }

export async function historicoDoDocumento(documentoId: string): Promise<EventoDocumento[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_eventos")
    .select("id, tipo, detalhe, usuario_id, created_at")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("documento_id", documentoId)
    .order("created_at", { ascending: false })
    .limit(200)
  if (error) throw error
  const nomes = await nomesDosUsuarios((data ?? []).map((e) => String(e.usuario_id ?? "")), "guerra")
  return (data ?? []).map((e) => ({
    id: String(e.id),
    tipo: String(e.tipo),
    detalhe: texto(e.detalhe),
    quem: e.usuario_id ? (nomes.get(String(e.usuario_id)) ?? null) : null,
    em: String(e.created_at),
  }))
}

export async function registrarEvento(
  documentoId: string,
  tipo: string,
  usuarioId: string,
  detalhe: string | null = null
): Promise<void> {
  const admin = await createAdminClient()
  const { error } = await admin.from("fa_documentos_eventos").insert({
    documento_id: documentoId,
    tipo,
    detalhe,
    usuario_id: usuarioId,
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) console.error("documentos: evento não registrado", error)
}

// ── Arquivo ──────────────────────────────────────────────────────────────────

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TETO = 20 * 1024 * 1024

/**
 * Envio direto do navegador ao armazenamento (a action tem limite de 4 MB). O
 * arquivo cai numa pasta de espera da entidade e só entra no documento depois
 * de conferido por `receberEnvio`.
 */
export async function prepararEnvio(): Promise<{ caminho?: string; token?: string; erro?: string }> {
  const admin = await createAdminClient()
  const caminho = `envios/${await tenantAtual()}/${randomUUID()}.pdf`
  const { data, error } = await admin.storage.from("documentos").createSignedUploadUrl(caminho)
  if (error || !data) return { erro: `Não foi possível preparar o envio: ${mensagemErro(error)}` }
  return { caminho, token: data.token }
}

/** Confere o arquivo enviado (é PDF mesmo? cabe?) e o leva para a pasta do documento. */
export async function receberEnvio(caminho: string, documentoId: string): Promise<{ caminho?: string; erro?: string }> {
  const prefixo = `envios/${await tenantAtual()}/`
  if (!caminho.startsWith(prefixo) || !/^[0-9a-f-]{36}\.pdf$/i.test(caminho.slice(prefixo.length))) {
    return { erro: "Arquivo inválido. Escolha o PDF de novo." }
  }
  const admin = await createAdminClient()
  const bucket = admin.storage.from("documentos")
  // O tamanho antes do conteúdo: não baixa um arquivo além do limite.
  const { data: info } = await bucket.info(caminho)
  if (info?.size && info.size > TETO) {
    await bucket.remove([caminho])
    return { erro: "O arquivo deve ter no máximo 20 MB." }
  }
  const { data: arquivo, error } = await bucket.download(caminho)
  if (error || !arquivo) return { erro: "O arquivo não chegou. Escolha o PDF de novo." }
  const inicio = Buffer.from(await arquivo.slice(0, 5).arrayBuffer()).toString("latin1")
  if (inicio !== "%PDF-" || arquivo.size > TETO) {
    await bucket.remove([caminho])
    return { erro: inicio !== "%PDF-" ? "O arquivo deve ser um PDF." : "O arquivo deve ter no máximo 20 MB." }
  }
  const destino = `${documentoId}/${randomUUID()}.pdf`
  const { error: erroMover } = await bucket.move(caminho, destino)
  if (erroMover) return { erro: `Não foi possível guardar o arquivo: ${mensagemErro(erroMover)}` }
  return { caminho: destino }
}

// ── Escrita ──────────────────────────────────────────────────────────────────

/** Substitui as categorias de um documento (delete + insert na junction). */
async function definirCategorias(
  admin: Awaited<ReturnType<typeof createAdminClient>>,
  documentoId: string,
  categoriaIds: string[]
): Promise<void> {
  await admin
    .from("fa_documentos_categorias_junction")
    .delete()
    .eq("documento_id", documentoId)
  const limpos = [...new Set(categoriaIds.filter(Boolean))]
  if (limpos.length === 0) return
  await admin.from("fa_documentos_categorias_junction").insert(
    limpos.map((categoria_id) => ({ documento_id: documentoId, categoria_id }))
  )
}

export type DadosDocumento = {
  documento: string | null
  categoriaIds: string[]
}

export async function criarDocumento(
  dados: DadosDocumento,
  usuarioId: string
): Promise<{ id?: string; erro?: string }> {
  const titulo = (dados.documento ?? "").trim()
  if (!titulo) return { erro: "Informe o título do documento." }
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos")
    .insert({
      documento: titulo,
      bubble_id: `app-${randomUUID()}`,
      criado_por: usuarioId,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("id")
    .single()
  if (error) return { erro: `Não foi possível criar o documento: ${mensagemErro(error)}` }
  await definirCategorias(admin, String(data.id), dados.categoriaIds)
  await registrarEvento(String(data.id), "criado", usuarioId)
  return { id: String(data.id) }
}

/** Título e categorias. O título do controlado muda pela revisão, não aqui. */
export async function atualizarDocumento(id: string, dados: DadosDocumento): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: doc } = await admin.from("fa_documentos").select("id, controlado").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle()
  if (!doc) return { erro: "Documento não encontrado." }
  if (doc.controlado !== true) {
    const titulo = (dados.documento ?? "").trim()
    if (!titulo) return { erro: "Informe o título do documento." }
    const { error } = await admin
      .from("fa_documentos")
      .update({ documento: titulo, modified_at: new Date().toISOString() })
      .eq("id", id)
      .eq("emp_proprietaria_id", emp)
    if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  }
  await definirCategorias(admin, id, dados.categoriaIds)
  return {}
}

/** Tira o documento comum de uso (nada é apagado) ou o devolve. */
export async function arquivarDocumento(
  id: string,
  arquivar: boolean,
  usuarioId: string,
  motivo: string | null = null
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos")
    .update(
      arquivar
        ? { situacao: "arquivado", baixa_em: new Date().toISOString(), baixa_por: usuarioId, baixa_motivo: motivo }
        : { situacao: "ativo", baixa_em: null, baixa_por: null, baixa_motivo: null }
    )
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("controlado", false)
    .eq("situacao", arquivar ? "ativo" : "arquivado")
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Documento não encontrado ou já alterado por outra pessoa." }
  await registrarEvento(id, arquivar ? "arquivado" : "restaurado", usuarioId, motivo)
  return {}
}

// ── Versões ──────────────────────────────────────────────────────────────────

export type DadosVersao = {
  nome: string | null
  /** Caminho já conferido (receberEnvio). */
  arquivo_url: string
  vigencia_inicio: string | null
  vigencia_termino: string | null
  sem_vigencia: boolean
}

/** Inclui a versão; o banco diz se ela já vale, se fica programada ou se entra como anterior. */
export async function criarVersaoDocumento(
  documentoId: string,
  dados: DadosVersao,
  usuarioId: string
): Promise<{ situacao?: SituacaoVersao; erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos_versao")
    .insert({
      nome: (dados.nome ?? "").trim() || null,
      arquivo_url: dados.arquivo_url,
      documento_id: documentoId,
      vigencia_inicio: dados.vigencia_inicio,
      vigencia_termino: dados.vigencia_termino,
      sem_vigencia: dados.sem_vigencia,
      elaborado_por: usuarioId,
      emp_proprietaria_id: await tenantAtual(),
    })
    .select("situacao")
    .single()
  if (error) return { erro: `Não foi possível salvar a versão: ${mensagemErro(error)}` }
  await registrarEvento(documentoId, "versao_incluida", usuarioId, (dados.nome ?? "").trim() || null)
  return { situacao: String(data.situacao) as SituacaoVersao }
}

/** Recusa mexer nas versões de um documento arquivado (a tela já não oferece). */
export async function recusaDoArquivado(documentoId: string): Promise<string | null> {
  const admin = await createAdminClient()
  const { data, error } = await admin.from("fa_documentos").select("situacao").eq("id", documentoId).maybeSingle()
  if (error) return mensagemErro(error)
  return data?.situacao === "ativo" ? null : "Este documento está fora de uso. Volte a usá-lo antes de mexer nas versões."
}

/** Faz a versão valer no lugar da vigente, ou a tira de uso sem apagar o arquivo. */
export async function mudarVersao(
  versaoId: string,
  acao: "valer" | "retirar",
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { error } = await admin.rpc(acao === "valer" ? "fa_documento_versao_vigente" : "fa_documento_versao_retirar", {
    p_emp: await tenantAtual(),
    p_versao: versaoId,
    p_usuario: usuarioId,
  })
  return error ? { erro: `Não foi possível salvar: ${mensagemErro(error)}` } : {}
}

// ── Quem vê ──────────────────────────────────────────────────────────────────

export async function definirExibicao(
  id: string,
  campo: "restrito" | "visivel_perfil" | "exige_ciencia",
  ligado: boolean,
  usuarioId: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("fa_documentos")
    .update({ [campo]: ligado })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
    .select("id")
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  if ((data ?? []).length === 0) return { erro: "Documento não encontrado." }
  const [aoLigar, aoDesligar] = {
    restrito: ["acesso_restrito", "acesso_aberto"],
    visivel_perfil: ["perfil_exibido", "perfil_oculto"],
    exige_ciencia: ["ciencia_exigida", "ciencia_dispensada"],
  }[campo]
  const evento = ligado ? aoLigar : aoDesligar
  await registrarEvento(id, evento, usuarioId)
  return {}
}

export type AcessoDocumento = { id: string; tipo: "pessoa" | "departamento"; nome: string }

export async function acessosDoDocumento(documentoId: string): Promise<AcessoDocumento[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [{ data, error }, { data: deptos }] = await Promise.all([
    admin
      .from("fa_documentos_acessos")
      .select("id, usuario_id, departamento_id")
      .eq("emp_proprietaria_id", emp)
      .eq("documento_id", documentoId)
      .limit(1000),
    admin.from("empresa_departamentos").select("id, departamento").eq("emp_proprietaria_id", emp),
  ])
  if (error) throw error
  const nomes = await nomesDosUsuarios((data ?? []).map((a) => String(a.usuario_id ?? "")))
  const nomeDepto = new Map((deptos ?? []).map((d) => [String(d.id), texto(d.departamento) ?? "(sem nome)"]))
  return (data ?? [])
    .map((a) => ({
      id: String(a.id),
      tipo: a.usuario_id ? ("pessoa" as const) : ("departamento" as const),
      nome: a.usuario_id ? (nomes.get(String(a.usuario_id)) ?? "(sem nome)") : (nomeDepto.get(String(a.departamento_id)) ?? "(sem nome)"),
    }))
    .sort((a, b) => a.tipo.localeCompare(b.tipo) || a.nome.localeCompare(b.nome, "pt-BR"))
}

/** `alvo`: "u:<id>" (pessoa) ou "d:<id>" (departamento). */
export async function incluirAcesso(documentoId: string, alvo: string, usuarioId: string): Promise<{ erro?: string }> {
  const [tipo, id] = [alvo.slice(0, 1), alvo.slice(2)]
  if (!UUID.test(id) || (tipo !== "u" && tipo !== "d")) return { erro: "Escolha a pessoa ou o departamento." }
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const { data: existe } = await (tipo === "u"
    ? admin.from("usuarios").select("id, nome:nome_completo").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle()
    : admin.from("empresa_departamentos").select("id, nome:departamento").eq("id", id).eq("emp_proprietaria_id", emp).maybeSingle())
  if (!existe) return { erro: "Pessoa ou departamento não encontrado." }
  const { error } = await admin.from("fa_documentos_acessos").insert({
    documento_id: documentoId,
    [tipo === "u" ? "usuario_id" : "departamento_id"]: id,
    criado_por: usuarioId,
    emp_proprietaria_id: emp,
  })
  if (error) return { erro: error.code === "23505" ? "Esse acesso já está liberado." : `Não foi possível salvar: ${mensagemErro(error)}` }
  await registrarEvento(documentoId, "acesso_incluido", usuarioId, texto(existe.nome))
  return {}
}

export async function retirarAcesso(documentoId: string, acessoId: string, usuarioId: string): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const antes = (await acessosDoDocumento(documentoId)).find((a) => a.id === acessoId)
  if (!antes) return { erro: "Acesso não encontrado." }
  const { error } = await admin
    .from("fa_documentos_acessos")
    .delete()
    .eq("id", acessoId)
    .eq("documento_id", documentoId)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  await registrarEvento(documentoId, "acesso_retirado", usuarioId, antes.nome)
  return {}
}

// ── Meu perfil ───────────────────────────────────────────────────────────────

export type DocumentoDoPerfil = {
  id: string
  versaoId: string
  documento: string
  codigo: string | null
  tipo: string | null
  revisao: number | null
  vigenteDesde: string | null
  controlado: boolean
}

/**
 * O que a pessoa consulta em Meu perfil › Documentos: o vigente liberado para
 * todos e o restrito em que ela está na lista. Não exige permissão da área.
 */
export async function documentosParaMeuPerfil(usuarioId: string): Promise<DocumentoDoPerfil[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [docs, autorizados] = await Promise.all([
    lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos")
        .select("id, documento, codigo, tipo, controlado, restrito, visivel_perfil")
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", "ativo")
        .or("visivel_perfil.eq.true,restrito.eq.true")
        .order("documento")
        .order("id")
        .range(de, ate)
    ),
    documentosAutorizados(usuarioId),
  ])
  const meus = docs.filter((d) => (d.restrito === true ? autorizados.has(String(d.id)) : true))
  const vigentes = await lerEmLotesPorIds<Linha>(meus.map((d) => String(d.id)), (f, de, ate) =>
    admin
      .from("fa_documentos_versao")
      .select("id, documento_id, revisao, vigente_desde, vigencia_inicio, created_at")
      .eq("situacao", "vigente")
      .in("documento_id", f)
      .order("id")
      .range(de, ate)
  )
  const porDoc = new Map(vigentes.map((v) => [String(v.documento_id), v]))
  return meus.flatMap((d) => {
    const v = porDoc.get(String(d.id))
    if (!v) return []
    return [
      {
        id: String(d.id),
        versaoId: String(v.id),
        documento: texto(d.documento) ?? "(sem nome)",
        codigo: texto(d.codigo),
        tipo: texto(d.tipo),
        revisao: typeof v.revisao === "number" ? v.revisao : null,
        vigenteDesde: valeDesde(texto(v.vigencia_inicio), texto(v.vigente_desde) ?? texto(v.created_at), hojeSP()),
        controlado: d.controlado === true,
      },
    ]
  })
}

// ── Categorias (CRUD) ────────────────────────────────────────────────────────

export type CategoriaDocumento = {
  id: string
  nome: string | null
  guarda: Guarda
  usos: number
}

const colunasDaGuarda = (g: Guarda) => ({ guarda: g?.tipo ?? null, guarda_meses: g?.tipo === "prazo" ? g.meses : null })

/** Categorias do tenant com a contagem de documentos que as usam. */
export async function listarCategoriasDocumentosComUso(): Promise<
  CategoriaDocumento[]
> {
  const admin = await createAdminClient()
  const empId = await tenantAtual()
  const catRes = await admin
    .from("fa_documentos_categorias")
    .select("id, nome, guarda, guarda_meses")
    .eq("emp_proprietaria_id", empId)
    .order("nome", { ascending: true })
  // Uso de cada categoria contado no banco (ler a junção inteira parava no
  // teto de 1.000 linhas do PostgREST).
  const usos = new Map<string, number>()
  const contagens = await Promise.all(
    (catRes.data ?? []).map((c) =>
      admin
        .from("fa_documentos_categorias_junction")
        .select("categoria_id", { count: "exact", head: true })
        .eq("categoria_id", c.id as string)
    )
  )
  contagens.forEach(({ count }, k) => usos.set((catRes.data ?? [])[k].id as string, count ?? 0))
  return (catRes.data ?? []).map((c) => ({
    id: c.id as string,
    nome: texto(c.nome),
    guarda: c.guarda === "permanente" ? { tipo: "permanente" } : c.guarda === "prazo" ? { tipo: "prazo", meses: Number(c.guarda_meses) } : null,
    usos: usos.get(c.id as string) ?? 0,
  }))
}

export async function criarCategoriaDocumento(
  nome: string,
  guarda: Guarda = null
): Promise<{ erro?: string }> {
  const limpo = nome.trim()
  if (!limpo) return { erro: "Informe o nome da categoria." }
  const admin = await createAdminClient()
  const { error } = await admin.from("fa_documentos_categorias").insert({
    nome: limpo,
    ...colunasDaGuarda(guarda),
    emp_proprietaria_id: await tenantAtual(),
  })
  if (error) return { erro: `Não foi possível criar: ${mensagemErro(error)}` }
  return {}
}

export async function atualizarCategoriaDocumento(
  id: string,
  nome: string,
  guarda: Guarda
): Promise<{ erro?: string }> {
  const limpo = nome.trim()
  if (!limpo) return { erro: "Informe o nome da categoria." }
  const admin = await createAdminClient()
  const { error } = await admin
    .from("fa_documentos_categorias")
    .update({ nome: limpo, ...colunasDaGuarda(guarda), modified_at: new Date().toISOString() })
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível salvar: ${mensagemErro(error)}` }
  return {}
}

export async function excluirCategoriaDocumento(
  id: string
): Promise<{ erro?: string }> {
  const admin = await createAdminClient()
  const { count } = await admin
    .from("fa_documentos_categorias_junction")
    .select("categoria_id", { count: "exact", head: true })
    .eq("categoria_id", id)
  if ((count ?? 0) > 0) {
    return {
      erro: `Categoria em uso por ${count} documento(s) — remova o vínculo antes de excluir.`,
    }
  }
  const { error } = await admin
    .from("fa_documentos_categorias")
    .delete()
    .eq("id", id)
    .eq("emp_proprietaria_id", await tenantAtual())
  if (error) return { erro: `Não foi possível excluir: ${mensagemErro(error)}` }
  return {}
}

// ── Procedimentos (documento ligado a tarefas) ───────────────────────────────

/**
 * Documentos que podem ser o procedimento de uma tarefa: em uso, com versão
 * vigente e sem acesso restrito (o título de um restrito não aparece aqui).
 */
export async function opcoesDeProcedimento(): Promise<{ id: string; nome: string }[]> {
  const admin = await createAdminClient()
  const emp = await tenantAtual()
  const [docs, vigentes] = await Promise.all([
    lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos")
        .select("id, documento, codigo")
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", "ativo")
        .eq("restrito", false)
        .order("documento")
        .order("id")
        .range(de, ate)
    ),
    lerEmLotes<Linha>((de, ate) =>
      admin
        .from("fa_documentos_versao")
        .select("id, documento_id")
        .eq("emp_proprietaria_id", emp)
        .eq("situacao", "vigente")
        .order("id")
        .range(de, ate)
    ),
  ])
  const comVigente = new Set(vigentes.map((v) => String(v.documento_id)))
  return docs
    .filter((d) => comVigente.has(String(d.id)))
    .map((d) => ({
      id: String(d.id),
      nome: [texto(d.codigo), texto(d.documento) ?? "(documento sem título)"].filter(Boolean).join(" · "),
    }))
}

export type TarefaDoProcedimento = { id: string; titulo: string | null; concluido: boolean; prazo: string | null }

/** Tarefas que seguem o procedimento (página do documento), abertas primeiro. */
export async function tarefasDoProcedimento(documentoId: string): Promise<TarefaDoProcedimento[]> {
  const admin = await createAdminClient()
  const { data, error } = await admin
    .from("demandas_check_tarefas")
    .select("id, titulo, concluido, data_prazo_entrega")
    .eq("emp_proprietaria_id", await tenantAtual())
    .eq("procedimento_id", documentoId)
    .order("concluido", { ascending: true })
    .order("data_prazo_entrega", { ascending: true, nullsFirst: false })
    .limit(200)
  if (error) return []
  return (data ?? []).map((t) => ({
    id: String(t.id),
    titulo: texto(t.titulo),
    concluido: t.concluido === true,
    prazo: texto(t.data_prazo_entrega),
  }))
}
