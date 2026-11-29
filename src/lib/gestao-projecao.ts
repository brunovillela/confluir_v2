/**
 * PROJEÇÃO DO MÊS (Gestão, 29/11/2026). Pelo ritmo do mês até agora, quanto
 * a IA (custo) e o e-mail (quantidade) devem fechar o mês e em que dia chegam
 * ao teto — para a Gestão agir antes dos 80%. Conta linear, no calendário de
 * Brasília: o que foi usado ÷ a fração do mês que passou. Nos dois primeiros
 * dias do mês o ritmo ainda não diz nada e a projeção não aparece.
 * Sem `server-only`: testada em tests/unidade/gestao-projecao.spec.ts.
 */

const BR = 3 * 3600_000
const DIA = 24 * 3600_000

export type ProjecaoMes = {
  /** Valor esperado no fim do mês, no ritmo atual. */
  projecao: number
  /** Fração do teto que a projeção representa (null sem teto). */
  fracaoTeto: number | null
  /** Dia (AAAA-MM-DD, Brasília) em que o ritmo atual alcança o teto, se for ainda neste mês. */
  diaDoTeto: string | null
  diasPassados: number
  diasNoMes: number
}

/** Início do mês e do mês seguinte (meia-noite em Brasília). */
export function limitesDoMes(agora: Date): { inicio: Date; fim: Date } {
  const br = new Date(agora.getTime() - BR)
  return {
    inicio: new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth(), 1) + BR),
    fim: new Date(Date.UTC(br.getUTCFullYear(), br.getUTCMonth() + 1, 1) + BR),
  }
}

export function projetarMes(usado: number, limite: number | null, agora = new Date()): ProjecaoMes | null {
  const { inicio, fim } = limitesDoMes(agora)
  const passado = agora.getTime() - inicio.getTime()
  const total = fim.getTime() - inicio.getTime()
  const diasPassados = passado / DIA
  if (diasPassados < 2 || !(usado > 0)) return null
  const projecao = (usado * total) / passado
  let diaDoTeto: string | null = null
  if (limite && limite > 0 && usado < limite && projecao >= limite) {
    const quando = inicio.getTime() + (passado * limite) / usado
    if (quando < fim.getTime()) diaDoTeto = new Date(quando - BR).toISOString().slice(0, 10)
  }
  return {
    projecao,
    fracaoTeto: limite && limite > 0 ? projecao / limite : null,
    diaDoTeto,
    diasPassados: Math.floor(diasPassados),
    diasNoMes: Math.round(total / DIA),
  }
}

/** Frase curta para a tela. `valor` formata o número (US$ ou quantidade). */
export function fraseProjecao(p: ProjecaoMes, valor: (n: number) => string): string {
  const base = `No ritmo atual, o mês fecha em cerca de ${valor(p.projecao)}`
  const pct = p.fracaoTeto !== null ? ` (${Math.round(p.fracaoTeto * 100)}% do teto)` : ""
  if (p.diaDoTeto) {
    const [, m, d] = p.diaDoTeto.split("-")
    return `${base}${pct} e chega ao teto por volta de ${d}/${m}.`
  }
  return `${base}${pct}.`
}
