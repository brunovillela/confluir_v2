/**
 * ACOMPANHAMENTO DA CAMPANHA DE OPOSIÇÃO (08/12/2026): as contas puras do
 * gráfico dia a dia, do ritmo, da contagem regressiva e da área dos
 * avaliadores. Sem banco aqui — lib/db/oposicao-acompanhamento.ts lê e entrega.
 *
 * Os dias são de calendário no fuso de São Paulo (um registro às 22h de SP é
 * do dia, não do seguinte em UTC). O prazo vale até o fim do dia `prazo_fim`
 * (a mesma régua de `estadoPrazo`).
 */

const FUSO = "America/Sao_Paulo"

/** Dia (AAAA-MM-DD) de um instante, em SP. */
export function diaSPDe(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat("en-CA", { timeZone: FUSO }).format(d)
}

/** Dia seguinte (AAAA-MM-DD), sem fuso: aritmética de calendário. */
export function proximoDia(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + 1)
  return d.toISOString().slice(0, 10)
}

/** Dias entre duas datas, inclusive (2026-11-23 a 2026-11-23 = 1). 0 se fim < início. */
export function diasInclusive(inicio: string, fim: string): number {
  const a = Date.parse(`${inicio}T12:00:00Z`)
  const b = Date.parse(`${fim}T12:00:00Z`)
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return 0
  return Math.round((b - a) / 86_400_000) + 1
}

/** "2026-11-23" → "23/11". */
export function rotuloDia(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

/**
 * Média de oposições por dia: total (sem desistentes) ÷ dias corridos do
 * início do prazo até hoje (ou até o fim do prazo, se já passou), inclusive.
 * null quando não há prazo ou o prazo ainda não começou.
 */
export function ritmoDaCampanha(
  total: number,
  prazoInicio: string | null,
  prazoFim: string | null,
  hoje: string
): { porDia: number; dias: number } | null {
  if (!prazoInicio) return null
  const ini = prazoInicio.slice(0, 10)
  const fim = prazoFim && prazoFim.slice(0, 10) < hoje ? prazoFim.slice(0, 10) : hoje
  const dias = diasInclusive(ini, fim)
  if (dias <= 0) return null
  return { porDia: total / dias, dias }
}

/** "12,3" / "1.284" — uma casa abaixo de 100, inteiro acima. */
export function formatarRitmo(v: number): string {
  return v.toLocaleString("pt-BR", { maximumFractionDigits: v < 100 ? 1 : 0 })
}

export type RegistroDia = { confirmadoEm: string | null; filiado: boolean }

export type SerieDiaria = {
  dias: string[]
  filiados: number[]
  naoFiliados: number[]
  acumulado: number[]
  /** Registros sem data (legado do Bubble): não entram no gráfico. */
  semData: number
}

/**
 * Registros por dia, com todos os dias do intervalo (zeros incluídos). O
 * eixo vai do início do prazo até hoje (ou até o fim do prazo), e se estica
 * para cobrir registro fora dele — nada some do gráfico.
 */
export function serieDiaria(
  registros: RegistroDia[],
  prazoInicio: string | null,
  prazoFim: string | null,
  hoje: string
): SerieDiaria {
  const fil = new Map<string, number>()
  const nao = new Map<string, number>()
  let semData = 0
  let menor: string | null = null
  let maior: string | null = null
  for (const r of registros) {
    const d = diaSPDe(r.confirmadoEm)
    if (!d) {
      semData++
      continue
    }
    const m = r.filiado ? fil : nao
    m.set(d, (m.get(d) ?? 0) + 1)
    if (!menor || d < menor) menor = d
    if (!maior || d > maior) maior = d
  }
  let ini = prazoInicio?.slice(0, 10) ?? menor
  let fim = prazoFim && prazoFim.slice(0, 10) < hoje ? prazoFim.slice(0, 10) : hoje
  if (menor && ini && menor < ini) ini = menor
  if (maior && maior > fim) fim = maior
  const vazio: SerieDiaria = { dias: [], filiados: [], naoFiliados: [], acumulado: [], semData }
  if (!ini || fim < ini) return vazio
  const dias: string[] = []
  for (let d = ini; d <= fim && dias.length < 400; d = proximoDia(d)) dias.push(d)
  const filiados = dias.map((d) => fil.get(d) ?? 0)
  const naoFiliados = dias.map((d) => nao.get(d) ?? 0)
  let soma = 0
  const acumulado = dias.map((_, i) => (soma += filiados[i] + naoFiliados[i]))
  return { dias, filiados, naoFiliados, acumulado, semData }
}

/** Instante em que o prazo começa e termina (fim do dia, SP; o Brasil não tem horário de verão desde 2019). */
export function limitesDoPrazo(prazoInicio: string | null, prazoFim: string | null) {
  return {
    abreEm: prazoInicio ? Date.parse(`${prazoInicio.slice(0, 10)}T00:00:00-03:00`) : null,
    fechaEm: prazoFim ? Date.parse(`${prazoFim.slice(0, 10)}T23:59:59.999-03:00`) : null,
  }
}

export type Contagem = { dias: number; horas: number; minutos: number; segundos: number }

export function decompor(ms: number): Contagem {
  const t = Math.max(0, Math.floor(ms / 1000))
  return {
    dias: Math.floor(t / 86_400),
    horas: Math.floor((t % 86_400) / 3600),
    minutos: Math.floor((t % 3600) / 60),
    segundos: t % 60,
  }
}

/** Frase curta para os cartões da lista: "faltam 26 dias", "último dia", "abre em 3 dias". */
export function fraseDoPrazo(prazoInicio: string | null, prazoFim: string | null, hoje: string): string | null {
  if (!prazoInicio || !prazoFim) return null
  const ini = prazoInicio.slice(0, 10)
  const fim = prazoFim.slice(0, 10)
  if (hoje < ini) {
    const n = diasInclusive(hoje, ini) - 1
    return n === 1 ? "abre amanhã" : `abre em ${n} dias`
  }
  if (hoje > fim) return null
  const n = diasInclusive(hoje, fim) - 1
  if (n === 0) return "último dia"
  return n === 1 ? "termina amanhã" : `faltam ${n} dias`
}

// ── Avaliadores ────────────────────────────────────────────────────────────

export type OpositorAvaliacao = {
  situacao: string
  avaliadorId: string | null
  /** avaliacao_data (DATE). */
  avaliadaEm: string | null
  confirmadoEm: string | null
}

export type EventoAvaliacao = {
  usuarioId: string | null
  criadoEm: string
  aprovada: boolean
  /** Avaliação em lote (o evento leva o detalhe do lote). */
  lote: boolean
}

export type LinhaAvaliador = {
  usuarioId: string | null
  /** Decisões vigentes desta pessoa (a situação de hoje da oposição). */
  aprovadas: number
  reprovadas: number
  total: number
  /** Ações registradas na trilha (inclui reavaliações e lotes). */
  hoje: number
  ultimos7: number
  emLote: number
  diasAtivos: number
  /** Média de avaliações por dia em que avaliou. */
  porDiaAtivo: number
  primeira: string | null
  ultima: string | null
}

export type ResumoAvaliacao = {
  fila: number
  aguardandoDocumento: number
  /** Desde quando espera a oposição mais antiga da fila (instante). */
  maisAntigaDesde: string | null
  avaliadas: number
  /** Avaliações por dia nos últimos 7 dias (trilha). */
  ritmo7: number
  /** Dias para zerar a fila no ritmo dos últimos 7 dias (null = sem ritmo). */
  diasParaZerar: number | null
  /** Mediana, em horas, do registro à primeira avaliação (trilha). */
  esperaMedianaHoras: number | null
  avaliadores: LinhaAvaliador[]
  /** Avaliações por dia (trilha), para o gráfico. */
  dias: string[]
  porDia: number[]
}

function mediana(v: number[]): number | null {
  if (!v.length) return null
  const o = [...v].sort((a, b) => a - b)
  const m = Math.floor(o.length / 2)
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2
}

/**
 * O retrato da avaliação. As decisões de cada pessoa vêm de
 * `avaliacao_avaliador_id` (batem com os grandes números); a trilha
 * (`oposicao_eventos`) dá o tempo: hoje, 7 dias, dias ativos, lote e espera.
 * Não existe fila por pessoa: a fila é da campanha.
 */
export function resumoAvaliacao(
  opositores: (OpositorAvaliacao & { id: string })[],
  eventos: (EventoAvaliacao & { opositorId: string | null })[],
  hoje: string
): ResumoAvaliacao {
  const porPessoa = new Map<string, LinhaAvaliador>()
  const chave = (id: string | null) => id ?? "—"
  const linha = (id: string | null) => {
    let l = porPessoa.get(chave(id))
    if (!l) {
      l = { usuarioId: id, aprovadas: 0, reprovadas: 0, total: 0, hoje: 0, ultimos7: 0, emLote: 0, diasAtivos: 0, porDiaAtivo: 0, primeira: null, ultima: null }
      porPessoa.set(chave(id), l)
    }
    return l
  }
  let fila = 0
  let aguardandoDocumento = 0
  let maisAntigaDesde: string | null = null
  let avaliadas = 0
  const registro = new Map<string, string>()
  for (const o of opositores) {
    if (o.confirmadoEm) registro.set(o.id, o.confirmadoEm)
    if (o.situacao === "nao_avaliada") {
      fila++
      if (o.confirmadoEm && (!maisAntigaDesde || o.confirmadoEm < maisAntigaDesde)) maisAntigaDesde = o.confirmadoEm
    } else if (o.situacao === "aguardando_documento") aguardandoDocumento++
    else if (o.situacao === "aprovada" || o.situacao === "reprovada") {
      avaliadas++
      const l = linha(o.avaliadorId)
      if (o.situacao === "aprovada") l.aprovadas++
      else l.reprovadas++
      l.total++
    }
  }

  // Trilha: o tempo de cada pessoa e a espera do trabalhador.
  let inicio7 = hoje
  for (let i = 0; i < 6; i++) inicio7 = diaAnterior(inicio7)
  const diasPorPessoa = new Map<string, Set<string>>()
  const porDiaMapa = new Map<string, number>()
  const primeiraAvaliacao = new Map<string, string>()
  const acoesPorPessoa = new Map<string, number>()
  let total7 = 0
  for (const e of eventos) {
    const d = diaSPDe(e.criadoEm)
    if (!d) continue
    const l = linha(e.usuarioId)
    acoesPorPessoa.set(chave(e.usuarioId), (acoesPorPessoa.get(chave(e.usuarioId)) ?? 0) + 1)
    if (d === hoje) l.hoje++
    if (d >= inicio7 && d <= hoje) {
      l.ultimos7++
      total7++
    }
    if (e.lote) l.emLote++
    if (!l.primeira || e.criadoEm < l.primeira) l.primeira = e.criadoEm
    if (!l.ultima || e.criadoEm > l.ultima) l.ultima = e.criadoEm
    const set = diasPorPessoa.get(chave(e.usuarioId)) ?? new Set<string>()
    set.add(d)
    diasPorPessoa.set(chave(e.usuarioId), set)
    porDiaMapa.set(d, (porDiaMapa.get(d) ?? 0) + 1)
    if (e.opositorId) {
      const p = primeiraAvaliacao.get(e.opositorId)
      if (!p || e.criadoEm < p) primeiraAvaliacao.set(e.opositorId, e.criadoEm)
    }
  }
  for (const [k, l] of porPessoa) {
    l.diasAtivos = diasPorPessoa.get(k)?.size ?? 0
    l.porDiaAtivo = l.diasAtivos ? (acoesPorPessoa.get(k) ?? 0) / l.diasAtivos : 0
  }

  const esperas: number[] = []
  for (const [id, quando] of primeiraAvaliacao) {
    const reg = registro.get(id)
    if (!reg) continue
    const h = (Date.parse(quando) - Date.parse(reg)) / 3_600_000
    if (h >= 0) esperas.push(h)
  }

  const diasOrdenados = [...porDiaMapa.keys()].sort()
  const dias: string[] = []
  if (diasOrdenados.length) {
    const fim = diasOrdenados[diasOrdenados.length - 1] > hoje ? diasOrdenados[diasOrdenados.length - 1] : hoje
    for (let d = diasOrdenados[0]; d <= fim && dias.length < 400; d = proximoDia(d)) dias.push(d)
  }

  const ritmo7 = total7 / 7
  return {
    fila,
    aguardandoDocumento,
    maisAntigaDesde,
    avaliadas,
    ritmo7,
    diasParaZerar: fila === 0 ? 0 : ritmo7 > 0 ? Math.ceil(fila / ritmo7) : null,
    esperaMedianaHoras: mediana(esperas),
    avaliadores: [...porPessoa.values()].sort((a, b) => b.total - a.total || b.ultimos7 - a.ultimos7),
    dias,
    porDia: dias.map((d) => porDiaMapa.get(d) ?? 0),
  }
}

function diaAnterior(dia: string): string {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** "3 h", "1,5 dia" — para a espera mediana. */
export function formatarEspera(horas: number): string {
  if (horas < 1) return `${Math.max(1, Math.round(horas * 60))} min`
  if (horas < 48) return `${Math.round(horas).toLocaleString("pt-BR")} h`
  return `${(horas / 24).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} dias`
}
