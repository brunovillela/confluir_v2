/**
 * Escolhe os trechos do manual que vão no contexto da ajuda por IA.
 *
 * POR QUÊ: o manual inteiro passa de 1,6 milhão de caracteres e a pergunta só
 * levava os primeiros 120 mil — a IA via Compras, Espaços, Eventos e pouco
 * mais, e respondia mal sobre o resto. Aqui cada artigo é dividido em trechos
 * de alguns parágrafos; cada trecho ganha uma nota pelas palavras da pergunta
 * (mais peso para palavra rara e para o título do artigo) e entram os de maior
 * nota até o orçamento de caracteres, agrupados por artigo e na ordem do texto.
 *
 * Função pura, sem dependências, para ser testada em tests/unidade.
 */

export type ArtigoSelecionavel = {
  area: string
  slug: string
  titulo?: string
  texto: string
}

export type ArtigoEscolhido = {
  area: string
  slug: string
  titulo?: string
  /** Trechos escolhidos, na ordem em que aparecem no artigo. */
  trechos: string[]
  /** true quando parte do artigo ficou de fora. */
  parcial: boolean
}

export type Selecao = {
  /** Do mais ao menos relevante. */
  artigos: ArtigoEscolhido[]
  /** true quando nenhuma palavra da pergunta apareceu no manual. */
  semCasamento: boolean
}

const PALAVRAS_VAZIAS = new Set(
  (
    "a o as os um uma uns umas de da do das dos em na no nas nos por pela pelo " +
    "pelas pelos para pra com sem e ou que qual quais quando onde como quem " +
    "porque nao sim ja mais menos muito muita meu minha meus minhas seu sua " +
    "seus suas ele ela eles elas eu voce voces isso isto esse essa este esta " +
    "aquele aquela tem ter tenho fazer faz faco consigo conseguir posso pode " +
    "podem preciso precisa devo deve sistema confluir tela ao aos ate sobre " +
    "entre depois antes agora ainda tambem ser sao foi era estou estao estar"
  ).split(" ")
)

/** Tamanho-alvo de cada trecho, em caracteres. */
const TAM_TRECHO = 2500

export function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
}

/**
 * Raiz grosseira da palavra: tira plural e terminações comuns, para "férias"
 * casar com "feria", "aprovar" com "aprovação" e "lançamentos" com "lançar".
 */
export function raiz(palavra: string): string {
  let p = palavra
  if (p.length > 5)
    p = p.replace(/(acoes|icoes|acao|icao|coes|soes|cao|sao|amentos|amento|mentos|mento|ndo|ados|adas|ado|ada|ar|er|ir|es|s)$/, "")
  else if (p.length > 3) p = p.replace(/s$/, "")
  return p.slice(0, 7)
}

export function termosDaPergunta(pergunta: string): string[] {
  const palavras = normalizar(pergunta).match(/[a-z0-9]+/g) ?? []
  const termos = new Set<string>()
  for (const w of palavras) {
    if (w.length < 3 || PALAVRAS_VAZIAS.has(w)) continue
    const r = raiz(w)
    if (r.length >= 3) termos.add(r)
  }
  return [...termos]
}

/** Ocorrências do termo no começo de palavra ("ata" não conta em "contrato"). */
function contar(texto: string, termo: string): number {
  let n = 0
  let i = texto.indexOf(termo)
  while (i !== -1) {
    if (i === 0 || !/[a-z0-9]/.test(texto[i - 1])) n++
    i = texto.indexOf(termo, i + termo.length)
  }
  return n
}

/** Divide o texto em trechos de ~TAM_TRECHO, sempre em quebra de parágrafo. */
export function dividir(texto: string): string[] {
  const blocos = texto.split(/\n\s*\n/)
  const trechos: string[] = []
  let atual = ""
  for (const b of blocos) {
    if (atual && atual.length + b.length > TAM_TRECHO) {
      trechos.push(atual)
      atual = b
    } else {
      atual = atual ? `${atual}\n\n${b}` : b
    }
  }
  if (atual) trechos.push(atual)
  return trechos
}

type Trecho = { artigo: number; ordem: number; texto: string; norm: string }
type Indice = { trechos: Trecho[]; cabecas: string[] }
const cache = new WeakMap<ArtigoSelecionavel[], Indice>()

function indexar(artigos: ArtigoSelecionavel[]): Indice {
  let ix = cache.get(artigos)
  if (!ix) {
    const trechos: Trecho[] = []
    artigos.forEach((a, artigo) =>
      dividir(a.texto).forEach((texto, ordem) =>
        trechos.push({ artigo, ordem, texto, norm: normalizar(texto) })
      )
    )
    const cabecas = artigos.map((a) =>
      normalizar(`${a.titulo ?? ""} ${a.area} ${a.slug.replace(/-/g, " ")}`)
    )
    ix = { trechos, cabecas }
    cache.set(artigos, ix)
  }
  return ix
}

export function selecionarArtigos(
  pergunta: string,
  artigos: ArtigoSelecionavel[],
  opcoes: {
    orcamento: number
    /** Artigos que entram quando a pergunta não casa com nada. */
    reserva?: (a: ArtigoSelecionavel) => boolean
  }
): Selecao {
  const { trechos, cabecas } = indexar(artigos)
  const termos = termosDaPergunta(pergunta)

  // Peso de cada termo: quanto mais raro no manual, mais vale (idf).
  const peso = new Map<string, number>()
  for (const t of termos) {
    const df = trechos.filter((x) => contar(x.norm, t) > 0).length
    if (df > 0) peso.set(t, Math.log(1 + trechos.length / df))
  }

  // Nota do título do artigo: soma às notas de todos os trechos dele.
  const notaCabeca = cabecas.map((c) => {
    let n = 0
    for (const [t, w] of peso) if (contar(c, t) > 0) n += w * 2
    return n
  })

  const notas = trechos.map((x) => {
    let n = 0
    let distintos = 0
    for (const [t, w] of peso) {
      const c = contar(x.norm, t)
      if (c > 0) {
        n += w * (1 + Math.log(c))
        distintos++
      }
    }
    // Trecho que reúne várias palavras da pergunta vale mais que o que repete uma.
    n *= 1 + 0.5 * Math.max(0, distintos - 1)
    if (n > 0) n += notaCabeca[x.artigo]
    return n
  })

  const semCasamento = notas.every((n) => n === 0)

  // Ordem dos trechos a incluir.
  let ordem: number[]
  if (semCasamento) {
    ordem = trechos
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => opcoes.reserva?.(artigos[x.artigo]))
      .map(({ i }) => i)
  } else {
    ordem = notas
      .map((n, i) => ({ n, i }))
      .filter(({ n }) => n > 0)
      .sort((a, b) => b.n - a.n)
      .map(({ i }) => i)
  }

  const incluidos = new Set<number>()
  const rankArtigo: number[] = []
  let usado = 0
  const incluir = (i: number) => {
    if (incluidos.has(i)) return true
    const t = trechos[i]
    if (usado + t.texto.length > opcoes.orcamento) return false
    incluidos.add(i)
    usado += t.texto.length
    if (!rankArtigo.includes(t.artigo)) rankArtigo.push(t.artigo)
    return true
  }
  for (const i of ordem) {
    if (opcoes.orcamento - usado < 500) break
    // O começo do artigo diz do que ele trata e onde fica: leva junto.
    const t = trechos[i]
    if (t.ordem > 0 && !rankArtigo.includes(t.artigo)) {
      const inicio = trechos.findIndex((y) => y.artigo === t.artigo && y.ordem === 0)
      incluir(inicio)
    }
    incluir(i)
  }

  const escolhidos: ArtigoEscolhido[] = rankArtigo.map((artigo) => {
    const doArtigo = trechos
      .map((x, i) => ({ x, i }))
      .filter(({ x }) => x.artigo === artigo)
    const meus = doArtigo.filter(({ i }) => incluidos.has(i))
    const a = artigos[artigo]
    return {
      area: a.area,
      slug: a.slug,
      titulo: a.titulo,
      trechos: meus.map(({ x }) => x.texto),
      parcial: meus.length < doArtigo.length,
    }
  })
  return { artigos: escolhidos, semCasamento }
}
