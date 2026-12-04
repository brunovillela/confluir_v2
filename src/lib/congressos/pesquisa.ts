/**
 * Congressos — depois do congresso (Fase 11): regras puras.
 *
 * Pesquisa de avaliação (respondida pelo link pessoal, anônima) e a memória
 * entre edições (busca no que já foi deliberado em todos os congressos).
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

import { palavrasChave, semelhanca } from "./encerramento"

// ── Pesquisa de avaliação ──────────────────────────────────────────────────

export type TipoPergunta = "nota" | "escolha" | "sim_nao" | "texto"

export const ROTULO_TIPO_PERGUNTA: Record<TipoPergunta, string> = {
  nota: "Nota de 1 a 5",
  escolha: "Escolha entre opções",
  sim_nao: "Sim ou não",
  texto: "Texto livre",
}

export type Pergunta = { id: string; ordem: number; texto: string; tipo: TipoPergunta; opcoes: string[]; obrigatoria: boolean }

/** Respostas abaixo disso não aparecem em detalhe: com tão poucas, daria para saber quem respondeu o quê. */
export const MINIMO_PARA_MOSTRAR = 3

export const LIMITE_TEXTO_LIVRE = 1000

/** Perguntas para começar; a comissão muda à vontade antes da primeira resposta. */
export const PERGUNTAS_PADRAO: Omit<Pergunta, "id">[] = [
  { ordem: 1, texto: "Como você avalia o congresso no geral?", tipo: "nota", opcoes: [], obrigatoria: true },
  { ordem: 2, texto: "Inscrição e credenciamento", tipo: "nota", opcoes: [], obrigatoria: false },
  { ordem: 3, texto: "Programação e temas debatidos", tipo: "nota", opcoes: [], obrigatoria: false },
  { ordem: 4, texto: "Trabalho nos grupos", tipo: "nota", opcoes: [], obrigatoria: false },
  { ordem: 5, texto: "Condução da plenária", tipo: "nota", opcoes: [], obrigatoria: false },
  { ordem: 6, texto: "Local, alimentação e hospedagem", tipo: "nota", opcoes: [], obrigatoria: false },
  { ordem: 7, texto: "Como ficou sabendo do congresso?", tipo: "escolha", opcoes: ["Pela base / dirigente", "Site ou redes sociais", "E-mail ou mensagem", "Outro"], obrigatoria: false },
  { ordem: 8, texto: "Participaria da próxima edição?", tipo: "sim_nao", opcoes: [], obrigatoria: false },
  { ordem: 9, texto: "O que melhorar na próxima edição?", tipo: "texto", opcoes: [], obrigatoria: false },
]

/** Opções que a pessoa vê em cada tipo. */
export function opcoesDaPergunta(p: Pick<Pergunta, "tipo" | "opcoes">): string[] {
  if (p.tipo === "nota") return ["1", "2", "3", "4", "5"]
  if (p.tipo === "sim_nao") return ["Sim", "Não"]
  if (p.tipo === "escolha") return p.opcoes
  return []
}

/** Confere a pergunta escrita pela comissão. */
export function conferirPergunta(p: { texto: string; tipo: TipoPergunta; opcoes: string[] }): string | null {
  if (!p.texto.trim()) return "Escreva a pergunta."
  if (p.texto.trim().length > 300) return "A pergunta passou de 300 caracteres."
  if (p.tipo === "escolha") {
    const ops = p.opcoes.map((o) => o.trim()).filter(Boolean)
    if (ops.length < 2) return "Uma pergunta de escolha precisa de pelo menos duas opções."
    if (new Set(ops.map((o) => o.toLowerCase())).size !== ops.length) return "Há opções repetidas."
    if (ops.some((o) => o.length > 120)) return "Cada opção pode ter até 120 caracteres."
  }
  return null
}

/** Depois da primeira resposta as perguntas travam: senão as respostas se misturam a perguntas diferentes. */
export function perguntasTravadas(respostas: number): string | null {
  return respostas > 0 ? `Já há ${respostas} resposta(s): as perguntas não mudam mais, para não misturar respostas a perguntas diferentes.` : null
}

export type ModoPesquisa = "ao_encerrar" | "durante" | "nao"

export type SituacaoPesquisa =
  | { aberta: true; fechaEm: string | null; motivo: string }
  | { aberta: false; motivo: string }

const DIA_MS = 86400000

/**
 * A pesquisa está aberta? "ao_encerrar": do encerramento até N dias depois;
 * "durante": desde já até N dias depois do encerramento. Sem perguntas, nunca.
 */
export function situacaoDaPesquisa(d: { modo: ModoPesquisa; dias: number; encerradoEm: string | null; perguntas: number; agora: Date }): SituacaoPesquisa {
  if (d.modo === "nao") return { aberta: false, motivo: "Este congresso não tem pesquisa de avaliação." }
  if (d.perguntas === 0) return { aberta: false, motivo: "A pesquisa ainda não tem perguntas." }
  const fecha = d.encerradoEm ? new Date(new Date(d.encerradoEm).getTime() + Math.max(1, d.dias) * DIA_MS) : null
  if (fecha && d.agora >= fecha) return { aberta: false, motivo: "A pesquisa já fechou." }
  if (d.modo === "ao_encerrar" && !d.encerradoEm) return { aberta: false, motivo: "A pesquisa abre quando o congresso for encerrado." }
  return { aberta: true, fechaEm: fecha ? fecha.toISOString() : null, motivo: fecha ? "Aberta até o prazo." : "Aberta até o encerramento e alguns dias depois." }
}

/**
 * O resultado em detalhe pode aparecer? Só com a pesquisa fechada e pelo
 * menos MINIMO_PARA_MOSTRAR respostas: com ela aberta, comparar o resultado
 * antes e depois de cada resposta (a participação tem hora) revelaria o que
 * cada um respondeu. Vale para a edição atual e para a comparada.
 */
export function resultadoPodeAparecer(total: number, situacao: Pick<SituacaoPesquisa, "aberta">): boolean {
  return total >= MINIMO_PARA_MOSTRAR && !situacao.aberta
}

/**
 * Edições com que a pesquisa pode ser comparada: só as anteriores à atual,
 * da mais próxima para a mais antiga. A data é a do congresso (início) e, sem
 * ela, a do cadastro; com as duas no mesmo dia (ou sem data), desempata o
 * número da edição.
 */
export function edicoesAnteriores<T extends { id: string; inicio: string | null; createdAt: string; edicao: number | null }>(atual: T, outras: T[]): T[] {
  const quando = (x: T) => (x.inicio ?? x.createdAt ?? "").slice(0, 10)
  const ref = quando(atual)
  const antes = (x: T) => {
    const q = quando(x)
    if (q && ref && q !== ref) return q < ref
    if (x.edicao != null && atual.edicao != null) return x.edicao < atual.edicao
    return (x.createdAt ?? "") < (atual.createdAt ?? "")
  }
  return outras
    .filter((x) => x.id !== atual.id && antes(x))
    .sort((a, b) => quando(b).localeCompare(quando(a)) || (b.edicao ?? 0) - (a.edicao ?? 0) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))
}

export type Respostas = Record<string, string>

/** Limpa e confere o que a pessoa enviou: só perguntas existentes, valores válidos, obrigatórias respondidas. */
export function validarRespostas(perguntas: Pergunta[], bruto: Record<string, unknown>): { respostas: Respostas } | { erro: string } {
  const respostas: Respostas = {}
  for (const p of perguntas) {
    const v = bruto[p.id]
    const s = typeof v === "string" ? v.trim() : typeof v === "number" ? String(v) : ""
    if (!s) {
      if (p.obrigatoria) return { erro: `Responda: "${p.texto}".` }
      continue
    }
    if (p.tipo === "texto") {
      respostas[p.id] = s.slice(0, LIMITE_TEXTO_LIVRE)
      continue
    }
    if (!opcoesDaPergunta(p).includes(s)) return { erro: `Resposta inválida em "${p.texto}".` }
    respostas[p.id] = s
  }
  if (!Object.keys(respostas).length) return { erro: "Responda pelo menos uma pergunta." }
  return { respostas }
}

export type ResultadoPergunta = {
  pergunta: Pergunta
  respondidas: number
  /** nota: média de 1 a 5 (uma casa); nulo sem respostas. */
  media: number | null
  /** Contagem por opção, na ordem das opções. */
  contagem: { opcao: string; n: number }[]
  /** Texto livre, em ordem alfabética (a ordem de chegada ajudaria a identificar). */
  textos: string[]
}

export function resultadoDaPesquisa(perguntas: Pergunta[], respostas: Respostas[]): { total: number; perguntas: ResultadoPergunta[] } {
  return {
    total: respostas.length,
    perguntas: perguntas.map((p) => {
      const valores = respostas.map((r) => r[p.id]).filter((v): v is string => typeof v === "string" && v.trim() !== "")
      const ops = opcoesDaPergunta(p)
      const contagem = ops.map((o) => ({ opcao: o, n: valores.filter((v) => v === o).length }))
      const notas = p.tipo === "nota" ? valores.map(Number).filter((n) => n >= 1 && n <= 5) : []
      return {
        pergunta: p,
        respondidas: valores.length,
        media: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
        contagem,
        textos: p.tipo === "texto" ? [...valores].sort((a, b) => a.localeCompare(b, "pt-BR")) : [],
      }
    }),
  }
}

/** Texto da pergunta para comparar entre edições (sem acento, caixa e pontuação). */
export function chaveDaPergunta(texto: string): string {
  return texto
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
}

/** Para cada pergunta de nota, a média da mesma pergunta em outra edição (pelo texto). */
export function comparacaoEntreEdicoes(atual: ResultadoPergunta[], anterior: ResultadoPergunta[]): Map<string, number> {
  const antes = new Map(anterior.filter((r) => r.media != null).map((r) => [chaveDaPergunta(r.pergunta.texto), r.media as number]))
  const saida = new Map<string, number>()
  for (const r of atual) {
    if (r.pergunta.tipo !== "nota") continue
    const m = antes.get(chaveDaPergunta(r.pergunta.texto))
    if (m != null) saida.set(r.pergunta.id, m)
  }
  return saida
}

/** Nota geral: a primeira pergunta de nota (a padrão é "no geral"). */
export function notaGeral(r: { perguntas: ResultadoPergunta[] }): number | null {
  return r.perguntas.find((p) => p.pergunta.tipo === "nota" && p.media != null)?.media ?? null
}

// ── Memória entre edições ──────────────────────────────────────────────────

export type ItemMemoria = {
  id: string
  congressoId: string
  congresso: string
  /** Para ordenar as edições (mais recente primeiro). */
  quando: string
  numero: number
  titulo: string | null
  texto: string
  situacao: string
  reservada: boolean
}

export function normalizar(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
}

/** Termos da busca: palavras sem acento; "entre aspas" vira um termo só. */
export function termosDaBusca(q: string): string[] {
  const termos: string[] = []
  const t = normalizar(q).replace(/"([^"]+)"/g, (_, frase: string) => {
    const f = frase.trim().replace(/\s+/g, " ")
    if (f) termos.push(f)
    return " "
  })
  for (const w of t.split(/[^a-z0-9%º°]+/)) if (w.length >= 2) termos.push(w)
  return [...new Set(termos)]
}

export type Achado = { item: ItemMemoria; nota: number; forma: "texto" | "parecida" }

/**
 * Busca no que já foi deliberado. Primeiro o que contém todos os termos
 * (título conta mais); se nada contiver, e a busca for longa, as decisões
 * parecidas pelo sentido das palavras (sem IA).
 */
export function buscarNaMemoria(itens: ItemMemoria[], q: string, limite = 200): Achado[] {
  const termos = termosDaBusca(q)
  if (!termos.length) return []
  const exatos: Achado[] = []
  for (const item of itens) {
    const titulo = normalizar(item.titulo ?? "")
    const corpo = normalizar(item.texto)
    if (!termos.every((t) => titulo.includes(t) || corpo.includes(t))) continue
    let nota = 0
    for (const t of termos) {
      if (titulo.includes(t)) nota += 3
      nota += Math.min(5, corpo.split(t).length - 1)
    }
    exatos.push({ item, nota, forma: "texto" })
  }
  if (exatos.length) return exatos.sort((a, b) => b.nota - a.nota || b.item.quando.localeCompare(a.item.quando)).slice(0, limite)
  const p = palavrasChave(q)
  if (p.size < 3) return []
  return itens
    .map((item) => ({ item, nota: semelhanca(p, palavrasChave(`${item.titulo ?? ""} ${item.texto}`)), forma: "parecida" as const }))
    .filter((a) => a.nota >= 0.35)
    .sort((a, b) => b.nota - a.nota)
    .slice(0, limite)
}

export type TemaQueVolta = { itens: ItemMemoria[]; edicoes: number }

/**
 * Decisões que se repetem em edições diferentes: sinal de pauta que volta
 * (porque não foi cumprida ou porque é permanente). Agrupa por semelhança
 * mútua; só aparece o grupo que atravessa pelo menos duas edições.
 */
export function temasQueVoltam(itens: ItemMemoria[], minimo = 0.55, teto = 1500): TemaQueVolta[] {
  const lista = [...itens].sort((a, b) => b.quando.localeCompare(a.quando)).slice(0, teto)
  const chaves = lista.map((i) => palavrasChave(`${i.titulo ?? ""} ${i.texto}`))
  const pai = lista.map((_, i) => i)
  const raiz = (i: number): number => (pai[i] === i ? i : (pai[i] = raiz(pai[i])))
  for (let i = 0; i < lista.length; i++) {
    if (chaves[i].size < 3) continue
    for (let j = i + 1; j < lista.length; j++) {
      if (lista[i].congressoId === lista[j].congressoId || chaves[j].size < 3) continue
      const nota = Math.min(semelhanca(chaves[i], chaves[j]), semelhanca(chaves[j], chaves[i]))
      if (nota >= minimo) pai[raiz(j)] = raiz(i)
    }
  }
  const grupos = new Map<number, ItemMemoria[]>()
  lista.forEach((item, i) => {
    const r = raiz(i)
    grupos.set(r, [...(grupos.get(r) ?? []), item])
  })
  return [...grupos.values()]
    .map((g) => ({ itens: g.sort((a, b) => b.quando.localeCompare(a.quando)), edicoes: new Set(g.map((i) => i.congressoId)).size }))
    .filter((g) => g.edicoes >= 2)
    .sort((a, b) => b.edicoes - a.edicoes || b.itens.length - a.itens.length)
}
