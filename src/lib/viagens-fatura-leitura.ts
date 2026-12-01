import { semAcento } from "@/lib/texto"

/**
 * Leitura da fatura de passagens e hospedagens pela IA (01/12/2026): o casamento
 * de cada linha lida com os itens reservados que aguardam fatura. Puro, sem
 * banco nem IA — testado em tests/unidade/viagens-fatura-leitura.spec.ts. A
 * chamada da IA e a montagem da resposta ficam em lib/db/viagens-fatura-ia.ts.
 *
 * Regra de segurança: só casa quando a pessoa confere (nome) ou o localizador
 * é o mesmo. Datas e cidades só desempatam. O que não casa vira aviso, nunca
 * palpite.
 */

export type LinhaLida = {
  tipo: "passagem" | "hospedagem" | null
  /** Passageiros ou hóspedes da linha (no quarto coletivo, vários). */
  pessoas: string[]
  localizador: string | null
  origem: string | null
  destino: string | null
  /** Passagem: data do voo/viagem (AAAA-MM-DD). */
  data: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
  /** Valor da linha (tarifa + taxas de embarque), sem a taxa de serviço da agência. */
  valor: number | null
  /** Como a linha aparece na fatura, para mostrar a quem confere. */
  texto: string
}

export type ItemCandidato = {
  itemId: string
  tipo: "passagem" | "hospedagem"
  beneficiarioNome: string
  localizador: string | null
  origem: string | null
  destino: string | null
  data: string | null
  cidade: string | null
  checkin: string | null
  checkout: string | null
}

export type Casamento = {
  itemId: string
  /** Índice da linha lida. */
  linha: number
  pessoa: string
  /** A parte do valor da linha que cabe a este item (dividida entre as pessoas). */
  valor: number | null
  pontos: number
}

const LIGACOES = new Set(["da", "de", "do", "das", "dos", "e"])

/** Palavras do nome, sem acento, sem ligações; aceita "SOBRENOME/NOME SR". */
export function palavrasDoNome(nome: string): string[] {
  return semAcento(nome)
    .replace(/[^a-z\s/]/g, " ")
    .split(/[\s/]+/)
    .filter((p) => p.length >= 2 && !LIGACOES.has(p) && !["sr", "sra", "mr", "mrs", "ms", "chd", "inf"].includes(p))
}

/**
 * Quanto o nome da fatura confere com o de quem viaja, de 0 a 1. A fatura
 * costuma abreviar ("SILVA/MARIANA S"): conta as palavras do nome lido que
 * aparecem no nome completo, exigindo ao menos duas (ou todas, se só houver uma).
 */
export function semelhancaNome(lido: string, completo: string): number {
  const a = palavrasDoNome(lido).filter((p) => p.length >= 3)
  const b = new Set(palavrasDoNome(completo))
  if (a.length === 0 || b.size === 0) return 0
  const achadas = a.filter((p) => b.has(p)).length
  if (achadas < Math.min(2, a.length)) return 0
  // Uma palavra só ("MARIANA") é fraca: vale metade, e precisa da data para casar.
  if (a.length === 1) return 0.5
  return achadas / a.length
}

const normalizarLocalizador = (s: string | null) =>
  (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")

/** Códigos de aeroporto (3 letras maiúsculas) e palavras do lugar. */
function marcasDoLugar(s: string | null): Set<string> {
  if (!s) return new Set()
  const codigos = s.match(/\b[A-Z]{3}\b/g) ?? []
  const palavras = semAcento(s)
    .replace(/[^a-z\s]/g, " ")
    .split(/\s+/)
    .filter((p) => p.length >= 4 && !LIGACOES.has(p))
  return new Set([...codigos.map((c) => c.toLowerCase()), ...palavras])
}

function mesmoLugar(a: string | null, b: string | null): boolean {
  const x = marcasDoLugar(a)
  if (x.size === 0) return false
  for (const m of marcasDoLugar(b)) if (x.has(m)) return true
  return false
}

function diasEntre(a: string | null, b: string | null): number | null {
  if (!a || !b) return null
  const x = Date.parse(`${a.slice(0, 10)}T00:00:00Z`)
  const y = Date.parse(`${b.slice(0, 10)}T00:00:00Z`)
  if (Number.isNaN(x) || Number.isNaN(y)) return null
  return Math.abs(Math.round((x - y) / 86_400_000))
}

/** Pontos de uma pessoa da linha contra um item; 0 = não serve. */
export function pontuar(linha: LinhaLida, pessoa: string, item: ItemCandidato): number {
  if (linha.tipo && linha.tipo !== item.tipo) return 0
  const loc = normalizarLocalizador(linha.localizador)
  const mesmoLoc = loc.length >= 5 && loc === normalizarLocalizador(item.localizador)
  const nome = semelhancaNome(pessoa, item.beneficiarioNome)
  // Sem a pessoa nem o localizador conferindo, não casa (data e cidade não bastam).
  if (!mesmoLoc && nome === 0) return 0
  // Localizador igual com nome de outra pessoa (reserva de grupo): só pelo nome.
  if (mesmoLoc && nome === 0 && pessoa.trim()) return 0

  let pontos = (mesmoLoc ? 60 : 0) + Math.round(nome * 50)
  if (item.tipo === "passagem") {
    const d = diasEntre(linha.data, item.data)
    if (d === 0) pontos += 30
    else if (d === 1) pontos += 10
    else if (d !== null) pontos -= 30
    if (mesmoLugar(linha.origem, item.origem)) pontos += 10
    if (mesmoLugar(linha.destino, item.destino)) pontos += 10
  } else {
    const d = diasEntre(linha.checkin, item.checkin)
    if (d === 0) pontos += 30
    else if (d !== null && d > 1) pontos -= 30
    if (diasEntre(linha.checkout, item.checkout) === 0) pontos += 10
    if (mesmoLugar(linha.cidade, item.cidade)) pontos += 10
  }
  return pontos
}

/** Abaixo disto, o par não é confiável. */
export const PONTOS_MINIMOS = 50

/** Divide o valor da linha entre as pessoas, em centavos (a sobra vai à primeira). */
function partes(valor: number | null, n: number): (number | null)[] {
  if (valor === null || n <= 0) return Array(Math.max(n, 0)).fill(valor)
  const total = Math.round(valor * 100)
  const base = Math.floor(total / n)
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? total - base * n : 0)) / 100)
}

/**
 * Casa as linhas lidas com os itens: cada par (pessoa da linha × item) recebe
 * pontos; os melhores pares são escolhidos primeiro, sem repetir item nem
 * pessoa. Devolve os casamentos e as pessoas/linhas que ficaram sem item.
 */
export function casarLinhasComItens(
  linhas: LinhaLida[],
  itens: ItemCandidato[]
): { casamentos: Casamento[]; semItem: { linha: number; pessoa: string }[] } {
  type Par = Casamento & { chave: string }
  const pares: Par[] = []
  const todasPessoas: { linha: number; pessoa: string; chave: string }[] = []
  linhas.forEach((l, li) => {
    const pessoas = l.pessoas.length > 0 ? l.pessoas : [""]
    const valores = partes(l.valor, pessoas.length)
    pessoas.forEach((p, pi) => {
      const chave = `${li}:${pi}`
      todasPessoas.push({ linha: li, pessoa: p, chave })
      for (const item of itens) {
        const pontos = pontuar(l, p, item)
        if (pontos >= PONTOS_MINIMOS) {
          pares.push({ itemId: item.itemId, linha: li, pessoa: p, valor: valores[pi], pontos, chave })
        }
      }
    })
  })
  pares.sort((a, b) => b.pontos - a.pontos)
  const itensUsados = new Set<string>()
  const pessoasUsadas = new Set<string>()
  const casamentos: Casamento[] = []
  for (const p of pares) {
    if (itensUsados.has(p.itemId) || pessoasUsadas.has(p.chave)) continue
    itensUsados.add(p.itemId)
    pessoasUsadas.add(p.chave)
    casamentos.push({ itemId: p.itemId, linha: p.linha, pessoa: p.pessoa, valor: p.valor, pontos: p.pontos })
  }
  const semItem = todasPessoas
    .filter((p) => !pessoasUsadas.has(p.chave))
    .map(({ linha, pessoa }) => ({ linha, pessoa }))
  return { casamentos, semItem }
}
