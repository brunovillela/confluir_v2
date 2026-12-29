"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { requirePermissao } from "@/lib/auth"
import { podeAcessar } from "@/lib/permissoes"
import { type EstadoForm } from "@/lib/contas"
import {
  arquivarDocumento,
  atualizarCategoriaDocumento,
  atualizarDocumento,
  criarCategoriaDocumento,
  criarDocumento,
  criarVersaoDocumento,
  definirExibicao,
  excluirCategoriaDocumento,
  incluirAcesso,
  mudarVersao,
  prepararEnvio,
  receberEnvio,
  recusaDoArquivado,
  retirarAcesso,
} from "@/lib/db/documentos"
import { acessoAoDocumento, versaoDoDocumento } from "@/lib/db/documentos-acesso"
import { cobrarLeitura, pedirLeiturasDaTela } from "@/lib/db/documentos-leitura-avisos"
import { alcanceDe } from "@/lib/db/documentos-base"
import type { AlcanceDasFontes } from "@/lib/documentos-base"
import { acompanharTreinamento, treinamentoDaEspecificacao } from "@/lib/db/documentos-especificacao"
import { lerGuarda } from "@/lib/documentos-guarda"
import { conferirFonte } from "@/lib/db/documentos-fontes"
import { sugerirParte, type SugestaoDaParte } from "@/lib/db/documentos-assistente"
import {
  abrirRevisao,
  atualizarPelasRegras,
  confirmarNumero,
  controleAtivo,
  criarControlado,
  descartarRascunho,
  enviarParaAprovacao,
  recusaDeEditar,
  retirarDaAprovacao,
  salvarCabecalho,
  salvarParte,
} from "@/lib/db/documentos-controlados"

/** Criar e editar documentos e versões. */
const EDICAO = "ferramentas_documentos_edicao"
/** Categorias, quem vê e arquivamento. */
const GESTAO = "ferramentas_documentos_gestao"

const BASE = "/painel/ferramentas/documentos"

function texto(formData: FormData, campo: string): string {
  return String(formData.get(campo) ?? "").trim()
}

function ouNull(v: string): string | null {
  return v || null
}

function revalidar(id?: string) {
  revalidatePath(BASE)
  revalidatePath(`${BASE}/categorias`)
  revalidatePath(`${BASE}/guarda`)
  revalidatePath("/painel/perfil/documentos")
  if (id) {
    revalidatePath(`${BASE}/${id}`)
    revalidatePath(`${BASE}/${id}/rascunho`)
  }
}

/** Quem edita, no documento que pode abrir (o restrito recusa até quem edita a área). */
async function editorDo(
  formData: FormData
): Promise<{ usuarioId: string; id: string; gestao: boolean; alcance: AlcanceDasFontes; erro?: string }> {
  const sessao = await requirePermissao(EDICAO, [GESTAO])
  const usuarioId = String(sessao.usuario.id)
  const gestao = podeAcessar(sessao.permissoes, GESTAO)
  const alcance = alcanceDe(sessao.permissoes)
  const id = texto(formData, "documento_id")
  const { abre } = await acessoAoDocumento(usuarioId, id)
  if (!abre) return { usuarioId, id, gestao, alcance, erro: "Documento não encontrado ou de acesso restrito." }
  const recusa = await recusaDeEditar(id, usuarioId, { edita: podeAcessar(sessao.permissoes, EDICAO), gestao })
  if (recusa) return { usuarioId, id, gestao, alcance, erro: recusa }
  const versaoId = texto(formData, "versao_id")
  if (versaoId && !(await versaoDoDocumento(versaoId, id))) return { usuarioId, id, gestao, alcance, erro: "Versão não encontrada." }
  return { usuarioId, id, gestao, alcance }
}

async function gestorDo(formData: FormData): Promise<{ usuarioId: string; id: string; erro?: string }> {
  const sessao = await requirePermissao(GESTAO)
  const usuarioId = String(sessao.usuario.id)
  const id = texto(formData, "documento_id")
  const { existe } = await acessoAoDocumento(usuarioId, id)
  return existe ? { usuarioId, id } : { usuarioId, id, erro: "Documento não encontrado." }
}

const DATA = /^\d{4}-\d{2}-\d{2}$/

function vigencia(formData: FormData): { erro: string } | { vigencia_inicio: string | null; vigencia_termino: string | null; sem_vigencia: boolean } {
  const sem = texto(formData, "sem_vigencia") === "on"
  const inicio = ouNull(texto(formData, "vigencia_inicio"))
  const termino = sem ? null : ouNull(texto(formData, "vigencia_termino"))
  if ((inicio && !DATA.test(inicio)) || (termino && !DATA.test(termino))) return { erro: "Confira as datas da vigência." }
  if (inicio && termino && termino < inicio) return { erro: "O término da vigência é anterior ao início." }
  return { vigencia_inicio: inicio, vigencia_termino: termino, sem_vigencia: sem }
}

// ── Documento ────────────────────────────────────────────────────────────────

export async function prepararEnvioAction(): Promise<{ caminho?: string; token?: string; erro?: string }> {
  await requirePermissao(EDICAO, [GESTAO])
  return prepararEnvio()
}

export async function criarDocumentoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(EDICAO)
  const usuarioId = String(sessao.usuario.id)
  const v = vigencia(formData)
  if ("erro" in v) return v
  const { id, erro } = await criarDocumento(
    { documento: ouNull(texto(formData, "documento")), categoriaIds: formData.getAll("categoria_id").map(String) },
    usuarioId
  )
  if (erro || !id) return { erro: erro ?? "Não foi possível criar o documento." }

  // A primeira versão é opcional: só grava se um PDF foi enviado.
  const envio = texto(formData, "caminho")
  let destino = `${BASE}/${id}?salvo=1`
  if (envio) {
    const { caminho } = await receberEnvio(envio, id)
    const r = caminho
      ? await criarVersaoDocumento(id, { nome: ouNull(texto(formData, "versao_nome")), arquivo_url: caminho, ...v }, usuarioId)
      : { erro: "sem arquivo" }
    // O documento já existe: a página dele avisa que falta o arquivo.
    if (r.erro) destino = `${BASE}/${id}?erroArquivo=1`
  }
  revalidar(id)
  redirect(destino)
}

export async function atualizarDocumentoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await atualizarDocumento(id, {
    documento: ouNull(texto(formData, "documento")),
    categoriaIds: formData.getAll("categoria_id").map(String),
  })
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}?salvo=1`)
}

export async function arquivarDocumentoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  const arquivar = texto(formData, "arquivar") === "1"
  const { erro } = await arquivarDocumento(id, arquivar, usuarioId, ouNull(texto(formData, "motivo")))
  if (erro) return { erro }
  revalidar(id)
  return { ok: arquivar ? "Documento arquivado." : "Documento de volta ao uso." }
}

// ── Versão ───────────────────────────────────────────────────────────────────

export async function criarVersaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const fora = await recusaDoArquivado(id)
  if (fora) return { erro: fora }
  const envio = texto(formData, "caminho")
  if (!envio) return { erro: "Escolha o PDF da nova versão." }
  const v = vigencia(formData)
  if ("erro" in v) return v
  const { caminho, erro: erroUp } = await receberEnvio(envio, id)
  if (erroUp || !caminho) return { erro: erroUp ?? "Não foi possível receber o arquivo." }
  const { erro, situacao } = await criarVersaoDocumento(
    id,
    { nome: ouNull(texto(formData, "versao_nome")), arquivo_url: caminho, ...v },
    usuarioId
  )
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}?versao=${situacao}`)
}

export async function mudarVersaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const fora = await recusaDoArquivado(id)
  if (fora) return { erro: fora }
  const acao = texto(formData, "acao") === "valer" ? "valer" : "retirar"
  const { erro } = await mudarVersao(texto(formData, "versao_id"), acao, usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: acao === "valer" ? "Esta versão passou a valer." : "Versão fora de uso." }
}

// ── Quem vê ──────────────────────────────────────────────────────────────────

export async function definirExibicaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  const pedido = texto(formData, "campo")
  const campo = pedido === "restrito" || pedido === "exige_ciencia" ? pedido : "visivel_perfil"
  const { erro } = await definirExibicao(id, campo, texto(formData, "ligado") === "1", usuarioId)
  if (erro) return { erro }
  // Pedir a confirmação ou abrir o documento a mais gente cria leitura pendente.
  await pedirLeiturasDaTela(id)
  revalidar(id)
  return { ok: "Salvo." }
}

/** Cobra quem ainda não confirmou a leitura (uma vez por dia por pessoa). */
export async function cobrarLeituraAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  if (!(await acessoAoDocumento(usuarioId, id)).abre) return { erro: "Documento não encontrado ou de acesso restrito." }
  const { quantos, erro } = await cobrarLeitura(id, usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: quantos === 1 ? "1 pessoa cobrada." : `${quantos} pessoas cobradas.` }
}

export async function incluirAcessoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await incluirAcesso(id, texto(formData, "alvo"), usuarioId)
  if (erro) return { erro }
  await pedirLeiturasDaTela(id)
  revalidar(id)
  return { ok: "Acesso liberado." }
}

export async function retirarAcessoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await retirarAcesso(id, texto(formData, "acesso_id"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Acesso retirado." }
}

// ── Controlados ──────────────────────────────────────────────────────────────

export async function criarControladoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(EDICAO)
  if (!(await controleAtivo())) return { erro: "Os documentos controlados não estão ativos nesta entidade." }
  const { id, erro } = await criarControlado(
    {
      titulo: texto(formData, "titulo"),
      tipo: texto(formData, "tipo"),
      restrito: texto(formData, "restrito") === "on",
      departamentos: formData.getAll("departamento_id").map(String),
      gestao: podeAcessar(sessao.permissoes, GESTAO),
    },
    String(sessao.usuario.id)
  )
  if (erro || !id) return { erro: erro ?? "Não foi possível criar o documento." }
  revalidar(id)
  redirect(`${BASE}/${id}/rascunho`)
}

export async function abrirRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, gestao, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await abrirRevisao(id, texto(formData, "motivo"), usuarioId, gestao)
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}/rascunho`)
}

export async function atualizarPelasRegrasAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, gestao, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await atualizarPelasRegras(id, usuarioId, gestao)
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Rascunho atualizado." }
}

export async function confirmarNumeroAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await gestorDo(formData)
  if (recusa) return { erro: recusa }
  const { codigo, erro } = await confirmarNumero(id, texto(formData, "versao_id"), texto(formData, "numero"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: `Número confirmado: ${codigo}.` }
}

export async function salvarCabecalhoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, gestao, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await salvarCabecalho(
    id,
    texto(formData, "versao_id"),
    {
      titulo: texto(formData, "titulo"),
      numero: texto(formData, "numero"),
      motivo: texto(formData, "motivo"),
      departamentos: formData.getAll("departamento_id").map(String),
      gestao,
    },
    usuarioId
  )
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Identificação salva." }
}

export async function salvarParteAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, alcance, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await salvarParte(
    id,
    texto(formData, "versao_id"),
    texto(formData, "chave"),
    {
      texto: String(formData.get("texto") ?? ""),
      omitida: texto(formData, "omitida") === "on",
      carimbo: texto(formData, "carimbo"),
      porIA: texto(formData, "por_ia") === "1",
      manter: formData.getAll("citacao").map(String),
      fontes: formData.getAll("fonte").map(String),
      leis: formData.getAll("lei").map(String),
      alcance,
    },
    usuarioId
  )
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Parte salva." }
}

/** Texto sugerido para uma parte. Não grava: a pessoa decide se usa. */
export async function sugerirParteAction(dados: {
  documentoId: string
  versaoId: string
  chave: string
  pedido: string
  rascunho: string
}): Promise<{ sugestao?: SugestaoDaParte; erro?: string }> {
  const campos = new FormData()
  campos.set("documento_id", String(dados.documentoId))
  campos.set("versao_id", String(dados.versaoId))
  const { usuarioId, alcance, erro: recusa } = await editorDo(campos)
  if (recusa) return { erro: recusa }
  if (!dados.versaoId) return { erro: "Versão não encontrada." }
  return sugerirParte({
    versaoId: String(dados.versaoId),
    chave: String(dados.chave),
    pedido: String(dados.pedido ?? ""),
    rascunho: String(dados.rascunho ?? "").slice(0, 50_000),
    alcance,
    usuarioId,
  })
}

/** Leva o cadastro do treinamento à especificação (rascunho ou revisão nova). */
export async function acompanharTreinamentoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const treinamento = await treinamentoDaEspecificacao(id)
  if (!treinamento) return { erro: "Treinamento não encontrado." }
  const { erro } = await acompanharTreinamento(treinamento.id, usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Documento atualizado." }
}

/** A fonte mudou, mas o texto do documento continua valendo. */
export async function conferirFonteAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await conferirFonte(id, texto(formData, "trecho"), texto(formData, "estado"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  return { ok: "Fonte conferida." }
}

export async function enviarRevisaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await enviarParaAprovacao(texto(formData, "versao_id"), texto(formData, "hash"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}?enviado=1`)
}

export async function retirarDaAprovacaoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await retirarDaAprovacao(texto(formData, "versao_id"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}/rascunho`)
}

export async function descartarRascunhoAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const { id, usuarioId, erro: recusa } = await editorDo(formData)
  if (recusa) return { erro: recusa }
  const { erro } = await descartarRascunho(texto(formData, "versao_id"), texto(formData, "motivo"), usuarioId)
  if (erro) return { erro }
  revalidar(id)
  redirect(`${BASE}/${id}?salvo=1`)
}

// ── Categorias ───────────────────────────────────────────────────────────────

export async function criarCategoriaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao(GESTAO)
  const g = lerGuarda(texto(formData, "guarda"), texto(formData, "guarda_numero"), texto(formData, "guarda_unidade"))
  if ("erro" in g) return g
  const { erro } = await criarCategoriaDocumento(texto(formData, "nome"), g.guarda)
  if (erro) return { erro }
  revalidar()
  return { ok: "Categoria criada." }
}

export async function atualizarCategoriaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao(GESTAO)
  const id = texto(formData, "categoria_id")
  if (!id) return { erro: "Categoria inválida." }
  const g = lerGuarda(texto(formData, "guarda"), texto(formData, "guarda_numero"), texto(formData, "guarda_unidade"))
  if ("erro" in g) return g
  const { erro } = await atualizarCategoriaDocumento(id, texto(formData, "nome"), g.guarda)
  if (erro) return { erro }
  revalidar()
  return { ok: "Categoria atualizada." }
}

export async function excluirCategoriaAction(_prev: EstadoForm, formData: FormData): Promise<EstadoForm> {
  await requirePermissao(GESTAO)
  const id = texto(formData, "categoria_id")
  if (!id) return { erro: "Categoria inválida." }
  const { erro } = await excluirCategoriaDocumento(id)
  if (erro) return { erro }
  revalidar()
  return { ok: "Categoria excluída." }
}
