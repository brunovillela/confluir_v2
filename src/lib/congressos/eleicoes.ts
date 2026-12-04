/**
 * Congressos — eleições com urnas e paridade (Fase 8B): regras puras.
 *
 * Direção, conselho fiscal e delegação por segmento entre pares. A divisão
 * proporcional reaproveita `dividirVagas` (Fase 6) com cláusula de barreira;
 * a paridade escolhe os eleitos de cada chapa (ou da lista individual) pela
 * ordem, pulando quem impediria o mínimo de cada gênero.
 *
 * Também: conferência da urna (cédulas × votantes × votos), quem vota em qual
 * urna e o resultado das teses no modo "participa".
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

import { dividirVagas } from "./encerramento"
import { normalizarGenero } from "./regras"

export type ObjetoEleicao = "direcao" | "conselho_fiscal" | "delegacao" | "outro"
export type Candidatura = "chapa" | "individual"
export type Apuracao = "majoritaria" | "proporcional"

export const ROTULO_OBJETO: Record<ObjetoEleicao, string> = {
  direcao: "Direção",
  conselho_fiscal: "Conselho fiscal",
  delegacao: "Delegação",
  outro: "Outra",
}

export type RegrasEleicaoB = {
  candidatura: Candidatura
  porSegmento: boolean
  vagasSegmento: Record<string, number>
  vagas: number
  suplentes: number
  apuracao: Apuracao
  barreira: number
  paridade: number
}

// ── Paridade ────────────────────────────────────────────────────────────────

/**
 * Mínimo de cada gênero (feminino e masculino) em `k` vagas para a paridade em
 * %: arredonda para cima, sem passar da metade (50% de 5 vagas = 2 de cada).
 */
export function minimoPorGenero(k: number, percentual: number): number {
  if (k <= 0 || percentual <= 0) return 0
  return Math.min(Math.ceil((k * percentual) / 100 - 1e-9), Math.floor(k / 2))
}

/**
 * A regra da paridade em texto, como a apuração a aplica: sobre o total de
 * vagas, ou, com candidatura por segmento, dentro de cada segmento.
 */
export function descreverParidade(r: Pick<RegrasEleicaoB, "porSegmento" | "vagasSegmento" | "vagas" | "paridade">, nomeSegmento: (id: string) => string = (id) => id): string | null {
  if (!r.paridade) return null
  if (!r.porSegmento) return `mínimo de ${minimoPorGenero(r.vagas, r.paridade)} de cada gênero (${r.paridade}%)`
  const partes = Object.entries(r.vagasSegmento)
    .filter(([, v]) => v > 0)
    .map(([u, v]) => `${nomeSegmento(u)} ${minimoPorGenero(v, r.paridade)}`)
  return `paridade de ${r.paridade}% dentro de cada segmento (mínimo de cada gênero: ${partes.join(", ") || "—"})`
}

export type Pessoa = { id: string; genero: string | null }

/**
 * Escolhe `k` eleitos pela ordem da lista respeitando o mínimo de cada gênero.
 * Quem é pulado (porque, entrando, não sobrariam vagas para o mínimo do outro
 * gênero) vai para `pulados` e volta só se faltar gente. Sem gente bastante
 * de um gênero, completa pela ordem e avisa.
 */
export function eleitosComParidade<T extends Pessoa>(lista: T[], k: number, percentual: number): { eleitos: T[]; pulados: T[]; aviso?: string } {
  const minimo = minimoPorGenero(k, percentual)
  if (!minimo) return { eleitos: lista.slice(0, k), pulados: [] }
  const eleitos: T[] = []
  const pulados: T[] = []
  const conta = { feminino: 0, masculino: 0 }
  const deficit = (g: "feminino" | "masculino", extra: string | null) => Math.max(0, minimo - conta[g] - (extra === g ? 1 : 0))
  for (const p of lista) {
    if (eleitos.length >= k) break
    const g = normalizarGenero(p.genero)
    const restam = k - eleitos.length - 1
    if (deficit("feminino", g) + deficit("masculino", g) <= restam) {
      eleitos.push(p)
      if (g === "feminino" || g === "masculino") conta[g]++
    } else pulados.push(p)
  }
  let aviso: string | undefined
  if (eleitos.length < k) {
    // Não há gente bastante de um gênero: completa pela ordem dos pulados.
    for (const p of [...pulados]) {
      if (eleitos.length >= k) break
      eleitos.push(p)
      pulados.splice(pulados.indexOf(p), 1)
    }
    aviso = `Não houve candidatos bastantes de um dos gêneros para o mínimo de ${minimo} em ${k}: a composição foi completada pela ordem.`
  }
  return { eleitos, pulados, aviso }
}

/** A chapa tem gente bastante de cada gênero para a paridade, se levar todas as vagas? */
export function conferirParidadeDaChapa(generos: (string | null)[], vagas: number, percentual: number): string | null {
  const minimo = minimoPorGenero(vagas, percentual)
  if (!minimo) return null
  const f = generos.filter((g) => normalizarGenero(g) === "feminino").length
  const m = generos.filter((g) => normalizarGenero(g) === "masculino").length
  const faltam: string[] = []
  if (f < minimo) faltam.push(`${minimo - f} mulher(es)`)
  if (m < minimo) faltam.push(`${minimo - m} homem(ns)`)
  return faltam.length ? `Pela paridade (${percentual}%), a chapa precisa de ao menos ${minimo} titulares de cada gênero: faltam ${faltam.join(" e ")}.` : null
}

// ── Apuração ────────────────────────────────────────────────────────────────

export type MembroApuracao = { participanteId: string; condicao: "titular" | "suplente"; ordem: number; genero: string | null; unidadeId: string | null }
export type ChapaApuracao = { id: string; votos: number; inscritaEm: string; membros: MembroApuracao[] }

export type ResultadoApuracao = {
  /** Vagas de titular e de suplente por chapa (na individual, 1 ou 0). */
  vagas: Map<string, { titulares: number; suplentes: number }>
  /** participanteId → titular | suplente */
  eleitos: Map<string, "titular" | "suplente">
  /** Chapas abaixo da cláusula de barreira. */
  barradas: string[]
  avisos: string[]
  /** Empate que o regimento precisa decidir: não grava eleitos. */
  empate: boolean
}

const porVotos = (a: ChapaApuracao, b: ChapaApuracao) => b.votos - a.votos || a.inscritaEm.localeCompare(b.inscritaEm)

/** Barreira: só disputa vaga proporcional a chapa com ao menos X% dos votos válidos (votos nas chapas). */
export function aplicarBarreira<T extends { id: string; votos: number }>(chapas: T[], barreira: number): { ficam: T[]; barradas: T[] } {
  if (barreira <= 0) return { ficam: chapas, barradas: [] }
  const total = chapas.reduce((s, c) => s + c.votos, 0)
  if (!total) return { ficam: chapas, barradas: [] }
  const ficam = chapas.filter((c) => (c.votos / total) * 100 >= barreira - 1e-9)
  return { ficam, barradas: chapas.filter((c) => !ficam.includes(c)) }
}

type Bancada = { chapa: ChapaApuracao; votos: number; eleitos: MembroApuracao[]; lista: MembroApuracao[] }

/**
 * A paridade vale para a composição inteira, não só dentro de cada chapa: com
 * 3 vagas numa chapa (mínimo 1) e 1 na outra (mínimo 0), o arredondamento
 * pode deixar 1 mulher em 4 cadeiras. Enquanto faltar gente de um gênero, a
 * maior bancada que ainda tem alguém dele na lista troca: sai o último eleito
 * do outro gênero, entra o primeiro não eleito do gênero em falta, ambos
 * pela ordem da chapa. As cadeiras de cada chapa não mudam.
 */
export function ajustarParidadeGlobal(bancadas: Bancada[], percentual: number): string[] {
  const total = bancadas.reduce((n, b) => n + b.eleitos.length, 0)
  const minimo = minimoPorGenero(total, percentual)
  const avisos: string[] = []
  if (!minimo) return avisos
  const conta = (g: "feminino" | "masculino") => bancadas.reduce((n, b) => n + b.eleitos.filter((m) => normalizarGenero(m.genero) === g).length, 0)
  for (const falta of ["feminino", "masculino"] as const) {
    const outro = falta === "feminino" ? "masculino" : "feminino"
    while (conta(falta) < minimo) {
      if (conta(outro) - 1 < minimo) break
      const candidatas = bancadas
        .map((b) => {
          const eleitos = new Set(b.eleitos.map((m) => m.participanteId))
          const entra = b.lista.find((m) => !eleitos.has(m.participanteId) && normalizarGenero(m.genero) === falta)
          const sai = [...b.eleitos].reverse().find((m) => normalizarGenero(m.genero) === outro)
          return { b, entra, sai }
        })
        .filter((x) => x.entra && x.sai)
        .sort((a, b) => b.b.eleitos.length - a.b.eleitos.length || b.b.votos - a.b.votos)
      const t = candidatas[0]
      if (!t?.entra || !t.sai) break
      t.b.eleitos = [...t.b.eleitos.filter((m) => m !== t.sai), t.entra].sort((a, b) => a.ordem - b.ordem)
      avisos.push(`Paridade na composição: o mínimo é de ${minimo} de cada gênero em ${total}; numa chapa, a vaga do último eleito passou ao próximo da lista.`)
    }
    if (conta(falta) < minimo) avisos.push(`Paridade na composição: não houve candidatos bastantes nas chapas eleitas para o mínimo de ${minimo} de cada gênero em ${total}.`)
  }
  return avisos
}

function apurarChapas(r: RegrasEleicaoB, chapas: ChapaApuracao[], saida: ResultadoApuracao) {
  const { ficam, barradas } = r.apuracao === "proporcional" ? aplicarBarreira(chapas, r.barreira) : { ficam: chapas, barradas: [] }
  saida.barradas = barradas.map((c) => c.id)
  if (barradas.length) saida.avisos.push(`${barradas.length} chapa(s) abaixo da cláusula de barreira de ${r.barreira}% não disputam vagas.`)
  const criterio = r.apuracao === "proporcional" ? "proporcional" : "maioria"
  const tit = dividirVagas(ficam, r.vagas, criterio)
  if (tit.aviso) saida.avisos.push(tit.aviso)
  if (tit.empate && criterio === "maioria") {
    saida.empate = true
    return
  }
  const sup = r.suplentes > 0 ? dividirVagas(ficam, r.suplentes, criterio) : { vagas: new Map<string, number>() }
  const bancadasT: Bancada[] = []
  const bancadasS: Bancada[] = []
  for (const c of chapas) {
    const vt = tit.vagas.get(c.id) ?? 0
    const vs = sup.vagas.get(c.id) ?? 0
    saida.vagas.set(c.id, { titulares: vt, suplentes: vs })
    const ordem = (cond: "titular" | "suplente") =>
      c.membros
        .filter((m) => m.condicao === cond)
        .sort((a, b) => a.ordem - b.ordem)
        .map((m) => ({ ...m, id: m.participanteId }))
    const t = eleitosComParidade(ordem("titular"), vt, r.paridade)
    const s = eleitosComParidade(ordem("suplente"), vs, r.paridade)
    bancadasT.push({ chapa: c, votos: c.votos, eleitos: t.eleitos, lista: ordem("titular") })
    bancadasS.push({ chapa: c, votos: c.votos, eleitos: s.eleitos, lista: ordem("suplente") })
    if (vt > 0 && t.pulados.length)
      saida.avisos.push(`Paridade: ${t.pulados.length} titular(es) de uma chapa ficaram de fora para garantir o mínimo de cada gênero.`)
    if (t.aviso) saida.avisos.push(t.aviso)
  }
  const avT = ajustarParidadeGlobal(bancadasT, r.paridade)
  const avS = ajustarParidadeGlobal(bancadasS, r.paridade)
  saida.avisos.push(...[...new Set(avT)], ...[...new Set(avS)].map((a) => a.replace("Paridade na composição", "Paridade entre os suplentes")))
  for (const b of bancadasT) for (const m of b.eleitos) saida.eleitos.set(m.participanteId, "titular")
  for (const b of bancadasS) for (const m of b.eleitos) saida.eleitos.set(m.participanteId, "suplente")
}

/**
 * Individual: cada candidatura é uma chapa de uma pessoa. Os mais votados, com
 * paridade; os seguintes, suplentes. Como na chapa, quem não teve voto não leva
 * vaga (nem de suplente): com menos votados que vagas, a vaga fica sem preencher.
 */
function apurarIndividual(lista: ChapaApuracao[], vagas: number, suplentes: number, paridade: number, saida: ResultadoApuracao, rotulo = "") {
  const ordenada = [...lista].sort(porVotos).filter((c) => c.membros.length > 0 && c.votos > 0)
  const pessoas = ordenada.map((c) => ({ id: c.id, genero: c.membros[0].genero, chapa: c }))
  const preenchiveis = Math.min(vagas, pessoas.length)
  if (preenchiveis < vagas)
    saida.avisos.push(`${rotulo}Só ${pessoas.length} candidatura(s) tiveram voto para ${vagas} vaga(s): ${vagas - preenchiveis} vaga(s) ficam sem preencher.`)
  if (ordenada.length > vagas && vagas > 0) {
    const ultimo = ordenada[vagas - 1]
    const proximo = ordenada[vagas]
    if (ultimo && proximo && ultimo.votos === proximo.votos && ultimo.votos > 0)
      saida.avisos.push(`${rotulo}Empate em ${ultimo.votos} voto(s) na última vaga: desempatou pela inscrição mais antiga; confira o regimento.`)
  }
  const t = eleitosComParidade(pessoas, preenchiveis, paridade)
  if (t.aviso) saida.avisos.push(rotulo + t.aviso)
  if (t.pulados.length && t.eleitos.length === preenchiveis) saida.avisos.push(`${rotulo}Paridade: ${t.pulados.length} candidatura(s) mais votada(s) ficaram de fora para o mínimo de cada gênero.`)
  const eleitos = new Set(t.eleitos.map((p) => p.id))
  const restantes = pessoas.filter((p) => !eleitos.has(p.id))
  const s = eleitosComParidade(restantes, Math.min(suplentes, restantes.length), paridade)
  for (const c of lista) {
    const titular = eleitos.has(c.id)
    const suplente = s.eleitos.some((p) => p.id === c.id)
    saida.vagas.set(c.id, { titulares: titular ? 1 : 0, suplentes: suplente ? 1 : 0 })
    if (c.membros[0]) {
      if (titular) saida.eleitos.set(c.membros[0].participanteId, "titular")
      else if (suplente) saida.eleitos.set(c.membros[0].participanteId, "suplente")
    }
  }
}

/**
 * Apura a eleição a partir dos votos de cada chapa (já somados das urnas).
 * Chapa: majoritária ou proporcional com barreira, paridade dentro da chapa.
 * Individual: os mais votados. Por segmento: cada segmento elege as suas
 * vagas entre os candidatos dele (o número de suplentes vale por segmento).
 */
export function apurar(r: RegrasEleicaoB, chapas: ChapaApuracao[], nomeSegmento: (id: string) => string = (id) => id): ResultadoApuracao {
  const saida: ResultadoApuracao = { vagas: new Map(), eleitos: new Map(), barradas: [], avisos: [], empate: false }
  if (!chapas.length) {
    saida.avisos.push("Nenhuma candidatura concorrendo.")
    return saida
  }
  if (r.porSegmento) {
    const porSeg = new Map<string, ChapaApuracao[]>()
    for (const c of chapas) {
      const u = c.membros[0]?.unidadeId ?? ""
      porSeg.set(u, [...(porSeg.get(u) ?? []), c])
    }
    for (const [u, lista] of porSeg) {
      const vagas = u ? Number(r.vagasSegmento[u] ?? 0) : 0
      if (!vagas) {
        saida.avisos.push(`${u ? nomeSegmento(u) : "Sem segmento"}: sem vagas definidas; ninguém eleito.`)
        for (const c of lista) saida.vagas.set(c.id, { titulares: 0, suplentes: 0 })
        continue
      }
      apurarIndividual(lista, vagas, r.suplentes, r.paridade, saida, `${nomeSegmento(u)}: `)
    }
    return saida
  }
  if (r.candidatura === "individual") apurarIndividual(chapas, r.vagas, r.suplentes, r.paridade, saida)
  else apurarChapas(r, chapas, saida)
  return saida
}

/** Soma os votos das urnas apuradas por chapa. */
export function somarUrnas(votos: { urnaId: string; chapaId: string; votos: number }[], apuradas: Set<string>): Map<string, number> {
  const m = new Map<string, number>()
  for (const v of votos) if (apuradas.has(v.urnaId)) m.set(v.chapaId, (m.get(v.chapaId) ?? 0) + v.votos)
  return m
}

// ── Urna ────────────────────────────────────────────────────────────────────

/**
 * Confere a apuração de uma urna: as cédulas encontradas batem com quem
 * votou nela e com a soma de votos, brancos e nulos? Diferença não impede
 * gravar (o regimento decide), mas vai para a ata.
 */
export function conferirUrna(d: { cedulas: number; votantes: number | null; votosNasChapas: number; brancos: number; nulos: number }): string[] {
  const problemas: string[] = []
  const soma = d.votosNasChapas + d.brancos + d.nulos
  if (soma !== d.cedulas) problemas.push(`A soma de votos, brancos e nulos (${soma}) não bate com as ${d.cedulas} cédula(s) encontradas.`)
  if (d.votantes !== null && d.votantes !== d.cedulas) problemas.push(`${d.votantes} pessoa(s) votaram nesta urna, mas há ${d.cedulas} cédula(s).`)
  return problemas
}

export type PedidoVotoUrna = {
  votaEleicao: boolean
  votoSoSubstituindo: boolean
  emExercicio: boolean
  credenciado: boolean
  jaVotou: boolean
  segmentoUrna: string | null
  segmentoPessoa: string | null
  urnaAberta: boolean
  /** Motivo da suspensão do voto (impugnação aberta, Fase 9). */
  suspenso?: string | null
}

/** Pode votar nesta urna? Diz o motivo quando não pode. */
export function podeVotarNaUrna(p: PedidoVotoUrna): { pode: boolean; motivo?: string } {
  if (!p.urnaAberta) return { pode: false, motivo: "A urna não está aberta." }
  if (!p.votaEleicao && !p.votoSoSubstituindo) return { pode: false, motivo: "O papel desta pessoa no congresso não vota em eleição." }
  if (p.votoSoSubstituindo && !p.emExercicio) return { pode: false, motivo: "Suplente vota só depois de assumir a vaga de um titular." }
  if (!p.emExercicio) return { pode: false, motivo: "O lugar desta pessoa foi assumido por um suplente." }
  if (!p.credenciado) return { pode: false, motivo: "Ainda não foi credenciada." }
  if (p.suspenso) return { pode: false, motivo: p.suspenso }
  if (p.jaVotou) return { pode: false, motivo: "Já votou nesta eleição." }
  if (p.segmentoUrna && p.segmentoUrna !== p.segmentoPessoa) return { pode: false, motivo: "Esta urna é de outro segmento." }
  return { pode: true }
}

// ── Modo "participa" ────────────────────────────────────────────────────────

export type ResultadoTese = "pendente" | "aprovada" | "aprovada_alterada" | "rejeitada" | "nao_apreciada" | "retirada"

export const ROTULO_TESE: Record<ResultadoTese, string> = {
  pendente: "Aguardando",
  aprovada: "Aprovada",
  aprovada_alterada: "Aprovada com alteração",
  rejeitada: "Rejeitada",
  nao_apreciada: "Não apreciada",
  retirada: "Retirada",
}

/**
 * Quem está na delegação (modo "participa"): inscrito ou confirmado. A inclusão
 * entra como inscrito e a ficha de indicação já lista os dois; o relato, o
 * contador e a lista de quem falta seguem a mesma regra.
 */
export function naDelegacao(situacao: string | null | undefined): boolean {
  return situacao === "inscrito" || situacao === "confirmado"
}

/** Resumo das teses levadas: quantas aprovadas (inteiras ou alteradas) do que foi apreciado. */
export function resumoTeses(rs: ResultadoTese[]) {
  const aprovadas = rs.filter((r) => r === "aprovada" || r === "aprovada_alterada").length
  const apreciadas = rs.filter((r) => r !== "pendente" && r !== "nao_apreciada" && r !== "retirada").length
  return { total: rs.length, aprovadas, apreciadas, pendentes: rs.filter((r) => r === "pendente").length }
}

/** Separa um texto colado em teses: uma por parágrafo, sem a numeração do começo. */
export function separarTeses(texto: string): string[] {
  return texto
    .split(/\n\s*\n|\r\n\s*\r\n/)
    .map((t) => t.replace(/\s+/g, " ").trim().replace(/^\s*(?:tese\s+)?\d+\s*[:.)\-–—]\s+/i, ""))
    .filter((t) => t.length >= 3)
}
