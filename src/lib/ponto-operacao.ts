/**
 * GESTÃO CONTÍNUA DO PONTO (ondas da operação do ponto, Onda 5 —
 * 29/11/2026). Módulo puro.
 *
 * Horas extras em três grupos, dia a dia, a partir das ocorrências do mês
 * (lib/ponto-ocorrencias):
 *   - autorizada antes: coberta por autorização prévia (Onda A), mesmo que o
 *     dia tenha condição inaceitável;
 *   - autorizada depois: sem autorização prévia, mas com a justificativa
 *     aprovada (Onda B/C);
 *   - não autorizada: o resto (sem justificativa, recusada ou a decidir).
 * E os números da operação: ajustes feitos à mão, motivos das justificativas,
 * justificativas fora do prazo.
 */

import type { ResultadoOcorrencias } from "@/lib/ponto-ocorrencias"
import type { AjusteMarcacao } from "@/lib/ponto-marcacoes-ajuste"

export type HeEmGrupos = { antesMin: number; depoisMin: number; naoMin: number }

export const HE_ZERO: HeEmGrupos = { antesMin: 0, depoisMin: 0, naoMin: 0 }

export function somarHe(a: HeEmGrupos, b: HeEmGrupos): HeEmGrupos {
  return { antesMin: a.antesMin + b.antesMin, depoisMin: a.depoisMin + b.depoisMin, naoMin: a.naoMin + b.naoMin }
}

/** Divide a hora extra do mês: `aprovadas` = dias com justificativa aprovada. */
export function classificarHe(res: ResultadoOcorrencias, aprovadas: Set<string>): HeEmGrupos {
  const g = { ...HE_ZERO }
  for (const a of res.autorizadas) g.antesMin += a.heMin
  for (const p of res.pendentes) {
    if (p.heMin <= 0) continue
    if (p.autorizacaoId) g.antesMin += p.heMin
    else if (aprovadas.has(p.data)) g.depoisMin += p.heMin
    else g.naoMin += p.heMin
  }
  return g
}

const hmMinutos = (m: number) => `${m < 0 ? "-" : ""}${Math.floor(Math.abs(m) / 60)}:${String(Math.abs(m) % 60).padStart(2, "0")}`

/**
 * Conciliação dos grupos com as horas gravadas (Onda 4, 04/12/2026): os dois
 * números lado a lado e por que não precisam fechar.
 */
export function textoConciliacaoHe(g: { total: HeEmGrupos; comBase: number; registros: number; gravadasMin: number }): string {
  const pelasMarcacoes = g.total.antesMin + g.total.depoisMin + g.total.naoMin
  const fora = g.registros - g.comBase
  return (
    `Conciliação: nos ${g.comBase} espelho(s) com marcações, a hora extra dia a dia soma ${hmMinutos(pelasMarcacoes)}; as horas realizadas gravadas nesses registros somam ${hmMinutos(g.gravadasMin)}. ` +
    "A diferença vem dos atrasos e faltas abatidos no saldo gravado, de regras mudadas depois e de meses que vieram do Secullum." +
    (fora > 0 ? ` ${fora} registro(s) sem as marcações dia a dia ficam fora dos grupos.` : "")
  )
}

/** Percentual da hora extra sem autorização nenhuma (0 a 100), ou null sem hora extra. */
export function percentualNaoAutorizada(g: HeEmGrupos): number | null {
  const total = g.antesMin + g.depoisMin + g.naoMin
  return total ? Math.round((g.naoMin / total) * 100) : null
}

/** Ajustes feitos à mão (sem "conferido", que não muda o dia). */
export function ajustesManuais(ajustes: AjusteMarcacao[] | undefined): AjusteMarcacao[] {
  return (ajustes ?? []).filter((a) => a.tipo !== "conferido")
}

/** Conta por chave e devolve do mais frequente ao menos. */
export function contarPor<T>(itens: T[], chave: (x: T) => string | null): { chave: string; total: number }[] {
  const m = new Map<string, number>()
  for (const i of itens) {
    const k = chave(i)
    if (k) m.set(k, (m.get(k) ?? 0) + 1)
  }
  return [...m].map(([chave, total]) => ({ chave, total })).sort((a, b) => b.total - a.total || a.chave.localeCompare(b.chave, "pt-BR"))
}
