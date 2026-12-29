/**
 * Publicação judicial antes da IA: nomes das partes e advogados viram
 * PESSOA_1, PESSOA_2…; CPF, CNPJ, OAB, e-mail e telefone saem. A resposta volta
 * com os nomes. Nome citado só no corpo do texto (testemunha, perito) não é
 * reconhecido e segue: a publicação já é pública. Módulo puro.
 */

/** Limite do texto enviado; decisão longa é cortada no fim. */
const MAX_TEXTO = 24_000

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()

/** Regex do nome tolerante a acento, caixa e espaços. */
function padraoNome(nome: string): RegExp | null {
  const partes = semAcento(nome).split(/\s+/).filter(Boolean)
  if (partes.join("").length < 5) return null
  const GRUPOS: Record<string, string> = { a: "aáàâãä", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", c: "cç", n: "nñ" }
  const letra = (c: string) => (GRUPOS[c] ? `[${GRUPOS[c]}]` : c.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&"))
  return new RegExp(`(?<![\\p{L}\\d])${partes.map((p) => [...p].map(letra).join("")).join("\\s+")}(?![\\p{L}\\d])`, "giu")
}

export function mascararPublicacao(texto: string, nomes: string[]): { texto: string; restaurar: (t: string) => string } {
  const volta = new Map<string, string>()
  const unicos = [...new Map(nomes.map((n) => [semAcento(n.trim()), n.trim()])).values()]
    .filter(Boolean)
    // O nome maior primeiro: "Ana Souza" não corta "Ana Souza Lima".
    .sort((a, b) => b.length - a.length)
  // O corte vem antes: nome partido no limite não seria reconhecido inteiro.
  let t = texto.length > MAX_TEXTO ? texto.slice(0, MAX_TEXTO).replace(/\S+$/, "") + "\n[texto cortado]" : texto
  for (const nome of unicos) {
    const re = padraoNome(nome)
    if (!re) continue
    const codigo = `PESSOA_${volta.size + 1}`
    const novo = t.replace(re, codigo)
    if (novo === t) continue
    t = novo
    volta.set(codigo, nome)
  }
  t = t
    .replace(/\b\d{2}\.?\d{3}\.?\d{3}\/\d{4}-?\d{2}\b/g, "[CNPJ]")
    .replace(/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b|\b\d{11}\b/g, "[CPF]")
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[E-MAIL]")
    .replace(/\bOAB\W{0,3}[A-Z]{0,2}\W{0,3}\d[\d.]*(-?[A-Z])?(\/[A-Z]{2})?/g, "[OAB]")
    .replace(/\(\d{2}\)\s?\d{4,5}-?\d{4}\b/g, "[TELEFONE]")
  return { texto: t, restaurar: (r) => r.replace(/PESSOA_\d+/g, (c) => volta.get(c) ?? c) }
}
