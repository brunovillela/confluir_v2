"use server"

import { revalidatePath } from "next/cache"

import { requirePermissao } from "@/lib/auth"
import { areaDaFila, areaPorId, type AreaCaixa } from "@/lib/caixa-filas"
import { usuariosComPermissao } from "@/lib/db/avisos"
import { definirResponsaveis } from "@/lib/db/caixa-responsaveis"

/**
 * Gestão → Quem cuida de quê: só a administração (quem gerencia usuários e
 * permissões, ou a gestão do sistema) nomeia os responsáveis das filas da
 * Caixa de entrada. Só entra quem tem acesso à área.
 */
export async function salvarResponsaveisAction(alvo: string, usuarioIds: string[]): Promise<{ erro?: string }> {
  const sessao = await requirePermissao("permissoes", ["gestao_sistema"])
  const [tipo, id] = alvo.split(":")
  const area: AreaCaixa | null = tipo === "area" ? areaPorId(id ?? "") : tipo === "fila" ? areaDaFila(id ?? "") : null
  if (!area) return { erro: "Área ou fila desconhecida — recarregue a página." }
  const [chave, ...alternativas] = area.acesso
  const comAcesso = new Set((await usuariosComPermissao(chave ?? null, alternativas)).map((u) => u.id))
  const ids = [...new Set(usuarioIds)]
  if (ids.some((u) => !comAcesso.has(u))) {
    return { erro: "Alguém da lista não tem mais acesso a esta área — recarregue a página." }
  }
  const r = await definirResponsaveis(alvo, ids, String(sessao.usuario.id))
  if (!r.erro) revalidatePath("/painel", "layout")
  return r
}
