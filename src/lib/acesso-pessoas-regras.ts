/**
 * EVENTOS × CATRACAS — as regras, sem banco (testadas em
 * tests/unidade/acesso-pessoas.spec.ts). O servidor calcula quem DEVERIA estar
 * na catraca de cada recepção e compara com o que já foi pedido; o agente da
 * sede só executa a diferença. Por isso cancelamento, mudança de data, troca de
 * recepção e exclusão a pedido do titular não precisam avisar ninguém: a
 * pessoa deixa de estar na lista e a remoção nasce sozinha.
 */

export type ConfigAcesso = {
  /** Id do grupo (departamento) do equipamento que dá passagem; null = não escolhido. */
  grupoId: number | null
  enviarFoto: boolean
  enviarQr: boolean
  /** Quantas horas antes do início os confirmados começam a ser enviados. */
  antecedenciaHoras: number
  /** Folga da passagem: minutos antes do início e depois do término. */
  antesMin: number
  depoisMin: number
}

export const CONFIG_ACESSO_PADRAO: ConfigAcesso = {
  grupoId: null,
  enviarFoto: true,
  enviarQr: false,
  antecedenciaHoras: 24,
  antesMin: 60,
  depoisMin: 120,
}

function inteiro(v: unknown, min: number, max: number, padrao: number): number {
  return typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : padrao
}

/** Lê o jsonb do agente; o que falta ou está fora da faixa vale o padrão. */
export function lerConfigAcesso(v: unknown): ConfigAcesso {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>
  const p = CONFIG_ACESSO_PADRAO
  return {
    grupoId: typeof o.grupoId === "number" && Number.isInteger(o.grupoId) && o.grupoId > 0 ? o.grupoId : null,
    enviarFoto: typeof o.enviarFoto === "boolean" ? o.enviarFoto : p.enviarFoto,
    enviarQr: typeof o.enviarQr === "boolean" ? o.enviarQr : p.enviarQr,
    antecedenciaHoras: inteiro(o.antecedenciaHoras, 1, 720, p.antecedenciaHoras),
    antesMin: inteiro(o.antesMin, 0, 1440, p.antesMin),
    depoisMin: inteiro(o.depoisMin, 0, 1440, p.depoisMin),
  }
}

export type EventoAcesso = { id: string; inicio: string | null; termino: string | null; situacao: string }

/** De quando a quando a pessoa passa na catraca. */
export function periodoDePassagem(e: EventoAcesso, c: ConfigAcesso): { de: number; ate: number } | null {
  if (!e.inicio) return null
  const de = new Date(e.inicio).getTime() - c.antesMin * 60_000
  const ate = new Date(e.termino ?? e.inicio).getTime() + c.depoisMin * 60_000
  return { de, ate }
}

/** O evento deve ter gente na catraca agora: publicado, já na antecedência e ainda não acabou. */
export function eventoNaJanela(e: EventoAcesso, c: ConfigAcesso, agora: number): boolean {
  if (e.situacao !== "publicado" || !e.inicio) return false
  const p = periodoDePassagem(e, c)
  if (!p) return false
  const comeca = Math.min(new Date(e.inicio).getTime() - c.antecedenciaHoras * 3_600_000, p.de)
  return agora >= comeca && agora <= p.ate
}

export type InscricaoAcesso = {
  id: string
  eventoId: string
  nome: string | null
  situacao: string
  rsvpConfirmado: boolean | null
  anonimizada: boolean
  token: string | null
  fotoUrl: string | null
  fotoCapturadaEm: string | null
  /** O termo aceito é o de reconhecimento facial (não o de conferência visual). */
  consentiuFacial: boolean
}

export type Desejado = { inscricaoId: string; eventoId: string; assinatura: string }

/**
 * A foto só vai para o reconhecimento facial com as três coisas: a entidade
 * usa foto biométrica, a recepção envia foto e a PESSOA aceitou o termo
 * biométrico. Foto dada para conferência visual não vira biometria.
 */
export function levaFoto(i: InscricaoAcesso, c: ConfigAcesso, modoFoto: string): boolean {
  return modoFoto === "biometrica" && c.enviarFoto && i.consentiuFacial && !!i.fotoUrl
}

export function desejadosDoEvento(e: EventoAcesso, inscricoes: InscricaoAcesso[], c: ConfigAcesso, modoFoto: string, agora: number): Desejado[] {
  const p = periodoDePassagem(e, c)
  if (!p || !eventoNaJanela(e, c, agora)) return []
  return inscricoes
    .filter((i) => i.eventoId === e.id && i.situacao === "confirmada" && !i.anonimizada && !!i.nome?.trim() && i.rsvpConfirmado !== false)
    .map((i) => ({
      inscricaoId: i.id,
      eventoId: e.id,
      assinatura: JSON.stringify([
        i.nome!.trim(),
        p.de,
        p.ate,
        c.grupoId,
        levaFoto(i, c, modoFoto) ? (i.fotoCapturadaEm ?? "foto") : null,
        c.enviarQr ? i.token : null,
      ]),
    }))
}

export type LinhaAcesso = { id: string; inscricaoId: string | null; acao: "cadastrar" | "remover"; situacao: "pendente" | "feito" | "erro"; assinatura: string | null }

/** A diferença entre o que deveria valer e o que já foi pedido. */
export function planejar(desejados: Desejado[], linhas: LinhaAcesso[]): { inserir: Desejado[]; recadastrar: { id: string; desejado: Desejado }[]; remover: string[] } {
  const porInscricao = new Map(linhas.filter((l) => l.inscricaoId).map((l) => [l.inscricaoId!, l]))
  const querem = new Set(desejados.map((d) => d.inscricaoId))
  const inserir: Desejado[] = []
  const recadastrar: { id: string; desejado: Desejado }[] = []
  for (const d of desejados) {
    const l = porInscricao.get(d.inscricaoId)
    if (!l) inserir.push(d)
    else if (l.acao !== "cadastrar" || l.assinatura !== d.assinatura) recadastrar.push({ id: l.id, desejado: d })
  }
  const remover = linhas.filter((l) => l.acao === "cadastrar" && !(l.inscricaoId && querem.has(l.inscricaoId))).map((l) => l.id)
  return { inserir, recadastrar, remover }
}

/** Espera antes de tentar de novo: 1, 5, 15 minutos e depois de hora em hora. */
export function esperaDaTentativa(tentativas: number): number {
  return ([1, 5, 15][Math.max(0, tentativas - 1)] ?? 60) * 60_000
}
