/**
 * Controle de envio das relações de desconto (08/11/2026): regras puras de
 * prazo e situação. A fonte pagadora manda, a cada competência, a relação do
 * que descontou e deposita o valor; aqui se decide se cada empresa × mês está
 * em dia. Usado pelo quadro (lib/db/repasse.ts) e pelos testes de unidade.
 */

export const TIPOS_CONTRIBUICAO = ["Associativa", "Assistencial", "Sindical"] as const
export type TipoContribuicao = (typeof TIPOS_CONTRIBUICAO)[number]

export function ehTipoContribuicao(v: unknown): v is TipoContribuicao {
  return typeof v === "string" && (TIPOS_CONTRIBUICAO as readonly string[]).includes(v)
}

/** Uma linha de regra como está no banco (null = não definido / herda). */
export type RegraRepasse = {
  controla: boolean | null
  meses: number[] | null
  diaEnvio: number | null
  diaDeposito: number | null
  observacao?: string | null
}

export type RegraEfetiva = {
  controla: boolean
  meses: number[] | null
  diaEnvio: number
  diaDeposito: number
  /** A empresa tem exceção própria para este tipo. */
  excecao: boolean
  observacao: string | null
}

/**
 * O que vale quando a entidade ainda não configurou nada: a Associativa é
 * mensal e entra no controle; a Assistencial (depende do acordo de cada
 * empresa) e a Sindical (desconto em março, CLT art. 582) começam desligadas.
 */
export const REGRA_PADRAO: Record<TipoContribuicao, Omit<RegraEfetiva, "excecao" | "observacao">> = {
  Associativa: { controla: true, meses: null, diaEnvio: 10, diaDeposito: 10 },
  Assistencial: { controla: false, meses: null, diaEnvio: 10, diaDeposito: 10 },
  Sindical: { controla: false, meses: [3], diaEnvio: 30, diaDeposito: 30 },
}

/** Geral (ou padrão) com a exceção da empresa por cima. */
export function regraEfetiva(
  tipo: TipoContribuicao,
  geral: RegraRepasse | null | undefined,
  daEmpresa?: RegraRepasse | null
): RegraEfetiva {
  const p = REGRA_PADRAO[tipo]
  const base = {
    controla: geral?.controla ?? p.controla,
    meses: geral ? geral.meses : p.meses,
    diaEnvio: geral?.diaEnvio ?? p.diaEnvio,
    diaDeposito: geral?.diaDeposito ?? p.diaDeposito,
  }
  if (!daEmpresa) return { ...base, excecao: false, observacao: null }
  return {
    // A exceção só desliga (a empresa não desconta este tipo) ou religa um
    // tipo que a entidade não controla de modo geral (ex.: Assistencial).
    controla: daEmpresa.controla ?? base.controla,
    meses: daEmpresa.meses ?? base.meses,
    diaEnvio: daEmpresa.diaEnvio ?? base.diaEnvio,
    diaDeposito: daEmpresa.diaDeposito ?? base.diaDeposito,
    excecao: true,
    observacao: daEmpresa.observacao ?? null,
  }
}

// ── Competências (AAAAMM) ───────────────────────────────────────────────────

export function competenciaDe(ano: number, mes: number): number {
  return ano * 100 + mes
}

export function somarMeses(competencia: number, delta: number): number {
  const total = Math.floor(competencia / 100) * 12 + (competencia % 100) - 1 + delta
  return competenciaDe(Math.floor(total / 12), (total % 12) + 1)
}

/** "10/2026". */
export function rotuloCompetencia(competencia: number): string {
  return `${String(competencia % 100).padStart(2, "0")}/${Math.floor(competencia / 100)}`
}

const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]
/** "out/26". */
export function rotuloCurto(competencia: number): string {
  return `${MESES_CURTOS[(competencia % 100) - 1]}/${String(Math.floor(competencia / 100)).slice(2)}`
}

export function competenciaValida(v: number): boolean {
  return Number.isInteger(v) && v >= 200001 && v <= 210012 && v % 100 >= 1 && v % 100 <= 12
}

/** "2026-11-08" → 202611. */
export function competenciaDoDia(dia: string): number {
  return Number(dia.slice(0, 4)) * 100 + Number(dia.slice(5, 7))
}

/** As `n` competências que terminam em `ate`, da mais antiga para a mais nova. */
export function janelaCompetencias(ate: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => somarMeses(ate, i - n + 1))
}

/**
 * Prazo (AAAA-MM-DD) para o dia `dia` do mês seguinte à competência; um dia
 * além do fim do mês vira o último dia (31 em fevereiro = 28/29).
 */
export function prazoDaCompetencia(competencia: number, dia: number): string {
  const seguinte = somarMeses(competencia, 1)
  const ano = Math.floor(seguinte / 100)
  const mes = seguinte % 100
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  return `${ano}-${String(mes).padStart(2, "0")}-${String(Math.min(dia, ultimo)).padStart(2, "0")}`
}

/** O tipo é descontado nesta competência para esta regra? */
export function competenciaAplica(regra: Pick<RegraEfetiva, "controla" | "meses">, competencia: number): boolean {
  return regra.controla && (!regra.meses || regra.meses.includes(competencia % 100))
}

// ── Situação de uma célula (empresa × competência) ──────────────────────────

export const SITUACOES_ENVIO = [
  "atrasada",
  "falta_deposito",
  "deposito_menor",
  "divergente",
  "deposito_sem_relacao",
  "aguardando",
  "recebida_fora",
  "recebida",
  "paga",
  "sem_desconto",
  "sem_repasse",
  "sem_relacao",
  "nao_se_aplica",
] as const
export type SituacaoEnvio = (typeof SITUACOES_ENVIO)[number]

export type Tom = "perigo" | "alerta" | "sucesso" | "neutro" | "info"

export const ROTULO_SITUACAO: Record<SituacaoEnvio, { rotulo: string; curto: string; tom: Tom; explicacao: string }> = {
  atrasada: { rotulo: "Relação atrasada", curto: "Atrasada", tom: "perigo", explicacao: "O prazo de envio passou e a relação não chegou." },
  falta_deposito: { rotulo: "Falta o depósito", curto: "Sem depósito", tom: "perigo", explicacao: "A relação chegou, mas o prazo do depósito passou sem comprovante." },
  deposito_menor: { rotulo: "Depósito a menor", curto: "A menor", tom: "perigo", explicacao: "O prazo do depósito passou e o depositado ficou abaixo do total da relação: falta a diferença." },
  divergente: { rotulo: "Valor diferente", curto: "Diferente", tom: "alerta", explicacao: "O depósito não bate com o total da relação (acima dela, ou abaixo antes do início do controle)." },
  deposito_sem_relacao: { rotulo: "Depósito sem relação", curto: "Sem relação", tom: "alerta", explicacao: "Há comprovante de depósito, mas a relação não foi lançada." },
  aguardando: { rotulo: "Aguardando", curto: "No prazo", tom: "neutro", explicacao: "Ainda dentro do prazo de envio." },
  recebida_fora: { rotulo: "Recebida, falta lançar", curto: "Falta lançar", tom: "info", explicacao: "A relação chegou e foi registrada aqui, mas ainda não foi importada em Receitas." },
  recebida: { rotulo: "Relação recebida", curto: "Recebida", tom: "info", explicacao: "A relação foi lançada; o depósito ainda está no prazo." },
  paga: { rotulo: "Recebida e paga", curto: "Em dia", tom: "sucesso", explicacao: "Relação lançada e depósito registrado com o mesmo valor." },
  sem_desconto: { rotulo: "Sem desconto no mês", curto: "Sem desconto", tom: "sucesso", explicacao: "A empresa informou que não houve desconto nesta competência." },
  sem_repasse: { rotulo: "Sem valores a repassar", curto: "Sem valores", tom: "sucesso", explicacao: "Registrado que a empresa não tem valores a repassar nesta competência (ex.: todos os trabalhadores se desfiliaram)." },
  sem_relacao: { rotulo: "Sem relação", curto: "Sem relação", tom: "neutro", explicacao: "Antes do início do controle: a relação não foi lançada, mas não conta como atraso." },
  nao_se_aplica: { rotulo: "Não se aplica", curto: "—", tom: "neutro", explicacao: "Este tipo não é descontado nesta competência para esta empresa." },
}

/** Situações que pedem uma ação da equipe (cobrar a empresa ou conferir). */
export const SITUACOES_COBRAR: readonly SituacaoEnvio[] = ["atrasada", "falta_deposito", "deposito_menor"]

/** O que cobrar da empresa nesta situação, ou null (não se cobra). */
export function faltaACobrar(s: SituacaoEnvio): "relacao" | "deposito" | "diferenca" | null {
  return s === "atrasada" ? "relacao" : s === "falta_deposito" ? "deposito" : s === "deposito_menor" ? "diferenca" : null
}

// ── Cobrança automática ─────────────────────────────────────────────────────

/** De quantos em quantos dias a cobrança automática repete, e quantas vezes no máximo por competência. */
export const REPETIR_COBRANCA_DIAS = 7
export const MAX_COBRANCAS_AUTOMATICAS = 3
/** Começo da observação do evento gravado pela cobrança automática. */
export const PREFIXO_COBRANCA_AUTOMATICA = "Cobrança automática"

/**
 * As cobranças automáticas da competência acabaram e ela continua em atraso
 * (revisão da Filiação, item 37): é quando sairia a próxima, se houvesse. Um
 * contato ou cobrança registrado por alguém adia o aviso pelo mesmo intervalo.
 */
export function cobrancaAutomaticaEsgotada(d: {
  situacao: SituacaoEnvio
  automaticas: number
  ultimaCobranca: string | null
  hoje: string
}): boolean {
  return (
    faltaACobrar(d.situacao) !== null &&
    d.automaticas >= MAX_COBRANCAS_AUTOMATICAS &&
    d.ultimaCobranca !== null &&
    Date.parse(`${d.hoje}T00:00:00Z`) - Date.parse(`${d.ultimaCobranca.slice(0, 10)}T00:00:00Z`) >= REPETIR_COBRANCA_DIAS * 86_400_000
  )
}

export const SITUACOES_CONFERIR: readonly SituacaoEnvio[] = ["divergente", "deposito_sem_relacao", "recebida_fora"]

export type DadosCelula = {
  aplica: boolean
  /** A competência é anterior ao início do controle (não conta atraso). */
  antesDoControle: boolean
  lancamentos: number
  valor: number
  /** Soma dos comprovantes de depósito; null = nenhum. */
  deposito: number | null
  recebidaFora: boolean
  semDesconto: boolean
  /** A competência cai num período "sem valores a repassar" da empresa. */
  semRepasse?: boolean
  hoje: string
  prazoEnvio: string
  prazoDeposito: string
}

/** Tolerância de centavos entre relação e depósito. */
const TOLERANCIA = 0.009

export function situacaoEnvio(d: DadosCelula): SituacaoEnvio {
  if (d.lancamentos > 0) {
    if (d.deposito !== null) {
      if (Math.abs(d.deposito - d.valor) <= TOLERANCIA) return "paga"
      // A menor (revisão da Filiação, item 4): no prazo, pode ser um depósito
      // em duas partes; vencido, falta a diferença — e se cobra.
      if (d.deposito < d.valor) {
        if (d.antesDoControle) return "divergente"
        return d.hoje > d.prazoDeposito ? "deposito_menor" : "recebida"
      }
      return "divergente"
    }
    return d.hoje > d.prazoDeposito && !d.antesDoControle ? "falta_deposito" : "recebida"
  }
  if (d.deposito !== null) return "deposito_sem_relacao"
  if (d.semRepasse) return "sem_repasse"
  if (!d.aplica) return "nao_se_aplica"
  if (d.semDesconto) return "sem_desconto"
  if (d.recebidaFora) return "recebida_fora"
  if (d.hoje > d.prazoEnvio) return d.antesDoControle ? "sem_relacao" : "atrasada"
  return "aguardando"
}

/** Dias de atraso (0 se no prazo). */
export function diasDeAtraso(hoje: string, prazo: string): number {
  const ms = Date.parse(`${hoje}T00:00:00Z`) - Date.parse(`${prazo}T00:00:00Z`)
  return ms > 0 ? Math.floor(ms / 86_400_000) : 0
}

// ── Meios ───────────────────────────────────────────────────────────────────

export const MEIOS_REPASSE = [
  { valor: "email", rotulo: "E-mail" },
  { valor: "sistema_rh", rotulo: "Sistema do RH" },
  { valor: "oficio", rotulo: "Ofício" },
  { valor: "em_maos", rotulo: "Em mãos" },
  { valor: "whatsapp", rotulo: "WhatsApp" },
  { valor: "telefone", rotulo: "Telefone" },
  { valor: "outro", rotulo: "Outro" },
] as const
export type MeioRepasse = (typeof MEIOS_REPASSE)[number]["valor"]

/** Meios aceitos na comunicação de inclusões/exclusões (sem WhatsApp/telefone: precisa de prova). */
export const MEIOS_COMUNICACAO = MEIOS_REPASSE.filter((m) => !["whatsapp", "telefone"].includes(m.valor))

export function rotuloMeio(v: string | null | undefined): string {
  if (v === "link") return "Link do RH"
  return MEIOS_REPASSE.find((m) => m.valor === v)?.rotulo ?? "—"
}

export const ROTULO_EVENTO: Record<string, string> = {
  relacao_recebida: "Relação recebida",
  sem_desconto: "Sem desconto no mês",
  cobranca: "Cobrança",
  contato: "Contato",
  lembrete: "Lembrete do prazo",
}

/** "3, 9" a partir de [3, 9]; aceita "mar, set" e números separados por vírgula/espaço. */
export function lerMeses(texto: string): number[] | null | { erro: string } {
  const partes = texto.toLowerCase().split(/[\s,;/]+/).filter(Boolean)
  if (partes.length === 0) return null
  const meses = new Set<number>()
  for (const p of partes) {
    const n = /^\d+$/.test(p) ? Number(p) : MESES_CURTOS.indexOf(p.slice(0, 3)) + 1
    if (!(n >= 1 && n <= 12)) return { erro: `Mês inválido: "${p}". Use números de 1 a 12 ou jan, fev…` }
    meses.add(n)
  }
  return [...meses].sort((a, b) => a - b)
}

export function rotuloMeses(meses: number[] | null): string {
  if (!meses || meses.length === 12) return "todos os meses"
  return meses.map((m) => MESES_CURTOS[m - 1]).join(", ")
}

/** A competência cai em algum dos períodos (desde..ate, ate null = em aberto)? */
export function dentroDoPeriodo(competencia: number, periodos: { desde: number; ate: number | null }[]): boolean {
  return periodos.some((p) => competencia >= p.desde && (p.ate === null || competencia <= p.ate))
}

// ── Conferência do conteúdo da relação ──────────────────────────────────────

/** Abaixo destas frações da média dos meses anteriores, a relação pede conferência. */
export const QUEDA_DESCONTOS = 0.85
export const QUEDA_VALOR = 0.8

/**
 * A relação veio bem menor que a dos meses anteriores? Compara com a média
 * das até 3 relações lançadas antes (precisa de pelo menos 2). Devolve o
 * motivo, ou null.
 */
export function quedaNaRelacao(
  atual: { lancamentos: number; valor: number },
  anteriores: { lancamentos: number; valor: number }[]
): string | null {
  const base = anteriores.filter((a) => a.lancamentos > 0).slice(-3)
  if (base.length < 2 || atual.lancamentos === 0) return null
  const mediaQtd = base.reduce((s, a) => s + a.lancamentos, 0) / base.length
  const mediaValor = base.reduce((s, a) => s + a.valor, 0) / base.length
  const pct = (x: number, m: number) => Math.round((1 - x / m) * 100)
  if (atual.lancamentos < mediaQtd * QUEDA_DESCONTOS) {
    return `${atual.lancamentos} descontos, ${pct(atual.lancamentos, mediaQtd)}% abaixo da média dos meses anteriores (${Math.round(mediaQtd)})`
  }
  if (mediaValor > 0 && atual.valor < mediaValor * QUEDA_VALOR) {
    return `Total ${pct(atual.valor, mediaValor)}% abaixo da média dos meses anteriores`
  }
  return null
}

/**
 * A empresa cumpriu a inclusão/exclusão comunicada? `descontos` = competências
 * em que a pessoa aparece nas relações da empresa; `ultima` = a competência
 * mais recente que a empresa mandou; `mesEnvio` = AAAAMM do envio. A folha
 * do próprio mês do envio pode já ter fechado: só se cobra a partir da
 * relação do mês seguinte. null = ainda não dá para dizer.
 */
export function conferirComunicado(
  acao: "inclusao" | "exclusao",
  descontos: number[],
  ultima: number,
  mesEnvio: number
): { ok: boolean; texto: string } | null {
  const depois = descontos.filter((c) => c >= mesEnvio)
  if (acao === "inclusao") {
    if (depois.length) return { ok: true, texto: `Descontado em ${rotuloCompetencia(Math.min(...depois))}` }
    if (ultima > mesEnvio) return { ok: false, texto: `Ainda sem desconto (relação de ${rotuloCompetencia(ultima)})` }
    return null
  }
  if (ultima < mesEnvio) return null
  const descontado = depois.includes(ultima)
  if (!descontado) return { ok: true, texto: `Sem desconto em ${rotuloCompetencia(ultima)}` }
  if (ultima > mesEnvio) return { ok: false, texto: `Ainda descontado em ${rotuloCompetencia(ultima)}` }
  return null
}
