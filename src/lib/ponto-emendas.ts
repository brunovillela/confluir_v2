/**
 * EMENDAS DE FERIADO (01/12/2026). Módulo puro: as sugestões de emenda e a
 * conta da compensação de cada funcionário.
 *
 * Emenda: o dia de trabalho "ilhado" entre um feriado (ou abono concedido) e o
 * fim de semana — ex.: a sexta depois do Corpus Christi, a segunda antes de
 * uma terça de feriado. A entidade libera o dia e a pessoa compensa as horas
 * dele em minutos a mais por dia, nos dias úteis que sobram no período:
 *
 *   dias úteis líquidos = dias de trabalho da jornada no período (dentro do
 *                         vínculo) − feriados − abonos − emendas − férias
 *   minutos por dia     = minutos das emendas ÷ dias úteis líquidos (para cima)
 *
 * Férias: os dias corridos configurados (padrão 30), proporcionais ao tempo de
 * vínculo no período, convertidos em dias úteis pela proporção de dias úteis
 * da pessoa no período.
 */

export type DiaJornadaCarga = { dia_semana: number; minutos: number }

/** Jornada padrão quando a pessoa não tem jornada vinculada: segunda a sexta, 8 h. */
export const JORNADA_PADRAO: DiaJornadaCarga[] = [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, minutos: 480 }))

const DIA = 86_400_000
const t = (iso: string) => Date.parse(`${iso}T12:00:00Z`)
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10)
export const diaDaSemana = (d: string) => new Date(t(d)).getUTCDay()
export const somarDias = (d: string, n: number) => iso(t(d) + n * DIA)

export function diasDoPeriodo(de: string, ate: string): string[] {
  const out: string[] = []
  for (let x = t(de); x <= t(ate); x += DIA) out.push(iso(x))
  return out
}

/**
 * Sugestões de emenda: dia de semana (seg a sex) que não é feriado nem abono e
 * fica entre dois dias de folga (fim de semana, feriado ou abono) — a ponte de
 * um dia. `folgas` = feriados e abonos do período.
 */
export function sugestoesDeEmenda(de: string, ate: string, folgas: Map<string, string>): { data: string; motivo: string }[] {
  const folga = (d: string) => {
    const s = diaDaSemana(d)
    return s === 0 || s === 6 || folgas.has(d)
  }
  const out: { data: string; motivo: string }[] = []
  for (const d of diasDoPeriodo(de, ate)) {
    if (folga(d)) continue
    const antes = somarDias(d, -1)
    const depois = somarDias(d, 1)
    if (!folga(antes) || !folga(depois)) continue
    // O motivo cita o feriado vizinho (não o fim de semana).
    const vizinho = folgas.get(antes) ?? folgas.get(depois)
    if (!vizinho) continue
    out.push({ data: d, motivo: `Emenda: ${vizinho}` })
  }
  return out
}

/**
 * Abonos de costume (01/12/2026): dias que muitas entidades liberam sem serem
 * feriado — véspera de Natal, véspera de Ano-Novo, Quarta-feira de Cinzas. Só
 * os que caem em dia de semana e não são feriado; a gestão escolhe quais
 * adota. `carnaval` = as terças de Carnaval do período (a Cinzas é o dia
 * seguinte).
 */
export function abonosDeCostume(de: string, ate: string, feriados: Set<string>, carnaval: string[]): { data: string; motivo: string }[] {
  const out: { data: string; motivo: string }[] = []
  const anos: number[] = []
  for (let a = Number(de.slice(0, 4)); a <= Number(ate.slice(0, 4)); a++) anos.push(a)
  const candidatos = [
    ...carnaval.map((c) => ({ data: somarDias(c, 1), motivo: "Quarta-feira de Cinzas" })),
    ...anos.flatMap((a) => [
      { data: `${a}-12-24`, motivo: "Véspera de Natal" },
      { data: `${a}-12-31`, motivo: "Véspera de Ano-Novo" },
    ]),
  ]
  for (const c of candidatos) {
    const s = diaDaSemana(c.data)
    if (c.data < de || c.data > ate || s === 0 || s === 6 || feriados.has(c.data)) continue
    out.push(c)
  }
  return out.sort((a, b) => a.data.localeCompare(b.data))
}

export type EntradaCompensacao = {
  /** Período de compensação. */
  de: string
  ate: string
  /** Vínculo (admissão e demissão) — fora dele não há dia a contar. */
  admissao: string | null
  demissao: string | null
  /** Carga de cada dia da semana (0 = domingo); [] = jornada padrão. */
  jornada: DiaJornadaCarga[]
  /** Feriados da pessoa (nacionais e os da sede dela). */
  feriados: Set<string>
  abonos: Set<string>
  emendas: Set<string>
  /** Dias corridos de férias a descontar (proporcionais ao vínculo no período). */
  diasFerias: number
}

export type Compensacao = {
  /** Período efetivo da pessoa (cortado pelo vínculo); null = fora do período. */
  de: string | null
  ate: string | null
  jornadaPadrao: boolean
  diasCorridos: number
  /** Dias de trabalho pela jornada, antes de descontar nada. */
  diasDeTrabalho: number
  feriados: number
  abonos: number
  emendas: number
  /** Minutos das emendas (a carga de cada dia de emenda). */
  minutosEmendas: number
  feriasCorridos: number
  feriasUteis: number
  diasUteisLiquidos: number
  /** Minutos a mais por dia útil (arredondado para cima). */
  minutosPorDia: number
}

export function calcularCompensacao(e: EntradaCompensacao): Compensacao {
  const jornadaPadrao = !e.jornada.some((j) => j.minutos > 0)
  const carga = new Map((jornadaPadrao ? JORNADA_PADRAO : e.jornada).map((j) => [j.dia_semana, j.minutos]))
  const de = e.admissao && e.admissao > e.de ? e.admissao : e.de
  const ate = e.demissao && e.demissao < e.ate ? e.demissao : e.ate
  const vazio: Compensacao = {
    de: null,
    ate: null,
    jornadaPadrao,
    diasCorridos: 0,
    diasDeTrabalho: 0,
    feriados: 0,
    abonos: 0,
    emendas: 0,
    minutosEmendas: 0,
    feriasCorridos: 0,
    feriasUteis: 0,
    diasUteisLiquidos: 0,
    minutosPorDia: 0,
  }
  if (de > ate) return vazio
  const dias = diasDoPeriodo(de, ate)
  let diasDeTrabalho = 0
  let feriados = 0
  let abonos = 0
  let emendas = 0
  let minutosEmendas = 0
  for (const d of dias) {
    const min = carga.get(diaDaSemana(d)) ?? 0
    if (min <= 0) continue
    diasDeTrabalho++
    if (e.feriados.has(d)) feriados++
    else if (e.abonos.has(d)) abonos++
    else if (e.emendas.has(d)) {
      emendas++
      minutosEmendas += min
    }
  }
  const uteis = diasDeTrabalho - feriados - abonos - emendas
  const corridosPeriodo = diasDoPeriodo(e.de, e.ate).length
  const feriasCorridos = Math.round((Math.max(0, e.diasFerias) * dias.length) / corridosPeriodo)
  const feriasUteis = Math.min(uteis, Math.round((feriasCorridos * uteis) / dias.length))
  const diasUteisLiquidos = Math.max(0, uteis - feriasUteis)
  return {
    de,
    ate,
    jornadaPadrao,
    diasCorridos: dias.length,
    diasDeTrabalho,
    feriados,
    abonos,
    emendas,
    minutosEmendas,
    feriasCorridos,
    feriasUteis,
    diasUteisLiquidos,
    minutosPorDia: diasUteisLiquidos > 0 && minutosEmendas > 0 ? Math.ceil(minutosEmendas / diasUteisLiquidos) : 0,
  }
}

/** "1 h 30" / "45 min" / "8 h". */
export function rotuloMinutos(m: number): string {
  const h = Math.floor(m / 60)
  const r = m % 60
  if (!h) return `${r} min`
  return r ? `${h} h ${String(r).padStart(2, "0")}` : `${h} h`
}

const CURTO = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"]

/** "Seg–Sex 8 h" / "Seg–Qui 8 h, Sex 7 h": a carga de cada dia, agrupada. */
export function rotuloCarga(jornada: DiaJornadaCarga[]): string {
  const dias = [1, 2, 3, 4, 5, 6, 0]
    .map((d) => ({ d, min: jornada.find((j) => j.dia_semana === d)?.minutos ?? 0 }))
    .filter((x) => x.min > 0)
  if (!dias.length) return "sem carga"
  const blocos: { de: number; ate: number; min: number }[] = []
  for (const x of dias) {
    const ult = blocos[blocos.length - 1]
    if (ult && ult.min === x.min && (ult.ate + 1) % 7 === x.d) ult.ate = x.d
    else blocos.push({ de: x.d, ate: x.d, min: x.min })
  }
  return blocos.map((b) => `${b.de === b.ate ? CURTO[b.de] : `${CURTO[b.de]}–${CURTO[b.ate]}`} ${rotuloMinutos(b.min)}`).join(", ")
}
