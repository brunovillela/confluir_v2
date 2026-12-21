/**
 * Retrospectiva do ano — CÁLCULO PURO (sem banco, sem relógio, sem horário).
 *
 * Entra a lista de ações do ano da entidade (cada uma com quem fez, o DIA e a
 * fonte), o público e os marcos; sai um resumo por pessoa, que é o que se
 * grava e o que a tela lê. As regras vêm de ./config.ts.
 *
 * Nada aqui compara pessoas entre si: a pessoa só é comparada consigo mesma
 * (mês mais intenso, semana mais intensa) e com a proporção agregada do
 * público (perfil). Os números da entidade são totais.
 */
import {
  FONTES,
  METRICAS,
  METRICAS_NO_CARD,
  NUMEROS_DA_ENTIDADE,
  PERFIL_DA_CATEGORIA,
  REGRAS,
  VERSAO_RESUMO,
  type Categoria,
  type FonteId,
  type MetricaId,
  type Modulo,
  type NumeroAgregadoId,
  type NumeroEntidadeId,
  type PerfilId,
} from "./config"

/** Uma ação: quem (pode faltar), o dia (AAAA-MM-DD) e de onde veio. */
export type Acao = {
  usuarioId: string | null
  dia: string
  fonte: FonteId
  filiadoId?: string | null
}

export type Marco = { titulo: string; inicio: string; fim: string }

/** `admissao` (AAAA-MM-DD): a do vínculo de trabalho ativo, para o tempo de casa. */
export type Pessoa = { id: string; nome: string; admissao?: string | null }

export type ResumoRetrospectiva = {
  versao: number
  ano: number
  nome: string
  /** Abaixo do piso: sem curiosidades e sem marco (números e perfil seguem). */
  abaixoDoPiso: boolean
  /** Tempo de casa no ano da edição (0 = o primeiro ano); sem admissão, null. */
  casa: { anos: number } | null
  entidade: { id: NumeroEntidadeId; valor: number }[]
  metricas: { id: MetricaId; valor: number }[]
  curiosidades: {
    mesMaisIntenso: { mes: number; acoes: number } | null
    primeiraAcao: { dia: string; fonte: FonteId } | null
    moduloMaisUsado: { modulo: Modulo; acoes: number } | null
  }
  /** Card 5: o marco que coincide com a semana mais intensa; sem coincidência, null (card omitido). */
  marco: { titulo: string; inicio: string; fim: string; semana: string } | null
  perfil: PerfilId
}

const DIA = /^\d{4}-\d{2}-\d{2}$/

/** Segunda-feira (AAAA-MM-DD) da semana do dia — calendário puro, em UTC. */
export function inicioDaSemana(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`)
  const dow = (d.getUTCDay() + 6) % 7 // segunda = 0
  d.setUTCDate(d.getUTCDate() - dow)
  return d.toISOString().slice(0, 10)
}

function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Ações válidas do ano: dia bem formado, dentro do ano e não depois de `ate`. */
export function filtrarDoAno(acoes: readonly Acao[], ano: number, ate: string): Acao[] {
  const de = `${ano}-01-01`
  const fim = `${ano}-12-31` < ate ? `${ano}-12-31` : ate
  return acoes.filter((a) => DIA.test(a.dia) && a.dia >= de && a.dia <= fim)
}

function valorMetrica(id: MetricaId, acoes: readonly Acao[]): number {
  const m = METRICAS[id]
  const daMetrica = acoes.filter((a) => m.fontes.includes(a.fonte))
  if (m.tipo === "contagem") return daMetrica.length
  return new Set(daMetrica.map((a) => a.filiadoId).filter(Boolean)).size
}

function contarPor<T extends string | number>(itens: readonly T[]): Map<T, number> {
  const m = new Map<T, number>()
  for (const i of itens) m.set(i, (m.get(i) ?? 0) + 1)
  return m
}

/** O maior; no empate, o primeiro na ordem natural da chave (o mais cedo). */
function maior<T extends string | number>(contagem: Map<T, number>): { chave: T; n: number } | null {
  let melhor: { chave: T; n: number } | null = null
  for (const [chave, n] of [...contagem].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    if (!melhor || n > melhor.n) melhor = { chave, n }
  }
  return melhor
}

function proporcoes(acoes: readonly Acao[]): Map<Categoria, number> {
  const total = acoes.length
  const m = new Map<Categoria, number>()
  if (total === 0) return m
  for (const [cat, n] of contarPor(acoes.map((a) => FONTES[a.fonte].categoria))) m.set(cat, n / total)
  return m
}

/**
 * Perfil pela PROPORÇÃO: a categoria em que a fatia da pessoa mais supera a
 * fatia da entidade (razão), desde que seja relevante para a pessoa
 * (participação mínima) e se destaque o bastante. Senão, Curinga.
 */
export function escolherPerfil(
  daPessoa: Map<Categoria, number>,
  daEntidade: Map<Categoria, number>
): PerfilId {
  let melhor: { cat: Categoria; razao: number } | null = null
  for (const [cat, fatia] of daPessoa) {
    const base = daEntidade.get(cat) ?? 0
    if (fatia < REGRAS.perfil.participacaoMinima || base <= 0) continue
    const razao = fatia / base
    if (razao < REGRAS.perfil.destaqueMinimo) continue
    if (!melhor || razao > melhor.razao) melhor = { cat, razao }
  }
  return melhor ? PERFIL_DA_CATEGORIA[melhor.cat] : "curinga"
}

export function abaixoDoPiso(acoes: readonly Acao[]): boolean {
  const noPiso = acoes.filter((a) => FONTES[a.fonte].contaNoPiso)
  const meses = new Set(noPiso.map((a) => a.dia.slice(0, 7))).size
  return noPiso.length < REGRAS.piso.acoes || meses < REGRAS.piso.meses
}

/** O marco que cruza a semana [segunda, domingo]; havendo vários, o de maior sobreposição. */
export function marcoDaSemana(semana: string, marcos: readonly Marco[]): Marco | null {
  const fim = somarDias(semana, 6)
  let melhor: { marco: Marco; dias: number } | null = null
  for (const m of marcos) {
    if (!DIA.test(m.inicio) || !DIA.test(m.fim)) continue
    const de = m.inicio > semana ? m.inicio : semana
    const ate = m.fim < fim ? m.fim : fim
    if (de > ate) continue
    const dias = (Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000 + 1
    if (!melhor || dias > melhor.dias) melhor = { marco: m, dias }
  }
  return melhor?.marco ?? null
}

/**
 * Calcula os resumos do público. `acoes` são TODAS as ações da entidade no
 * ano (qualquer autor): servem aos números da entidade; as do público formam
 * a proporção de referência do perfil.
 */
export function calcularRetrospectiva(entrada: {
  ano: number
  /** Último dia considerado (AAAA-MM-DD): nada depois dele conta. */
  ate: string
  acoes: readonly Acao[]
  publico: readonly Pessoa[]
  marcos: readonly Marco[]
  /** Totais da entidade que não vêm de ações de pessoas (ex.: votos). */
  agregados?: Partial<Record<NumeroAgregadoId, number>>
}): Map<string, ResumoRetrospectiva> {
  const doAno = filtrarDoAno(entrada.acoes, entrada.ano, entrada.ate)
  const ids = new Set(entrada.publico.map((p) => p.id))
  const doPublico = doAno.filter((a) => a.usuarioId && ids.has(a.usuarioId))

  // Número zerado não vai para o card ("0 votos" não celebra nada).
  const entidade = NUMEROS_DA_ENTIDADE.map((id) => ({
    id,
    valor: id in METRICAS ? valorMetrica(id as MetricaId, doAno) : (entrada.agregados?.[id as NumeroAgregadoId] ?? 0),
  })).filter((e) => e.valor > 0)
  const proporcaoEntidade = proporcoes(doPublico)

  const porPessoa = new Map<string, Acao[]>()
  for (const a of doPublico) {
    const lista = porPessoa.get(a.usuarioId!) ?? []
    lista.push(a)
    porPessoa.set(a.usuarioId!, lista)
  }

  const saida = new Map<string, ResumoRetrospectiva>()
  for (const pessoa of entrada.publico) {
    const minhas = porPessoa.get(pessoa.id) ?? []
    // Sem nenhum registro no ano, não há retrospectiva (nada nela seria da pessoa).
    if (minhas.length === 0) continue
    const piso = abaixoDoPiso(minhas)

    const metricas = (Object.keys(METRICAS) as MetricaId[])
      .map((id) => ({ id, valor: valorMetrica(id, minhas) }))
      .filter((m) => m.valor > 0)
      .sort((a, b) => b.valor - a.valor)
      .slice(0, METRICAS_NO_CARD)

    const mes = maior(contarPor(minhas.map((a) => Number(a.dia.slice(5, 7)))))
    const primeira = [...minhas].sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : 0))[0]
    const modulo = maior(contarPor(minhas.map((a) => FONTES[a.fonte].modulo)))
    const semana = maior(contarPor(minhas.map((a) => inicioDaSemana(a.dia))))
    const marco = semana ? marcoDaSemana(semana.chave, entrada.marcos) : null

    saida.set(pessoa.id, {
      versao: VERSAO_RESUMO,
      ano: entrada.ano,
      nome: pessoa.nome,
      abaixoDoPiso: piso,
      casa: tempoDeCasa(pessoa.admissao, entrada.ano, entrada.ate),
      entidade,
      metricas,
      curiosidades: piso
        ? { mesMaisIntenso: null, primeiraAcao: null, moduloMaisUsado: null }
        : {
            mesMaisIntenso: mes ? { mes: mes.chave, acoes: mes.n } : null,
            primeiraAcao: primeira ? { dia: primeira.dia, fonte: primeira.fonte } : null,
            moduloMaisUsado: modulo ? { modulo: modulo.chave, acoes: modulo.n } : null,
          },
      marco: !piso && marco && semana ? { titulo: marco.titulo, inicio: marco.inicio, fim: marco.fim, semana: semana.chave } : null,
      perfil: escolherPerfil(proporcoes(minhas), proporcaoEntidade),
    })
  }
  return saida
}

/** Anos de casa completados no ano da edição; admitido no próprio ano = 0. */
export function tempoDeCasa(admissao: string | null | undefined, ano: number, ate: string): { anos: number } | null {
  if (!admissao || !DIA.test(admissao) || admissao > ate) return null
  const anos = ano - Number(admissao.slice(0, 4))
  return anos >= 0 ? { anos } : null
}

/** Totais para a tela de Gestão — nunca por pessoa. */
export function totaisDaEdicao(resumos: Iterable<ResumoRetrospectiva>): { pessoas: number; abaixoDoPiso: number } {
  let pessoas = 0
  let abaixo = 0
  for (const r of resumos) {
    pessoas++
    if (r.abaixoDoPiso) abaixo++
  }
  return { pessoas, abaixoDoPiso: abaixo }
}
