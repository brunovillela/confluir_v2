/**
 * CONSOLIDADO DAS HORAS EXTRAS (02/12/2026): o volume por mês e por faixa e
 * quem realizou. Módulo puro, sobre as linhas do relatório do ponto.
 *
 * Volume = as horas POSITIVAS de cada registro, por faixa. O mês em que a
 * pessoa ficou devendo não abate as horas feitas por outra nem em outro mês
 * (o saldo, com as negativas, está no relatório completo).
 */

import type { Faixas, RegistroRelatorio } from "@/lib/ponto-relatorio-geral"

export type MesConsolidado = { competencia: string; horas: Faixas<number>; total: number; pessoas: number }

export type PessoaConsolidada = {
  funcionarioId: string
  nome: string
  /** Só os meses com horas extras. */
  porMes: Record<string, Faixas<number>>
  horas: Faixas<number>
  total: number
  mesesComHoras: number
}

export type AnoConsolidado = {
  ano: string
  meses: MesConsolidado[]
  /** Só quem realizou horas extras no ano, de quem fez mais para quem fez menos. */
  pessoas: PessoaConsolidada[]
  horas: Faixas<number>
  total: number
  /**
   * As faixas negativas do ano (horas devidas), em número negativo. O Relatório
   * do ponto soma tudo junto: líquido = total + negativas.total (04/12/2026).
   */
  negativas: Faixas<number> & { total: number }
  liquido: number
}

const r2 = (v: number) => Math.round(v * 100) / 100

export function consolidarHoras(linhas: Pick<RegistroRelatorio, "competencia" | "funcionarioId" | "nome" | "he70" | "he100">[]): AnoConsolidado[] {
  const anos = new Map<string, typeof linhas>()
  for (const l of linhas) {
    const a = l.competencia.slice(0, 4)
    anos.set(a, [...(anos.get(a) ?? []), l])
  }
  return [...anos]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ano, doAno]) => {
      const meses = new Map<string, MesConsolidado>()
      const pessoas = new Map<string, PessoaConsolidada>()
      const neg = { f1: 0, f2: 0 }
      for (const l of doAno) {
        neg.f1 += Math.min(0, l.he70)
        neg.f2 += Math.min(0, l.he100)
        const mes = meses.get(l.competencia) ?? { competencia: l.competencia, horas: { f1: 0, f2: 0 }, total: 0, pessoas: 0 }
        meses.set(l.competencia, mes)
        const f1 = Math.max(0, l.he70)
        const f2 = Math.max(0, l.he100)
        if (f1 + f2 <= 0) continue
        const p = pessoas.get(l.funcionarioId) ?? {
          funcionarioId: l.funcionarioId,
          nome: l.nome.trim(),
          porMes: {},
          horas: { f1: 0, f2: 0 },
          total: 0,
          mesesComHoras: 0,
        }
        pessoas.set(l.funcionarioId, p)
        if (!p.porMes[l.competencia]) {
          p.porMes[l.competencia] = { f1: 0, f2: 0 }
          p.mesesComHoras++
          mes.pessoas++
        }
        const celula = p.porMes[l.competencia]
        for (const alvo of [celula, p.horas, mes.horas]) {
          alvo.f1 = r2(alvo.f1 + f1)
          alvo.f2 = r2(alvo.f2 + f2)
        }
        p.total = r2(p.horas.f1 + p.horas.f2)
        mes.total = r2(mes.horas.f1 + mes.horas.f2)
      }
      const listaMeses = [...meses.values()].sort((a, b) => a.competencia.localeCompare(b.competencia))
      const horas = { f1: r2(listaMeses.reduce((s, m) => s + m.horas.f1, 0)), f2: r2(listaMeses.reduce((s, m) => s + m.horas.f2, 0)) }
      return {
        ano,
        meses: listaMeses,
        pessoas: [...pessoas.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome, "pt-BR")),
        horas,
        total: r2(horas.f1 + horas.f2),
        negativas: { f1: r2(neg.f1), f2: r2(neg.f2), total: r2(neg.f1 + neg.f2) },
        liquido: r2(horas.f1 + horas.f2 + neg.f1 + neg.f2),
      }
    })
}
