/**
 * OCORRÊNCIAS DO PONTO QUE PEDEM JUSTIFICATIVA (ondas da operação do ponto,
 * Onda B — 29/11/2026). Módulo puro (servidor e tela).
 *
 * Sobre as marcações do mês (lidas do espelho ou do relatório do relógio) e a
 * apuração por dia (lib/ponto-apuracao), cada dia ganha a lista do que pede a
 * justificativa do funcionário:
 *   - hora extra sem autorização prévia (a autorizada dispensa — Onda A);
 *   - condições inaceitáveis, mesmo autorizadas (lib/ponto-autorizacoes);
 *   - número ímpar de marcações;
 *   - jornada a menos (atraso ou saída antecipada além da tolerância);
 *   - falta: dia de trabalho sem marcação (ou com "Falta" no espelho).
 * Nada disso é gravado: as ocorrências saem das marcações a cada leitura, e a
 * correção de uma marcação reflete na hora. Só a justificativa e a decisão
 * ficam no banco (pessoal_ponto_justificativas).
 */

import { apurarMes, type RegrasApuracao } from "@/lib/ponto-apuracao"
import { ehDiaUtil } from "@/lib/feriados"
import { autorizacaoNoDia, avaliarHoraExtra, textoMinutosHE, type AutorizacaoHE, type ChaveInaceitavel, type LimitesJornada } from "@/lib/ponto-autorizacoes"
import type { MarcacoesEspelho } from "@/lib/ponto-marcacoes-ajuste"

export type ChaveOcorrencia = "he_sem_autorizacao" | ChaveInaceitavel | "incompleta" | "jornada_menor" | "falta"

export type ItemOcorrencia = {
  chave: ChaveOcorrencia
  texto: string
  /** Jornada a menos: quantos minutos faltaram (19/12/2026 — a compensação de parte do dia cobre até o intervalo autorizado). */
  min?: number
}

export type OcorrenciaDia = {
  data: string
  itens: ItemOcorrencia[]
  /** Hora extra do dia (depois da tolerância), em minutos. */
  heMin: number
  /** Autorização prévia que cobre o dia (se houver). */
  autorizacaoId: string | null
}

export type ResultadoOcorrencias = {
  /** Dias que pedem justificativa. */
  pendentes: OcorrenciaDia[]
  /** Dias com hora extra coberta por autorização, sem nada inaceitável (não pedem justificativa). */
  autorizadas: { data: string; heMin: number; autorizacaoId: string }[]
  /** Espelho sem o quadro de jornada: hora extra e jornada a menos não dão para apurar. */
  semJornada: boolean
}

const HORA = /^([01]?\d|2[0-3]):[0-5]\d$/
const minutos = (h: string) => {
  const [a, b] = h.split(":").map(Number)
  return a * 60 + b
}

/** Pares (início, fim) de cada período trabalhado, sem a batida repetida em seguida. */
function periodos(marcacoes: string[]): { ini: number; fim: number }[] {
  const m = marcacoes.filter((h, i, xs) => HORA.test(h) && h !== xs[i - 1])
  const out: { ini: number; fim: number }[] = []
  for (let i = 0; i + 1 < m.length; i += 2) {
    const ini = minutos(m[i])
    let fim = minutos(m[i + 1])
    if (fim < ini) fim += 24 * 60
    out.push({ ini, fim })
  }
  return out
}

const diaAnterior = (d: string) => {
  const t = new Date(`${d}T12:00:00Z`)
  t.setUTCDate(t.getUTCDate() - 1)
  return t.toISOString().slice(0, 10)
}

export function ocorrenciasDoMes(
  marcacoes: MarcacoesEspelho | null,
  funcionarioId: string,
  regras: RegrasApuracao,
  autorizacoes: AutorizacaoHE[],
  limites: LimitesJornada,
  /**
   * Jornada prevista a usar (lib/ponto-recalculo → escolherJornada: o quadro do
   * espelho, a jornada vinculada ao funcionário ou a carga). Sem ela, o quadro do espelho.
   */
  jornadaPrevista?: string[][] | null
): ResultadoOcorrencias {
  if (!marcacoes || !Array.isArray(marcacoes.dias) || !marcacoes.dias.length) return { pendentes: [], autorizadas: [], semJornada: false }
  const jornada = jornadaPrevista ?? marcacoes.jornada ?? []
  const semJornada = !jornada.some((j) => (j ?? []).length > 0)
  const ap = apurarMes(
    { nome: null, cpf: null, periodoInicio: null, periodoFim: null, departamento: null, jornada, dias: marcacoes.dias, totalRelatorio: null },
    regras
  )
  const porData = new Map(marcacoes.dias.map((d) => [d.data, d]))
  const pendentes: OcorrenciaDia[] = []
  const autorizadas: ResultadoOcorrencias["autorizadas"] = []

  for (const d of ap.dias) {
    const marc = porData.get(d.data)?.marcacoes ?? []
    const ps = periodos(marc)
    const anterior = periodos(porData.get(diaAnterior(d.data))?.marcacoes ?? [])
    const intervaloMin = ps.length > 1 ? ps[1].ini - ps[0].fim : null
    const descansoAntesMin = ps.length && anterior.length ? 24 * 60 - anterior[anterior.length - 1].fim + ps[0].ini : null
    const heApurada = semJornada ? 0 : Math.max(0, d.saldoMin)
    const autorizacao = heApurada > 0 ? autorizacaoNoDia(autorizacoes, funcionarioId, d.data, limites) : null
    const aval = avaliarHoraExtra(
      {
        data: d.data,
        trabalhadoMin: d.trabalhadoMin,
        previstoMin: d.trabalhadoMin - heApurada,
        intervaloMin,
        descansoAntesMin,
        domingoOuFeriado: d.tipo === "domingo" || d.tipo === "feriado",
      },
      autorizacao,
      limites
    )
    const itens: ItemOcorrencia[] = []
    if (aval.heMin > 0 && !aval.coberta) itens.push({ chave: "he_sem_autorizacao", texto: `${textoMinutosHE(aval.heMin)} de hora extra sem autorização prévia` })
    for (const i of aval.inaceitaveis) itens.push({ chave: i.chave, texto: i.texto })
    if (d.incompleto) itens.push({ chave: "incompleta", texto: "número ímpar de marcações (falta uma batida)" })
    if (!semJornada && d.saldoMin < 0 && d.trabalhadoMin > 0) {
      itens.push({ chave: "jornada_menor", texto: `${textoMinutosHE(-d.saldoMin)} a menos que a jornada (atraso ou saída antecipada)`, min: -d.saldoMin })
    }
    const faltaNoEspelho = /falta/i.test(d.ocorrencia ?? "") && !/justific|abon/i.test(d.ocorrencia ?? "")
    if (d.trabalhadoMin === 0 && !d.incompleto && ((d.previstoMin > 0 && !d.ocorrencia) || faltaNoEspelho)) {
      itens.push({ chave: "falta", texto: faltaNoEspelho ? "falta registrada no espelho" : "dia de trabalho sem marcação nem ocorrência" })
    }
    if (itens.length) pendentes.push({ data: d.data, itens, heMin: aval.heMin, autorizacaoId: aval.autorizacao?.id ?? null })
    else if (aval.coberta && aval.autorizacao) autorizadas.push({ data: d.data, heMin: aval.heMin, autorizacaoId: aval.autorizacao.id })
  }
  return { pendentes, autorizadas, semJornada }
}

/**
 * Data (AAAA-MM-DD) somada de N dias úteis: segunda a sexta, sem os feriados
 * nacionais nem os `extras` (feriados locais da pessoa) — 30/11/2026: antes
 * o feriado contava como dia útil.
 */
export function somarDiasUteis(data: string, dias: number, extras?: Set<string> | Map<string, string>): string {
  const t = new Date(`${data}T12:00:00Z`)
  let faltam = dias
  while (faltam > 0) {
    t.setUTCDate(t.getUTCDate() + 1)
    const iso = t.toISOString().slice(0, 10)
    if (ehDiaUtil(iso) && !extras?.has(iso)) faltam--
  }
  return t.toISOString().slice(0, 10)
}

// ── Catálogo de motivos (configurável por entidade) ─────────────────────────

export type MotivoJustificativa = {
  chave: string
  rotulo: string
  /** Pede anexo (comprovante). */
  anexo: boolean
  /** Dado de saúde: o anexo só a gestão do Pessoal abre; o coordenador vê só o motivo. */
  saude?: boolean
  /** Pede o texto da explicação. */
  texto?: boolean
  /** Aprovada, abona o dia (falta e atraso deixam de contar) — Onda C. */
  abona?: boolean
  ativo: boolean
}

export const MOTIVOS_PADRAO: MotivoJustificativa[] = [
  { chave: "esqueci_marcar", rotulo: "Esqueci de marcar o ponto", anexo: false, ativo: true },
  { chave: "servico_externo", rotulo: "Serviço externo ou reunião fora da sede", anexo: false, ativo: true },
  { chave: "viagem", rotulo: "Viagem a serviço", anexo: false, ativo: true },
  { chave: "demanda_chefia", rotulo: "Hora extra pedida pela chefia", anexo: false, texto: true, ativo: true },
  { chave: "compensacao", rotulo: "Compensação do banco de horas", anexo: false, ativo: true },
  { chave: "transporte", rotulo: "Atraso por transporte ou trânsito", anexo: false, ativo: true },
  { chave: "consulta", rotulo: "Consulta ou exame médico", anexo: true, saude: true, abona: true, ativo: true },
  { chave: "atestado", rotulo: "Atestado médico", anexo: true, saude: true, abona: true, ativo: true },
  { chave: "relogio", rotulo: "Problema no relógio de ponto", anexo: false, ativo: true },
  { chave: "outro", rotulo: "Outro motivo", anexo: false, texto: true, ativo: true },
]

const slug = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40)

/** O catálogo da entidade (null → o padrão). Garante chaves únicas e o "outro". */
export function normalizarMotivos(v: unknown): MotivoJustificativa[] {
  if (!Array.isArray(v) || !v.length) return MOTIVOS_PADRAO
  const vistas = new Set<string>()
  const saida: MotivoJustificativa[] = []
  for (const x of v) {
    if (!x || typeof x !== "object") continue
    const o = x as Record<string, unknown>
    const rotulo = String(o.rotulo ?? "").replace(/\s+/g, " ").trim().slice(0, 80)
    if (!rotulo) continue
    let chave = slug(String(o.chave ?? "") || rotulo) || "motivo"
    while (vistas.has(chave)) chave = `${chave}_2`
    vistas.add(chave)
    saida.push({ chave, rotulo, anexo: o.anexo === true, saude: o.saude === true, texto: o.texto === true || chave === "outro", abona: o.abona === true, ativo: o.ativo !== false })
  }
  if (!saida.length) return MOTIVOS_PADRAO
  if (!saida.some((m) => m.chave === "outro")) saida.push(MOTIVOS_PADRAO[MOTIVOS_PADRAO.length - 1])
  return saida
}

export type SituacaoJustificativa = "pendente" | "enviada" | "aprovada" | "recusada"

export const ROTULO_SITUACAO_JUSTIFICATIVA: Record<SituacaoJustificativa, string> = {
  pendente: "A justificar",
  enviada: "Aguardando decisão",
  aprovada: "Aprovada",
  recusada: "Recusada — justifique de novo",
}

const dataBR = (d: string) => d.split("-").reverse().join("/")
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"]
export const rotuloDia = (d: string) => `${SEMANA[new Date(`${d}T12:00:00Z`).getUTCDay()]}, ${dataBR(d)}`

// ── Tratamento na decisão (Onda C — 29/11/2026) ─────────────────────────────

export type TratamentoDia = {
  tipo: "correcao" | "abono"
  /** Como o dia fica (as marcações e a ocorrência), aplicado como ajuste rastreado. */
  marcacoes: string[]
  ocorrencia: string | null
}

/**
 * O que a aprovação faz no dia: corrige as marcações (as propostas pelo
 * funcionário ou editadas por quem decide) ou abona o dia. Abonar só vale para
 * dia SEM batidas — num dia trabalhado, a jornada prevista sumiria e o
 * trabalhado viraria hora extra; atraso ou saída antecipada se trata corrigindo
 * os horários. Null = aprovar sem mexer no dia.
 */
export function tratamentoDoDia(
  atual: { marcacoes: string[]; ocorrencia: string | null } | null,
  pedido: { marcacoes: string[] | null; abonar: boolean; motivoRotulo: string }
): { tratamento: TratamentoDia | null } | { erro: string } {
  if (pedido.marcacoes && pedido.marcacoes.length) {
    if (pedido.marcacoes.length % 2 === 1) return { erro: "Os horários do dia precisam vir aos pares (entrada e saída)." }
    return { tratamento: { tipo: "correcao", marcacoes: [...pedido.marcacoes], ocorrencia: atual?.ocorrencia && !/falta/i.test(atual.ocorrencia) ? atual.ocorrencia : null } }
  }
  if (pedido.abonar) {
    if (atual && atual.marcacoes.length) return { erro: "Só dá para abonar o dia sem marcações. Para atraso ou saída antecipada, corrija os horários." }
    return { tratamento: { tipo: "abono", marcacoes: [], ocorrencia: `Abonado — ${pedido.motivoRotulo}`.slice(0, 80) } }
  }
  return { tratamento: null }
}

// ── Regras do fluxo da justificativa (Onda 3 da varredura do ponto, 04/12/2026) ──

/**
 * A justificativa é de saúde? Na dúvida, sim: motivo fora do catálogo, ou
 * algum envio anterior com motivo de saúde. Vale para o comprovante, a
 * explicação e a observação da decisão — o coordenador não lê nenhum dos três.
 */
export function justificativaDeSaude(motivo: string, anteriores: { motivo?: string | null }[], motivos: MotivoJustificativa[]): boolean {
  const ehSaude = (c: string | null | undefined) => {
    const m = motivos.find((x) => x.chave === c)
    return !m || m.saude === true
  }
  return ehSaude(motivo) || anteriores.some((h) => ehSaude(h.motivo))
}

/**
 * A decisão pede tratamento do dia (horários propostos, ou motivo que abona
 * num dia sem batidas)? Então não vai no lote: decide-se uma a uma, com o
 * tratamento. A mesma regra na tela e no servidor.
 */
export function pedeTratamento(j: { marcacoesPropostas: string[] | null; motivoAbona: boolean; diaSemMarcacoes: boolean }): boolean {
  return Boolean(j.marcacoesPropostas?.length) || (j.motivoAbona && j.diaSemMarcacoes)
}

/** O mais tarde de dois dias (AAAA-MM-DD). */
export const diaMaisTarde = (a: string, b: string) => (a > b ? a : b)

/**
 * O dia aprovado ganhou uma ocorrência que a justificativa não cobria? Compara
 * pela chave, não pelo texto (os minutos do texto mudam a cada recálculo).
 */
export function ocorrenciaNova(justificadas: ItemOcorrencia[], atuais: ItemOcorrencia[]): boolean {
  const cobertas = new Set(justificadas.map((i) => i.chave))
  return atuais.some((i) => !cobertas.has(i.chave))
}

/** As ocorrências das duas listas, sem repetir a chave (a primeira lista vence). */
export function uniaoOcorrencias(a: ItemOcorrencia[], b: ItemOcorrencia[]): ItemOcorrencia[] {
  const vistas = new Set(a.map((i) => i.chave))
  return [...a, ...b.filter((i) => !vistas.has(i.chave) && vistas.add(i.chave))]
}
