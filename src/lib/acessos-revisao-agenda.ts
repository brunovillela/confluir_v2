/**
 * AGENDA DA REVISÃO PERIÓDICA DE ACESSOS (Gestão, 29/11/2026) — a parte pura.
 * Quando o tick diário abre sozinho o ciclo do trimestre e em que dias ele
 * lembra os coordenadores que ainda não responderam. Datas em AAAA-MM-DD, no
 * calendário de Brasília. Sem `server-only`: testada em
 * tests/unidade/gestao-revisao-agenda.spec.ts.
 */

const DIA = 24 * 3600_000

export function hojeBrasilia(agora = new Date()): string {
  return new Date(agora.getTime() - 3 * 3600_000).toISOString().slice(0, 10)
}

export function somarDiasData(iso: string, dias: number): string {
  const d = new Date(`${iso}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + dias)
  return d.toISOString().slice(0, 10)
}

/** Dias de `de` até `ate` (negativo se `ate` vem antes). */
export function diasEntre(de: string, ate: string): number {
  return Math.round((new Date(`${ate}T12:00:00Z`).getTime() - new Date(`${de}T12:00:00Z`).getTime()) / DIA)
}

/** Trimestre de uma data: o primeiro dia e o nome ("4º trimestre de 2026"). */
export function trimestreDe(hoje: string): { inicio: string; titulo: string } {
  const [a, m] = hoje.split("-").map(Number)
  const t = Math.floor((m - 1) / 3)
  return { inicio: `${a}-${String(t * 3 + 1).padStart(2, "0")}-01`, titulo: `${t + 1}º trimestre de ${a}` }
}

/**
 * O tick abre a revisão sozinho quando a entidade ligou a revisão automática,
 * não há outra aberta e nenhuma foi aberta neste trimestre (à mão ou não).
 * `ultimaAbertura` é a data (Brasília) da abertura mais recente.
 */
export function deveAbrirRevisao(p: { automatica: boolean; haAberta: boolean; ultimaAbertura: string | null; hoje: string }): boolean {
  if (!p.automatica || p.haAberta) return false
  return !p.ultimaAbertura || p.ultimaAbertura < trimestreDe(p.hoje).inicio
}

export type Lembrete = "semanal" | "vespera" | "prazo" | "vencido"

/**
 * Em que dias lembrar quem não respondeu: a cada 7 dias da abertura, dois
 * dias antes do prazo e no dia do prazo; no dia seguinte ao prazo, a Gestão
 * fica sabendo do que ficou sem resposta. Nos outros dias, nada.
 */
export function lembreteDoDia(abertoEm: string, prazo: string, hoje: string): Lembrete | null {
  const ate = diasEntre(hoje, prazo)
  if (ate < 0) return ate === -1 ? "vencido" : null
  if (ate === 0) return "prazo"
  if (ate === 2) return "vespera"
  const desde = diasEntre(abertoEm, hoje)
  return desde > 0 && desde % 7 === 0 ? "semanal" : null
}

/** Texto do lembrete ao coordenador. */
export function textoLembrete(tipo: Exclude<Lembrete, "vencido">, titulo: string, pendentes: number, prazo: string): string {
  const [, m, d] = prazo.split("-")
  const quem = pendentes === 1 ? "1 pessoa da sua equipe ainda espera" : `${pendentes} pessoas da sua equipe ainda esperam`
  const quando = tipo === "prazo" ? "O prazo vence hoje." : tipo === "vespera" ? `O prazo vence em 2 dias (${d}/${m}).` : `Prazo: ${d}/${m}.`
  return `Revisão de acessos (${titulo}): ${quem} a sua confirmação. ${quando}`
}
