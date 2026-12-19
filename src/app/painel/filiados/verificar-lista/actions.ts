"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"

import { requirePermissao } from "@/lib/auth"
import {
  apagarVerificacao,
  criarEnvioVerificacao,
  iniciarVerificacao,
  MAX_ARQUIVO_LISTA,
  processarVerificacao,
} from "@/lib/db/filiacao-verificacao-lista"

/** Verificar filiação por lista — quem pode abrir os cadastros de filiados. */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const BASE = "/painel/filiados/verificar-lista"

const exigir = () => requirePermissao("filiacao_filiados", ["filiacao_gestao", "filiacao_receitas"])

/** 1º passo: URL assinada para o navegador subir o arquivo direto ao armazenamento. */
export async function prepararEnvioVerificacaoAction(
  nomeArquivo: string,
  tamanho: number
): Promise<{ caminho?: string; token?: string; erro?: string }> {
  await exigir()
  if (!(tamanho > 0)) return { erro: "Escolha o arquivo da lista." }
  if (tamanho > MAX_ARQUIVO_LISTA) return { erro: "Arquivo grande demais — até 25 MB. Divida a lista." }
  return criarEnvioVerificacao(nomeArquivo)
}

/** 2º passo: cria a verificação e agenda a leitura para depois da resposta. */
export async function iniciarVerificacaoAction(entrada: { caminho: string; arquivo: string }): Promise<{ erro?: string }> {
  const sessao = await exigir()
  const { id, erro } = await iniciarVerificacao({
    caminho: entrada.caminho,
    arquivo: entrada.arquivo,
    usuario: { id: sessao.usuario.id, nome: sessao.usuario.nome_completo ?? sessao.usuario.email ?? null },
  })
  if (erro || !id) return { erro: erro ?? "Falha ao registrar a lista." }
  // Roda até o maxDuration da página (300 s), depois da resposta.
  after(() => processarVerificacao(id))
  revalidatePath(BASE)
  redirect(`${BASE}/${id}`)
}

export async function apagarVerificacaoAction(formData: FormData): Promise<void> {
  await exigir()
  const id = String(formData.get("id") ?? "")
  if (UUID.test(id)) await apagarVerificacao(id)
  revalidatePath(BASE)
  redirect(BASE)
}
