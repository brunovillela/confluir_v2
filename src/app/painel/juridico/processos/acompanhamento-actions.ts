"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import type { EstadoForm } from "@/lib/contas"
import {
  buscarPublicacoesAgora,
  concluirEvento,
  criarEvento,
  excluirDocumento,
  excluirEvento,
  explicarPublicacao,
  guardarDocumento,
} from "@/lib/db/juridico-acompanhamento"
import { tipoEventoValido } from "@/lib/juridico-constantes"

const CHAVES: [string, string[]] = ["juridico_geral", ["juridico_gestao", "juridico_homologacoes"]]
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const TIPOS_ARQUIVO = ["application/pdf", "image/jpeg", "image/png", "image/webp"]

const texto = (fd: FormData, campo: string) => String(fd.get(campo) ?? "").trim()

function revalidar(processoId: string) {
  revalidatePath("/painel/juridico/processos")
  if (UUID.test(processoId)) revalidatePath(`/painel/juridico/processos/${processoId}`)
}

export async function buscarPublicacoesAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao(...CHAVES)
  const id = texto(fd, "processo_id")
  if (!UUID.test(id)) return { erro: "Processo inválido." }
  const { novas, erro } = await buscarPublicacoesAgora(id)
  revalidar(id)
  if (erro) return { erro }
  return { ok: novas === 0 ? "Nenhuma publicação nova." : novas === 1 ? "1 publicação nova." : `${novas} publicações novas.` }
}

export async function explicarPublicacaoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = texto(fd, "publicacao_id")
  if (!UUID.test(id)) return { erro: "Publicação inválida." }
  const { processoId, erro } = await explicarPublicacao(id, sessao.usuario.id)
  if (erro) return { erro }
  if (processoId) revalidar(processoId)
  return {}
}

export async function criarEventoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const processoId = texto(fd, "processo_id")
  if (!UUID.test(processoId)) return { erro: "Processo inválido." }
  const tipo = texto(fd, "tipo")
  if (!tipoEventoValido(tipo)) return { erro: "Escolha o tipo do registro." }
  const data = texto(fd, "data")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return { erro: "Informe a data." }
  const titulo = texto(fd, "titulo")
  if (!titulo) return { erro: "Diga em poucas palavras do que se trata." }
  const hora = texto(fd, "hora")
  const publicacaoId = texto(fd, "publicacao_id")
  const { erro } = await criarEvento(
    {
      processo_id: processoId,
      publicacao_id: UUID.test(publicacaoId) ? publicacaoId : null,
      tipo,
      data,
      hora: /^\d{2}:\d{2}$/.test(hora) ? hora : null,
      titulo: titulo.slice(0, 200),
      descricao: texto(fd, "descricao") || null,
      local: texto(fd, "local") || null,
    },
    sessao.usuario.id
  )
  if (erro) return { erro }
  revalidar(processoId)
  return { ok: "Registro incluído na linha do tempo." }
}

export async function mudarEventoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const id = texto(fd, "evento_id")
  if (!UUID.test(id)) return { erro: "Registro inválido." }
  const acao = texto(fd, "acao")
  const { erro } =
    acao === "excluir"
      ? await excluirEvento(id)
      : acao === "concluir" || acao === "reabrir"
        ? await concluirEvento(id, acao === "concluir", sessao.usuario.id)
        : { erro: "Ação inválida." }
  if (erro) return { erro }
  revalidar(texto(fd, "processo_id"))
  return {}
}

export async function guardarDocumentoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  const sessao = await requirePermissao(...CHAVES)
  const processoId = texto(fd, "processo_id")
  if (!UUID.test(processoId)) return { erro: "Processo inválido." }
  const arquivo = fd.get("arquivo")
  if (!(arquivo instanceof File) || arquivo.size === 0) return { erro: "Escolha o arquivo." }
  if (!TIPOS_ARQUIVO.includes(arquivo.type)) return { erro: "Envie um PDF ou uma imagem." }
  const nome = texto(fd, "nome") || arquivo.name
  const { erro } = await guardarDocumento(processoId, nome.slice(0, 200), arquivo, sessao.usuario.id)
  if (erro) return { erro }
  revalidar(processoId)
  return { ok: "Documento guardado." }
}

export async function excluirDocumentoAction(_prev: EstadoForm, fd: FormData): Promise<EstadoForm> {
  await requirePermissao(...CHAVES)
  const id = texto(fd, "documento_id")
  if (!UUID.test(id)) return { erro: "Documento inválido." }
  const { erro } = await excluirDocumento(id)
  if (erro) return { erro }
  revalidar(texto(fd, "processo_id"))
  return {}
}
