"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { criarLote, incluirItem, registrarArquivo, retirarItem, type DadosDoItem, type ItemDoLote } from "@/lib/db/documentos-lote"
import { dataValida } from "@/lib/documentos-guarda"

const BASE = "/painel/ferramentas/documentos"

async function quem(): Promise<string> {
  return String((await requirePermissao("ferramentas_documentos_edicao")).usuario.id)
}

export async function criarLoteAction(comIA: boolean): Promise<{ id?: string; erro?: string }> {
  return criarLote(await quem(), comIA === true)
}

export async function registrarArquivoAction(loteId: string, nome: string, caminho: string): Promise<{ erro?: string }> {
  return registrarArquivo(String(loteId), String(nome), String(caminho), await quem())
}

export async function incluirItemAction(itemId: string, dados: DadosDoItem): Promise<{ item?: ItemDoLote; erro?: string }> {
  const usuarioId = await quem()
  const inicio = dados.inicio ? dataValida(dados.inicio) : null
  const termino = dados.termino && !dados.semVigencia ? dataValida(dados.termino) : null
  if ((dados.inicio && !inicio) || (dados.termino && !dados.semVigencia && !termino)) return { erro: "Confira as datas da vigência." }
  if (inicio && termino && termino < inicio) return { erro: "O término da vigência é anterior ao início." }
  const r = await incluirItem(
    String(itemId),
    {
      destinoId: dados.destinoId ? String(dados.destinoId) : null,
      titulo: String(dados.titulo ?? "").trim(),
      categoriaIds: Array.isArray(dados.categoriaIds) ? dados.categoriaIds.map(String) : [],
      inicio,
      termino,
      semVigencia: dados.semVigencia === true,
    },
    usuarioId
  )
  if (r.item?.documentoId) {
    revalidatePath(BASE)
    revalidatePath(`${BASE}/${r.item.documentoId}`)
    revalidatePath("/painel/perfil/documentos")
  }
  return r
}

export async function retirarItemAction(itemId: string): Promise<{ item?: ItemDoLote; erro?: string }> {
  return retirarItem(String(itemId), await quem())
}
