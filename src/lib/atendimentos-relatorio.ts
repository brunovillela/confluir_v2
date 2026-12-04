/**
 * Atendimentos aos filiados — regras PURAS (sem banco), para a lista e para o
 * relatório por atendente em Filiados › Atendimentos.
 *
 * Atendimento é o apontamento do prontuário com o tipo "Atendimento" ou
 * "Autoatendimento" (que a equipe também grava como "Auto atendimento"). O
 * atendente é quem registrou o apontamento. Sem atendente fica só o que o
 * próprio filiado fez sozinho (o "Auto atendimento" do Bubble): o histórico da
 * equipe teve o atendente recuperado pelo "Created By" do Bubble em 04/12/2026.
 * Essa linha se chama "Feito pelo próprio filiado".
 *
 * A média por semana divide o total pelo número de semanas do período (dias
 * do período ÷ 7, com o fim limitado a hoje e no mínimo 1 semana). As faixas do quadro são semanas
 * de segunda a domingo; períodos acima de 16 semanas viram meses.
 */

export type CategoriaAtendimento = "atendimento" | "autoatendimento"

export const ROTULO_CATEGORIA: Record<CategoriaAtendimento, string> = {
  atendimento: "Atendimento",
  autoatendimento: "Autoatendimento",
}

/** Chave da linha dos apontamentos sem atendente (feitos pelo próprio filiado). */
export const SEM_ATENDENTE = "sem-atendente"
export const ROTULO_SEM_ATENDENTE = "Feito pelo próprio filiado"

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "")
}

/**
 * A categoria do tipo do prontuário, ou null se não é atendimento. Lista
 * fechada: "Atendimento de saúde" (o registro sigiloso da Saúde) fica de fora.
 */
export function categoriaDoTipo(tipo: string | null | undefined): CategoriaAtendimento | null {
  if (!tipo) return null
  const t = normalizar(tipo)
  if (t === "atendimento") return "atendimento"
  if (t === "autoatendimento") return "autoatendimento"
  return null
}

// ── Datas (dias AAAA-MM-DD, horário de Brasília) ────────────────────────────

export function diaDeSP(iso: string): string {
  // Data pura já é o dia.
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso))
}

export function somarDias(dia: string, n: number): string {
  const d = new Date(`${dia}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Dias de `de` a `ate`, contando os dois. */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000) + 1
}

/** A segunda-feira da semana do dia. */
export function inicioDaSemana(dia: string): string {
  const dow = new Date(`${dia}T12:00:00Z`).getUTCDay() // 0 = domingo
  return somarDias(dia, -((dow + 6) % 7))
}

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]

function ddmm(dia: string): string {
  return `${dia.slice(8, 10)}/${dia.slice(5, 7)}`
}

// ── Período ─────────────────────────────────────────────────────────────────

export const PERIODOS = [
  { chave: "4s", rotulo: "Últimas 4 semanas" },
  { chave: "12s", rotulo: "Últimas 12 semanas" },
  { chave: "mes", rotulo: "Este mês" },
  { chave: "ano", rotulo: "Este ano" },
  { chave: "12m", rotulo: "Últimos 12 meses" },
  { chave: "tudo", rotulo: "Todo o histórico" },
  { chave: "outro", rotulo: "Outro período" },
] as const

export type ChavePeriodo = (typeof PERIODOS)[number]["chave"]

const DIA = /^\d{4}-\d{2}-\d{2}$/

/**
 * O período escolhido em dias. Semanas fechadas: "Últimas N semanas" começa
 * na segunda-feira, para o quadro não abrir com uma semana pela metade.
 * "Todo o histórico" começa no primeiro registro (`primeiroDia`).
 */
export function resolverPeriodo(
  p: { periodo?: string; de?: string; ate?: string },
  hoje: string,
  primeiroDia: string | null
): { chave: ChavePeriodo; de: string; ate: string } {
  const chave = (PERIODOS.some((x) => x.chave === p.periodo) ? p.periodo : "12s") as ChavePeriodo
  switch (chave) {
    case "4s":
      return { chave, de: somarDias(inicioDaSemana(hoje), -21), ate: hoje }
    case "12s":
      return { chave, de: somarDias(inicioDaSemana(hoje), -77), ate: hoje }
    case "mes":
      return { chave, de: `${hoje.slice(0, 8)}01`, ate: hoje }
    case "ano":
      return { chave, de: `${hoje.slice(0, 4)}-01-01`, ate: hoje }
    case "12m": {
      const ano = Number(hoje.slice(0, 4)) - 1
      return { chave, de: `${ano}-${hoje.slice(5, 7)}-01`, ate: hoje }
    }
    case "tudo":
      return { chave, de: primeiroDia && primeiroDia < hoje ? primeiroDia : hoje, ate: hoje }
    case "outro": {
      let de = p.de && DIA.test(p.de) ? p.de : somarDias(hoje, -29)
      let ate = p.ate && DIA.test(p.ate) ? p.ate : hoje
      if (de > ate) [de, ate] = [ate, de]
      if (ate > hoje) ate = hoje
      if (de > ate) de = ate
      return { chave, de, ate }
    }
  }
}

// ── Relatório por atendente ─────────────────────────────────────────────────

export type AtendimentoBase = {
  /** Dia do atendimento (AAAA-MM-DD, Brasília). */
  dia: string
  categoria: CategoriaAtendimento
  atendenteId: string | null
  atendenteNome: string | null
  filiadoId: string | null
}

export type RespostaPortalBase = {
  dia: string
  atendenteId: string
  atendenteNome: string | null
}

export type Faixa = { inicio: string; fim: string; rotulo: string }

export type LinhaAtendente = {
  chave: string
  nome: string
  total: number
  porCategoria: Record<CategoriaAtendimento, number>
  /** Filiados diferentes atendidos no período. */
  filiados: number
  /** Total ÷ semanas do período. */
  mediaSemana: number
  /** Dias em que registrou ao menos um atendimento. */
  diasComAtendimento: number
  melhorSemana: { inicio: string; total: number } | null
  ultimo: string | null
  /** Atendimentos em cada faixa do quadro (mesma ordem de `faixas`). */
  porFaixa: number[]
  respostasPortal: number
}

export type RelatorioAtendentes = {
  de: string
  ate: string
  semanas: number
  granularidade: "semana" | "mes"
  faixas: Faixa[]
  linhas: LinhaAtendente[]
  total: LinhaAtendente
}

export const MAX_SEMANAS_NO_QUADRO = 16

/**
 * Semanas do período para a média: dias ÷ 7, com piso de 1 — senão "Este mês"
 * no dia 2 faria 3 atendimentos virarem 10 por semana.
 */
export function semanasParaMedia(de: string, ate: string): number {
  return Math.max(1, diasEntre(de, ate) / 7)
}

export function montarFaixas(de: string, ate: string): { granularidade: "semana" | "mes"; faixas: Faixa[] } {
  if (diasEntre(de, ate) <= MAX_SEMANAS_NO_QUADRO * 7) {
    const faixas: Faixa[] = []
    for (let ini = inicioDaSemana(de); ini <= ate; ini = somarDias(ini, 7)) {
      const fim = somarDias(ini, 6)
      faixas.push({ inicio: ini, fim, rotulo: ddmm(ini) })
    }
    return { granularidade: "semana", faixas }
  }
  const faixas: Faixa[] = []
  let ano = Number(de.slice(0, 4))
  let mes = Number(de.slice(5, 7))
  for (;;) {
    const inicio = `${ano}-${String(mes).padStart(2, "0")}-01`
    if (inicio > ate) break
    const ult = new Date(Date.UTC(ano, mes, 0, 12)).toISOString().slice(0, 10)
    faixas.push({ inicio, fim: ult, rotulo: `${MESES[mes - 1]}/${String(ano).slice(2)}` })
    mes++
    if (mes > 12) {
      mes = 1
      ano++
    }
  }
  return { granularidade: "mes", faixas }
}

function indiceDaFaixa(faixas: Faixa[], dia: string): number {
  // Faixas em ordem e contíguas: busca binária.
  let lo = 0
  let hi = faixas.length - 1
  while (lo <= hi) {
    const m = (lo + hi) >> 1
    if (dia < faixas[m].inicio) hi = m - 1
    else if (dia > faixas[m].fim) lo = m + 1
    else return m
  }
  return -1
}

function arred1(n: number): number {
  return Math.round(n * 10) / 10
}

type Acumulador = {
  chave: string
  nome: string
  total: number
  porCategoria: Record<CategoriaAtendimento, number>
  filiados: Set<string>
  dias: Set<string>
  porSemana: Map<string, number>
  ultimo: string | null
  porFaixa: number[]
  respostasPortal: number
}

function novo(chave: string, nome: string, nFaixas: number): Acumulador {
  return {
    chave,
    nome,
    total: 0,
    porCategoria: { atendimento: 0, autoatendimento: 0 },
    filiados: new Set(),
    dias: new Set(),
    porSemana: new Map(),
    ultimo: null,
    porFaixa: Array.from({ length: nFaixas }, () => 0),
    respostasPortal: 0,
  }
}

function fechar(a: Acumulador, semanas: number): LinhaAtendente {
  let melhor: { inicio: string; total: number } | null = null
  for (const [inicio, total] of a.porSemana) {
    if (!melhor || total > melhor.total || (total === melhor.total && inicio > melhor.inicio)) melhor = { inicio, total }
  }
  return {
    chave: a.chave,
    nome: a.nome,
    total: a.total,
    porCategoria: a.porCategoria,
    filiados: a.filiados.size,
    mediaSemana: semanas > 0 ? arred1(a.total / semanas) : 0,
    diasComAtendimento: a.dias.size,
    melhorSemana: melhor,
    ultimo: a.ultimo,
    porFaixa: a.porFaixa,
    respostasPortal: a.respostasPortal,
  }
}

/**
 * Conta, por atendente, os atendimentos de `de` a `ate` (inclusive). As
 * respostas no portal vêm à parte (coluna própria): são mensagens, não
 * atendimentos registrados no prontuário.
 */
export function relatorioPorAtendente(
  atendimentos: AtendimentoBase[],
  respostas: RespostaPortalBase[],
  de: string,
  ate: string
): RelatorioAtendentes {
  const { granularidade, faixas } = montarFaixas(de, ate)
  const semanas = semanasParaMedia(de, ate)
  const por = new Map<string, Acumulador>()
  const total = novo("total", "Total", faixas.length)

  const linha = (id: string | null, nome: string | null): Acumulador => {
    const chave = id ?? SEM_ATENDENTE
    let a = por.get(chave)
    if (!a) {
      a = novo(chave, id ? (nome ?? "(usuário sem nome)") : ROTULO_SEM_ATENDENTE, faixas.length)
      por.set(chave, a)
    } else if (id && nome && a.nome === "(usuário sem nome)") {
      a.nome = nome
    }
    return a
  }

  for (const x of atendimentos) {
    if (x.dia < de || x.dia > ate) continue
    const semana = inicioDaSemana(x.dia)
    const i = indiceDaFaixa(faixas, x.dia)
    for (const a of [linha(x.atendenteId, x.atendenteNome), total]) {
      a.total++
      a.porCategoria[x.categoria]++
      if (x.filiadoId) a.filiados.add(x.filiadoId)
      a.dias.add(x.dia)
      a.porSemana.set(semana, (a.porSemana.get(semana) ?? 0) + 1)
      if (!a.ultimo || x.dia > a.ultimo) a.ultimo = x.dia
      if (i >= 0) a.porFaixa[i]++
    }
  }
  for (const r of respostas) {
    if (r.dia < de || r.dia > ate) continue
    linha(r.atendenteId, r.atendenteNome).respostasPortal++
    total.respostasPortal++
  }

  const linhas = [...por.values()]
    .map((a) => fechar(a, semanas))
    .sort((a, b) => {
      // "Sem atendente" sempre por último.
      if (a.chave === SEM_ATENDENTE) return 1
      if (b.chave === SEM_ATENDENTE) return -1
      return b.total - a.total || b.respostasPortal - a.respostasPortal || a.nome.localeCompare(b.nome, "pt-BR")
    })

  return { de, ate, semanas: arred1(semanas), granularidade, faixas, linhas, total: fechar(total, semanas) }
}
