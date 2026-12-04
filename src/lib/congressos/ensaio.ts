/**
 * Congressos — ensaio geral (Fase 14): regras puras.
 *
 * O ensaio é um congresso de treino copiado do real, com participantes
 * fictícios (nunca os de verdade: dado pessoal não entra no treino). Aqui:
 * o gerador de participantes, sempre o mesmo para a mesma semente, e o
 * roteiro de exercícios, cujo progresso sai dos próprios dados do ensaio.
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

import type { CategoriaPapel } from "@/lib/congressos/regras"

/** O nome do ensaio sempre começa assim: carimba crachás, certificados e PDFs que mostram o nome do congresso. */
export const PREFIXO_ENSAIO = "Ensaio — "

export function nomeDoEnsaio(nome: string): string {
  const n = nome.trim()
  return (n.startsWith(PREFIXO_ENSAIO) ? n : `${PREFIXO_ENSAIO}${n}`).slice(0, 200)
}

/**
 * Mensagem para o que, no ensaio, não sai do módulo (e-mail, ofício, pauta da
 * negociação, Viagens, Projetos). Use no começo de cada função que faz isso.
 */
export function recusaNoEnsaio(c: { ensaio: boolean }, oQue: string): string | null {
  return c.ensaio ? `No ensaio, ${oQue} não acontece de verdade: é só treino.` : null
}

// ── Participantes fictícios ─────────────────────────────────────────────────

const NOMES_F = [
  "Ana", "Beatriz", "Camila", "Daniela", "Eduarda", "Fernanda", "Gabriela", "Helena", "Isabela", "Juliana",
  "Larissa", "Mariana", "Natália", "Olívia", "Patrícia", "Rafaela", "Sabrina", "Tatiana", "Vanessa", "Yasmin",
]
const NOMES_M = [
  "André", "Bruno", "Carlos", "Diego", "Eduardo", "Felipe", "Gustavo", "Henrique", "Igor", "João",
  "Leonardo", "Marcelo", "Nelson", "Otávio", "Paulo", "Rafael", "Sérgio", "Thiago", "Vítor", "Wagner",
]
const SOBRENOMES = [
  "Almeida", "Barbosa", "Cardoso", "Dias", "Esteves", "Ferreira", "Gomes", "Hora", "Lima", "Machado",
  "Nogueira", "Oliveira", "Pereira", "Queiroz", "Ribeiro", "Santos", "Teixeira", "Vieira", "Xavier", "Moura",
]

/** Gerador simples e determinístico (mulberry32): a mesma semente dá as mesmas pessoas. */
function sorteador(semente: string): () => number {
  let h = 2166136261
  for (let i = 0; i < semente.length; i++) h = Math.imul(h ^ semente.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type Ficticio = {
  nome: string
  genero: "feminino" | "masculino"
  unidadeId: string | null
  papelId: string
  grupoId: string | null
  situacao: "confirmado" | "lista_espera"
}

export const LIMITES_ENSAIO = { minimo: 6, maximo: 300, padrao: 40 }

/**
 * Distribui as pessoas fictícias como numa delegação de verdade: delegados
 * pelas bases (até o limite de cada uma; alguns além do limite vão para a
 * lista de espera, para treinar a troca, e o resto vira observador), alguns suplentes, natos e
 * observadores quando o congresso tem esses papéis, e os delegados nos
 * grupos em rodízio. Os nomes trazem "(ensaio)" para ninguém confundir.
 */
export function gerarFicticios(
  semente: string,
  quantidade: number,
  estrutura: {
    unidades: { id: string; limite: number | null }[]
    papeis: { id: string; categoria: CategoriaPapel }[]
    grupos: { id: string }[]
  }
): Ficticio[] | { erro: string } {
  const n = Math.round(quantidade)
  if (!Number.isFinite(n) || n < LIMITES_ENSAIO.minimo || n > LIMITES_ENSAIO.maximo) {
    return { erro: `Escolha entre ${LIMITES_ENSAIO.minimo} e ${LIMITES_ENSAIO.maximo} participantes.` }
  }
  const papelDe = (cat: CategoriaPapel) => estrutura.papeis.find((p) => p.categoria === cat)?.id ?? null
  const delegado = papelDe("delegado") ?? estrutura.papeis[0]?.id ?? null
  if (!delegado) return { erro: "O congresso não tem papéis: crie ao menos o de delegado antes de ensaiar." }
  const suplente = papelDe("suplente")
  const nato = papelDe("nato")
  const observador = papelDe("observador")

  const rnd = sorteador(semente)
  const usados = new Set<string>()
  const novoNome = (genero: "feminino" | "masculino") => {
    for (let tentativa = 0; tentativa < 50; tentativa++) {
      const lista = genero === "feminino" ? NOMES_F : NOMES_M
      const nome = `${lista[Math.floor(rnd() * lista.length)]} ${SOBRENOMES[Math.floor(rnd() * SOBRENOMES.length)]} ${SOBRENOMES[Math.floor(rnd() * SOBRENOMES.length)]}`
      if (!usados.has(nome)) {
        usados.add(nome)
        return `${nome} (ensaio)`
      }
    }
    const nome = `Participante ${usados.size + 1}`
    usados.add(nome)
    return `${nome} (ensaio)`
  }

  // Quantos de cada papel: ~10% natos, ~10% suplentes, ~10% observadores (se existirem); o resto, delegados.
  const fatia = (existe: string | null) => (existe ? Math.max(1, Math.floor(n * 0.1)) : 0)
  const qNato = fatia(nato)
  const qSuplente = fatia(suplente)
  const qObservador = fatia(observador)
  const qDelegado = Math.max(1, n - qNato - qSuplente - qObservador)

  const unidades = estrutura.unidades
  const base = (i: number) => (unidades.length ? unidades[i % unidades.length].id : null)
  // Vagas por base: o limite; sem limite, divide igual.
  const vagas = new Map(unidades.map((u) => [u.id, u.limite ?? Math.ceil(qDelegado / Math.max(1, unidades.length))]))
  const ocupadas = new Map<string, number>()
  const grupos = estrutura.grupos

  const pessoas: Ficticio[] = []
  const genero = () => (rnd() < 0.5 ? "feminino" : "masculino") as Ficticio["genero"]
  // Lista de espera: no máximo ~10% (o bastante para treinar a troca); quem
  // ainda sobra das vagas vira observador (ou delegado sem base, se não houver).
  const maxEspera = Math.max(1, Math.floor(n * 0.1))
  let espera = 0
  for (let i = 0; i < qDelegado; i++) {
    const u = base(i)
    const ja = u ? (ocupadas.get(u) ?? 0) : 0
    const cabe = !u || ja < (vagas.get(u) ?? 0)
    const g = genero()
    const nome = novoNome(g)
    const grupoId = grupos.length ? grupos[i % grupos.length].id : null
    if (cabe || espera < maxEspera) {
      if (u) ocupadas.set(u, ja + 1)
      if (!cabe) espera++
      pessoas.push({ nome, genero: g, unidadeId: u, papelId: delegado, grupoId, situacao: cabe ? "confirmado" : "lista_espera" })
    } else if (observador) {
      pessoas.push({ nome, genero: g, unidadeId: null, papelId: observador, grupoId: null, situacao: "confirmado" })
    } else {
      pessoas.push({ nome, genero: g, unidadeId: null, papelId: delegado, grupoId, situacao: "confirmado" })
    }
  }
  const outros = (papel: string | null, q: number, comBase: boolean) => {
    for (let i = 0; i < q && papel; i++) {
      const g = genero()
      pessoas.push({ nome: novoNome(g), genero: g, unidadeId: comBase ? base(i) : null, papelId: papel, grupoId: null, situacao: "confirmado" })
    }
  }
  outros(nato, qNato, true)
  outros(suplente, qSuplente, true)
  outros(observador, qObservador, false)
  return pessoas
}

// ── Roteiro de exercícios ───────────────────────────────────────────────────

export type ChaveExercicio =
  | "credenciar"
  | "substituir"
  | "presenca"
  | "papel"
  | "relatoria"
  | "mocao"
  | "fala"
  | "votacao_vivo"
  | "contagem"
  | "resolucao"

/**
 * `aba` é o destino do exercício e `rota` diz o que ele é: uma aba da página
 * do congresso (`?aba=…`) ou uma sub-rota dele (`/[id]/credenciamento`).
 * Monte o link com `linkDoExercicio`; o teste de unidade confere os destinos.
 */
export type Exercicio = { chave: ChaveExercicio; titulo: string; como: string; alvo: number; aba: string; rota: boolean }

/** O que a mesa, a porta, a relatoria e a coordenação treinam, na ordem do dia do congresso. */
export const EXERCICIOS: Exercicio[] = [
  { chave: "credenciar", titulo: "Credenciar na mesa", como: "Busque pelo nome ou leia o QR da ficha, confira e credencie; imprima um crachá.", alvo: 10, aba: "credenciamento", rota: true },
  { chave: "substituir", titulo: "Trocar titular por suplente", como: "Na mesa, coloque um suplente no lugar de um delegado que faltou.", alvo: 1, aba: "credenciamento", rota: true },
  { chave: "presenca", titulo: "Presença na sessão", como: "Na porta da sessão, leia os crachás ou use a chamada; peça a alguém que marque pelo link pessoal com o código da sala.", alvo: 10, aba: "dia", rota: false },
  { chave: "papel", titulo: "Lista em papel", como: "Imprima a lista de presença, assine algumas linhas e lance de volta em Folhas em papel.", alvo: 1, aba: "papel", rota: true },
  { chave: "relatoria", titulo: "Relatoria do grupo", como: "Pelo link do relator, registre propostas, altere uma redação e consolide.", alvo: 3, aba: "relatoria", rota: false },
  { chave: "mocao", titulo: "Moção com assinaturas", como: "Apresente uma moção e colha assinaturas pelos links pessoais (QR da moção).", alvo: 5, aba: "mocoes", rota: false },
  { chave: "fala", titulo: "Fila de fala", como: "Na plenária ao vivo, inscreva falas, use o cronômetro e passe uma questão de ordem à frente.", alvo: 3, aba: "plenaria", rota: true },
  { chave: "votacao_vivo", titulo: "Votação ao vivo", como: "Abra uma votação, vote por alguns links e pela estação e apure.", alvo: 1, aba: "plenaria", rota: true },
  { chave: "contagem", titulo: "Contagem em crachá", como: "Registre o resultado de uma votação contada no salão.", alvo: 1, aba: "plenaria", rota: true },
  { chave: "resolucao", titulo: "Resolução no encerramento", como: "Transforme uma proposta aprovada em resolução, com responsável e prazo.", alvo: 1, aba: "encerramento", rota: false },
]

/** O link de cada exercício: aba da página do congresso ou sub-rota dele. `base` = /painel/representacao/congressos/<id>. */
export function linkDoExercicio(base: string, e: Pick<Exercicio, "aba" | "rota">): string {
  return e.rota ? `${base}/${e.aba}` : `${base}?aba=${e.aba}`
}

/** Exercícios que contam pessoas: a meta não passa de quantos podem ser credenciados (os confirmados). */
const POR_PESSOA: readonly ChaveExercicio[] = ["credenciar", "presenca"]

export type ProgressoExercicio = Exercicio & { feitos: number; concluido: boolean }

/**
 * `confirmados`: quantos participantes do ensaio estão confirmados (só eles
 * credenciam). Com menos gente que a meta, a meta de credenciar e de presença
 * passa a ser esse número — um ensaio de 6 pessoas não fica para sempre em 6/10.
 */
export function progressoDoEnsaio(
  contagens: Partial<Record<ChaveExercicio, number>>,
  confirmados?: number | null
): { itens: ProgressoExercicio[]; concluidos: number; total: number } {
  const teto = confirmados == null || !Number.isFinite(confirmados) ? null : Math.max(1, Math.floor(confirmados))
  const itens = EXERCICIOS.map((e) => {
    const alvo = teto !== null && POR_PESSOA.includes(e.chave) ? Math.min(e.alvo, teto) : e.alvo
    const feitos = Math.max(0, Math.floor(contagens[e.chave] ?? 0))
    return { ...e, alvo, feitos, concluido: feitos >= alvo }
  })
  return { itens, concluidos: itens.filter((i) => i.concluido).length, total: itens.length }
}

/** Dia do ensaio em ISO: começa às 9h e termina às 18h do dia escolhido (horário de Brasília). */
export function periodoDoEnsaio(dia: string, dias = 1): { inicio: string; termino: string } | { erro: string } {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia) || Number.isNaN(Date.parse(dia))) return { erro: "Escolha o dia do ensaio." }
  const d = Math.min(5, Math.max(1, Math.round(dias)))
  const fim = new Date(Date.parse(`${dia}T00:00:00Z`) + (d - 1) * 86400000).toISOString().slice(0, 10)
  return { inicio: `${dia}T09:00:00-03:00`, termino: `${fim}T18:00:00-03:00` }
}
