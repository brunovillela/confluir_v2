/**
 * Voltar à listagem no ponto em que se clicou: o link de Editar leva o
 * endereço da lista (com filtros e página) e a âncora da linha; depois de
 * salvar ou excluir, o sistema devolve a pessoa para lá. Funções puras.
 */

/** Parâmetros de aviso que não fazem parte da lista e não devem voltar. */
const AVISOS = new Set(["salvo", "excluida", "excluido", "agendamento", "voltar"])

/** Endereço atual da lista, a partir do caminho e dos parâmetros da página. */
export function enderecoDaLista(
  caminho: string,
  params: Record<string, string | string[] | undefined>
): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (AVISOS.has(k) || v === undefined) continue
    for (const x of Array.isArray(v) ? v : [v]) if (x !== "") q.append(k, x)
  }
  const s = q.toString()
  return s ? `${caminho}?${s}` : caminho
}

/** Âncora de uma linha da lista (o `id` do elemento). */
export const ancoraDaLinha = (id: string) => `reg-${id}`

/** Link para a página de edição, levando o caminho de volta até a linha. */
export function linkComVoltar(destino: string, lista: string, linhaId: string): string {
  const voltar = `${lista}#${ancoraDaLinha(linhaId)}`
  return `${destino}${destino.includes("?") ? "&" : "?"}voltar=${encodeURIComponent(voltar)}`
}

/**
 * Caminho de volta aceito: interno e dentro do prefixo esperado (nada de
 * "//outro-site" nem de outra área). Inválido → o padrão.
 */
export function voltarSeguro(valor: unknown, prefixo: string, padrao: string): string {
  const v = typeof valor === "string" ? valor : ""
  if (!v.startsWith(prefixo) || v.startsWith("//") || v.includes("\\") || v.includes("..")) return padrao
  const resto = v.slice(prefixo.length)
  if (resto && !/^[?#/]/.test(resto)) return padrao
  return v
}

/** Acrescenta um parâmetro antes da âncora (`?salvo=1#reg-…`). */
export function comParametro(url: string, chave: string, valor = "1"): string {
  const i = url.indexOf("#")
  const base = i < 0 ? url : url.slice(0, i)
  const ancora = i < 0 ? "" : url.slice(i)
  return `${base}${base.includes("?") ? "&" : "?"}${chave}=${encodeURIComponent(valor)}${ancora}`
}

/** Sem a âncora — para voltar à lista depois de excluir a linha. */
export const semAncora = (url: string) => url.split("#")[0]
