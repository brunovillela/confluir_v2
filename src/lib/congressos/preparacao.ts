/**
 * Preparação do congresso (Fase 10): regimento proposto × aprovado, cronograma
 * da comissão organizadora e a nova edição montada a partir da anterior.
 * Só regras puras (sem banco): testadas em tests/unidade/congressos.spec.ts.
 */
import { AJUSTES, valor, type ConfigCongresso, type ValorAjuste } from "./config"
import type { FormaVotacao, Maioria } from "./relatoria"

// ── Regimento ────────────────────────────────────────────────────────────────

export type TipoVersaoRegimento = "proposta" | "aprovada" | "alteracao"
export type OrigemVersaoRegimento = "comissao" | "edicao_anterior" | "plenaria" | "orgao"
export type SituacaoDestaque = "pendente" | "aprovado" | "rejeitado" | "retirado"

export const ROTULO_TIPO_VERSAO: Record<TipoVersaoRegimento, string> = {
  proposta: "Proposta",
  aprovada: "Aprovada",
  alteracao: "Alteração",
}

export const ROTULO_ORIGEM_VERSAO: Record<OrigemVersaoRegimento, string> = {
  comissao: "da comissão organizadora",
  edicao_anterior: "herdada da edição anterior",
  plenaria: "redação final da plenária",
  orgao: "aprovada por outro órgão",
}

export const ROTULO_SITUACAO_DESTAQUE: Record<SituacaoDestaque, string> = {
  pendente: "Pendente",
  aprovado: "Aprovado",
  rejeitado: "Rejeitado",
  retirado: "Retirado",
}

export const ROTULO_FORMA: Record<Exclude<FormaVotacao, "eletronica">, string> = {
  sem_oposicao: "sem oposição",
  visual: "crachá erguido",
  contagem: "contagem",
  urna: "urna",
}

type VersaoMin = { id: string; numero: number; tipo: TipoVersaoRegimento }

/**
 * Onde o regimento está: a versão em vigor (a última aprovada ou alterada) e a
 * proposta em apreciação (a última proposta registrada depois dela, se houver).
 */
export function estadoDoRegimento<V extends VersaoMin>(versoes: V[]): { vigente: V | null; emApreciacao: V | null; fase: "sem_texto" | "proposta" | "aprovado" | "alteracao_proposta" } {
  const ordem = [...versoes].sort((a, b) => a.numero - b.numero)
  let vigente: V | null = null
  let emApreciacao: V | null = null
  for (const v of ordem) {
    if (v.tipo === "proposta") emApreciacao = v
    else {
      vigente = v
      emApreciacao = null
    }
  }
  const fase = !vigente && !emApreciacao ? "sem_texto" : !vigente ? "proposta" : emApreciacao ? "alteracao_proposta" : "aprovado"
  return { vigente, emApreciacao, fase }
}

/**
 * Maioria exigida: a aprovação do regimento e os destaques à proposta seguem a
 * maioria simples (a plenária ainda não tem regimento); alterar um regimento
 * já aprovado segue `regimento.maioria_alteracao`.
 */
export function maioriaDoRegimento(config: ConfigCongresso, jaAprovado: boolean): Maioria {
  if (!jaAprovado) return "simples"
  const m = valor<string>(config, "regimento.maioria_alteracao")
  return m === "absoluta" || m === "dois_tercos" ? m : "simples"
}

/** O que impede aprovar a proposta agora. */
export function bloqueioDaAprovacao(d: { temProposta: boolean; textoVazio: boolean; destaquesPendentes: number }): string | null {
  if (!d.temProposta) return "Registre a proposta de regimento antes de aprovar."
  if (d.textoVazio) return "A versão aprovada precisa do texto do regimento."
  if (d.destaquesPendentes > 0) return `Há ${d.destaquesPendentes} destaque(s) pendente(s): vote ou registre a retirada antes de aprovar o texto.`
  return null
}

export type LinhaDiff = { tipo: "igual" | "removida" | "incluida"; texto: string }

const normalizarLinha = (s: string) => s.replace(/\s+/g, " ").trim()

/**
 * Comparação linha a linha (maior subsequência comum), ignorando espaços e
 * linhas em branco. Para textos muito longos, corta em `limite` linhas de cada.
 */
export function compararTextos(antes: string, depois: string, limite = 1500): LinhaDiff[] {
  const a = antes.split(/\r?\n/).map(normalizarLinha).filter(Boolean).slice(0, limite)
  const b = depois.split(/\r?\n/).map(normalizarLinha).filter(Boolean).slice(0, limite)
  const n = a.length
  const m = b.length
  // dp[i][j] = tamanho da maior subsequência comum de a[i..] e b[j..]
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  }
  const out: LinhaDiff[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ tipo: "igual", texto: a[i] })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ tipo: "removida", texto: a[i++] })
    else out.push({ tipo: "incluida", texto: b[j++] })
  }
  while (i < n) out.push({ tipo: "removida", texto: a[i++] })
  while (j < m) out.push({ tipo: "incluida", texto: b[j++] })
  return out
}

/** Resumo da comparação: quantas linhas saíram e entraram. */
export function resumoDiff(d: LinhaDiff[]): { removidas: number; incluidas: number; iguais: number } {
  return {
    removidas: d.filter((x) => x.tipo === "removida").length,
    incluidas: d.filter((x) => x.tipo === "incluida").length,
    iguais: d.filter((x) => x.tipo === "igual").length,
  }
}

/** Ajustes da configuração que mudaram entre duas versões (para mostrar o que a aprovação congelou ou alterou). */
export function ajustesDiferentes(antes: ConfigCongresso, depois: ConfigCongresso): string[] {
  const igual = (x: ValorAjuste | undefined, y: ValorAjuste | undefined) => JSON.stringify(x ?? null) === JSON.stringify(y ?? null)
  return AJUSTES.filter((a) => !igual(antes.valores[a.chave], depois.valores[a.chave])).map((a) => a.chave)
}

// ── Datas ────────────────────────────────────────────────────────────────────

const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})/

/** Dia (AAAA-MM-DD) de uma data ou data e hora; com fuso explícito, o dia em São Paulo. */
export function diaDe(v: string | null | undefined): string | null {
  if (!v) return null
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) && v.includes("T")) {
    const d = new Date(v)
    if (Number.isNaN(d.getTime())) return null
    return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
  }
  return RE_DATA.test(v) ? v.slice(0, 10) : null
}

/** Soma dias ao dia AAAA-MM-DD (sem fuso: calendário puro). */
export function somarDias(dia: string, dias: number): string {
  const m = RE_DATA.exec(dia)
  if (!m) return dia
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + dias))
  return d.toISOString().slice(0, 10)
}

/** Dias de `de` até `ate` (ambos AAAA-MM-DD). */
export function diasEntre(de: string, ate: string): number {
  const a = Date.parse(`${de.slice(0, 10)}T00:00:00Z`)
  const b = Date.parse(`${ate.slice(0, 10)}T00:00:00Z`)
  return Math.round((b - a) / 86400000)
}

/** Desloca uma data ou data e hora em `dias`, mantendo a hora e o formato. */
export function deslocarDataHora(v: string, dias: number): string {
  if (!RE_DATA.test(v)) return v
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(v) && v.includes("T")) {
    const d = new Date(v)
    if (Number.isNaN(d.getTime())) return v
    return new Date(d.getTime() + dias * 86400000).toISOString()
  }
  return somarDias(v.slice(0, 10), dias) + v.slice(10)
}

// ── Cronograma ───────────────────────────────────────────────────────────────

export type MarcoDoCongresso = { chave: string; titulo: string; data: string }

/**
 * Marcos que nascem das datas do congresso: cada data e hora preenchida na
 * configuração (inscrições, prazos de credenciamento, moções, chapas…) e a
 * abertura e o encerramento do evento. Ordenados pela data.
 */
export function marcosDoCongresso(config: ConfigCongresso, evento: { inicio: string | null; termino: string | null }): MarcoDoCongresso[] {
  const out: MarcoDoCongresso[] = []
  for (const a of AJUSTES) {
    if (a.tipo !== "datahora") continue
    const v = config.valores[a.chave]
    const dia = typeof v === "string" ? diaDe(v) : null
    if (dia) out.push({ chave: a.chave, titulo: a.rotulo, data: dia })
  }
  const ini = diaDe(evento.inicio)
  const fim = diaDe(evento.termino)
  if (ini) out.push({ chave: "evento.inicio", titulo: "Abertura do congresso", data: ini })
  if (fim && fim !== ini) out.push({ chave: "evento.termino", titulo: "Encerramento do congresso", data: fim })
  return out.sort((x, y) => x.data.localeCompare(y.data) || x.titulo.localeCompare(y.titulo))
}

/** O que fazer com os marcos já criados quando as datas mudam. */
export function sincronizarMarcos(
  desejados: MarcoDoCongresso[],
  existentes: { chave: string; marcoId: string; titulo: string; data: string | null; concluido: boolean }[]
): { criar: MarcoDoCongresso[]; atualizar: { marcoId: string; titulo: string; data: string }[]; remover: string[] } {
  const porChave = new Map(existentes.map((e) => [e.chave, e]))
  const criar: MarcoDoCongresso[] = []
  const atualizar: { marcoId: string; titulo: string; data: string }[] = []
  for (const d of desejados) {
    const e = porChave.get(d.chave)
    if (!e) criar.push(d)
    else if (e.data !== d.data || e.titulo !== d.titulo) atualizar.push({ marcoId: e.marcoId, titulo: d.titulo, data: d.data })
  }
  const querem = new Set(desejados.map((d) => d.chave))
  // A data saiu da configuração: o marco sai, a menos que já tenha sido cumprido (fica no histórico).
  const remover = existentes.filter((e) => !querem.has(e.chave) && !e.concluido).map((e) => e.marcoId)
  return { criar, atualizar, remover }
}

export type TarefaPadrao = {
  titulo: string
  /** Dias em relação à abertura (negativo = antes). */
  dias: number
  prioridade?: "alta" | "media" | "baixa"
  /** Só entra quando o congresso usa a parte correspondente. */
  quando?: (c: ConfigCongresso) => boolean
}

const coletaAssinaturas = (c: ConfigCongresso) => valor<string>(c, "mocoes.habilitacao") === "assinaturas"
const elege = (c: ConfigCongresso) => valor(c, "eleicao.ha") === true
const temCreche = (c: ConfigCongresso) => valor(c, "programa.creche") === true
const temTaxa = (c: ConfigCongresso) => (valor<string>(c, "elegibilidade.taxa") ?? "nenhuma") !== "nenhuma"
const plenariaAprova = (c: ConfigCongresso) => (valor<string>(c, "regimento.aprovacao") ?? "plenaria") === "plenaria"

/**
 * Lista de partida da comissão organizadora, contada a partir da abertura. A
 * comissão ajusta, apaga e acrescenta no projeto; na edição seguinte, o que ela
 * fez é copiado no lugar desta lista.
 */
export const TAREFAS_PADRAO: TarefaPadrao[] = [
  { titulo: "Aprovar a convocação e o calendário do congresso", dias: -120, prioridade: "alta" },
  { titulo: "Fechar o local, a data e o orçamento", dias: -110, prioridade: "alta" },
  { titulo: "Redigir a proposta de regimento", dias: -100, prioridade: "alta" },
  { titulo: "Submeter o regimento ao órgão que o aprova", dias: -75, quando: (c) => !plenariaAprova(c) },
  { titulo: "Publicar a convocação e o edital", dias: -90, prioridade: "alta" },
  { titulo: "Calcular as vagas de delegados por base", dias: -80 },
  { titulo: "Abrir as inscrições", dias: -60 },
  { titulo: "Cobrar a taxa ou o rateio das entidades", dias: -30, quando: temTaxa },
  { titulo: "Abrir a inscrição de chapas", dias: -30, quando: elege },
  { titulo: "Reservar hospedagem e transporte das delegações", dias: -45 },
  { titulo: "Contratar a creche e conferir as crianças inscritas", dias: -30, quando: temCreche },
  { titulo: "Montar o caderno de teses e propostas", dias: -21 },
  { titulo: "Fechar a lista de participantes por base", dias: -15, prioridade: "alta" },
  { titulo: "Definir coordenação e relatoria de cada grupo", dias: -10 },
  { titulo: "Imprimir os crachás e a lista de contingência", dias: -3, prioridade: "alta" },
  { titulo: "Testar o telão, a internet e a mesa de credenciamento", dias: -1, prioridade: "alta" },
  { titulo: "Preparar o modelo de moção e a coleta de assinaturas", dias: -7, quando: coletaAssinaturas },
  { titulo: "Publicar o caderno de resoluções", dias: 30 },
  { titulo: "Emitir os certificados", dias: 15 },
  { titulo: "Prestar contas do congresso", dias: 45 },
]

/** As tarefas padrão que valem para este congresso, com o prazo calculado (sem abertura, sem prazo). */
export function tarefasPadrao(config: ConfigCongresso, abertura: string | null): { titulo: string; prazo: string | null; prioridade: "alta" | "media" | "baixa" }[] {
  const dia = diaDe(abertura)
  return TAREFAS_PADRAO.filter((t) => !t.quando || t.quando(config))
    .sort((a, b) => a.dias - b.dias)
    .map((t) => ({ titulo: t.titulo, prazo: dia ? somarDias(dia, t.dias) : null, prioridade: t.prioridade ?? "media" }))
}

/**
 * Tarefas copiadas da edição anterior: o prazo anda junto com a abertura (se a
 * anterior abriu em 10/06 e a tarefa vencia em 10/04, na nova vence 60 dias
 * antes da nova abertura). Sem as duas aberturas, a tarefa vem sem prazo.
 */
export function tarefasCopiadas(
  tarefas: { titulo: string; prazo: string | null; prioridade: "alta" | "media" | "baixa" | null }[],
  aberturaAnterior: string | null,
  aberturaNova: string | null
): { titulo: string; prazo: string | null; prioridade: "alta" | "media" | "baixa" }[] {
  const a = diaDe(aberturaAnterior)
  const n = diaDe(aberturaNova)
  const desloc = a && n ? diasEntre(a, n) : null
  return tarefas
    .filter((t) => t.titulo.trim())
    .map((t) => ({ titulo: t.titulo.trim(), prazo: desloc !== null && t.prazo ? somarDias(t.prazo.slice(0, 10), desloc) : null, prioridade: t.prioridade ?? "media" }))
    .sort((x, y) => (x.prazo ?? "9999").localeCompare(y.prazo ?? "9999"))
}

/** Situação do cronograma para o painel do congresso. */
export function situacaoDoCronograma(
  tarefas: { prazo: string | null; concluida: boolean }[],
  hoje: string
): { total: number; concluidas: number; atrasadas: number; proximos7: number; semPrazo: number } {
  const ate = somarDias(hoje, 7)
  const abertas = tarefas.filter((t) => !t.concluida)
  return {
    total: tarefas.length,
    concluidas: tarefas.length - abertas.length,
    atrasadas: abertas.filter((t) => t.prazo && t.prazo.slice(0, 10) < hoje).length,
    proximos7: abertas.filter((t) => t.prazo && t.prazo.slice(0, 10) >= hoje && t.prazo.slice(0, 10) <= ate).length,
    semPrazo: abertas.filter((t) => !t.prazo).length,
  }
}

// ── Nova edição a partir da anterior ─────────────────────────────────────────

/** Deslocamento em dias entre as aberturas das duas edições (null sem as duas datas). */
export function deslocamentoEntreEdicoes(aberturaAnterior: string | null, aberturaNova: string | null): number | null {
  const a = diaDe(aberturaAnterior)
  const n = diaDe(aberturaNova)
  return a && n ? diasEntre(a, n) : null
}
