/**
 * "Ler o artigo" do Pergunte à IA flutuante: a IA termina a resposta com uma
 * linha `FONTES: <endereços>`; aqui ela sai do texto e só vira link o endereço
 * que existe no índice do manual de quem perguntou (a IA pode inventar).
 *
 * Função pura, testada em tests/unidade/ajuda-fontes.spec.ts.
 */

export type FonteAjuda = { href: string; titulo: string }

/** Máximo de artigos mostrados numa resposta (o painel é estreito). */
const MAX_FONTES = 3

export const INSTRUCAO_FONTES = `- Na ÚLTIMA linha, escreva "FONTES:" seguido dos endereços (/painel/ajuda/…) dos artigos de onde saiu a resposta, separados por vírgula, no máximo ${MAX_FONTES}. Se nenhum artigo serviu, escreva "FONTES: nenhuma". Não escreva endereços no resto da resposta.`

export function separarFontes(
  resposta: string,
  indice: FonteAjuda[]
): { texto: string; fontes: FonteAjuda[] } {
  const casa = /(?:^|\n)[ \t*_-]*FONTES[ \t*_]*:([^\n]*(?:\n[ \t]*-?[ \t]*\/painel\/ajuda[^\n]*)*)\s*$/i.exec(resposta)
  if (!casa) return { texto: resposta.trim(), fontes: [] }
  const porHref = new Map(indice.map((f) => [f.href, f]))
  const fontes: FonteAjuda[] = []
  for (const m of casa[1].matchAll(/\/painel\/ajuda\/[a-z0-9/-]+/gi)) {
    const f = porHref.get(m[0].replace(/\/+$/, ""))
    if (f && !fontes.includes(f) && fontes.length < MAX_FONTES) fontes.push(f)
  }
  return { texto: resposta.slice(0, casa.index).trim(), fontes }
}
