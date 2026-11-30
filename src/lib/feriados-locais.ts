/**
 * FERIADOS ESTADUAIS E MUNICIPAIS POR SEDE (29/11/2026). Módulo puro.
 *
 * Os nacionais vêm de lib/feriados; os locais, do cadastro da entidade
 * (pessoal_feriados). Cada feriado vale nas sedes marcadas (nenhuma = todas),
 * e a pessoa ganha os feriados da sede onde trabalha
 * (pessoal_funcionario_sede). Sem sede definida, valem os de todas as sedes
 * — e, se a entidade tem uma sede só, os dela.
 */

import { feriadosNacionais } from "@/lib/feriados"

export type FeriadoLocal = {
  id: string
  data: string
  nome: string
  abrangencia: "estadual" | "municipal"
  recorrente: boolean
  sedeIds: string[]
}

const anosEntre = (de: string, ate: string) => {
  const out: number[] = []
  for (let a = Number(de.slice(0, 4)); a <= Number(ate.slice(0, 4)); a++) out.push(a)
  return out
}

/** O feriado vale para quem trabalha nesta sede (null = sem sede definida)? */
export function valeNaSede(f: Pick<FeriadoLocal, "sedeIds">, sedeId: string | null, sedeUnica: string | null): boolean {
  if (!f.sedeIds.length) return true
  const sede = sedeId ?? sedeUnica
  return sede !== null && f.sedeIds.includes(sede)
}

/** Os dias em que o feriado cai no período (recorrente: todo ano, a partir do primeiro). */
export function diasDoFeriado(f: Pick<FeriadoLocal, "data" | "recorrente">, de: string, ate: string): string[] {
  if (!f.recorrente) return f.data >= de && f.data <= ate ? [f.data] : []
  const mmdd = f.data.slice(5)
  const primeiroAno = Number(f.data.slice(0, 4))
  return anosEntre(de, ate)
    .filter((a) => a >= primeiroAno)
    .map((a) => `${a}-${mmdd}`)
    .filter((d) => {
      // 29/02 só em ano bissexto
      const t = new Date(`${d}T12:00:00Z`)
      return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d && d >= de && d <= ate
    })
}

/**
 * Feriados (nacionais + locais) de quem trabalha numa sede, no período:
 * data → nome ("Feriado nacional" para os nacionais).
 */
export function feriadosDaPessoa(
  locais: FeriadoLocal[],
  sedeId: string | null,
  sedeUnica: string | null,
  de: string,
  ate: string
): Map<string, string> {
  const out = new Map<string, string>()
  for (const a of anosEntre(de, ate)) for (const d of feriadosNacionais(a)) if (d >= de && d <= ate) out.set(d, "Feriado nacional")
  for (const f of locais) {
    if (!valeNaSede(f, sedeId, sedeUnica)) continue
    for (const d of diasDoFeriado(f, de, ate)) if (!out.has(d)) out.set(d, f.nome)
  }
  return out
}

/** "29/07 (todo ano)" ou "29/07/2026". */
export function rotuloDataFeriado(f: Pick<FeriadoLocal, "data" | "recorrente">): string {
  const [a, m, d] = f.data.split("-")
  return f.recorrente ? `${d}/${m} (todo ano)` : `${d}/${m}/${a}`
}

const chaveLocal = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()

/**
 * A sede pela lotação do vínculo (30/11/2026): a lotação costuma ser o nome
 * da cidade ("Macaé", "Campos dos Goytacazes"). Vale quando bate (sem acento
 * nem caixa) com o nome ou a cidade de UMA sede só; ambíguo ou vazio = null.
 */
export function sedeDaLotacao(lotacao: string | null, sedes: { id: string; nome: string; cidade: string | null }[]): string | null {
  const l = lotacao ? chaveLocal(lotacao) : ""
  if (!l) return null
  const exatas = sedes.filter((s) => chaveLocal(s.nome) === l || (s.cidade && chaveLocal(s.cidade) === l))
  if (exatas.length === 1) return exatas[0].id
  if (exatas.length > 1) return null
  const contem = sedes.filter((s) => s.cidade && ` ${l} `.includes(` ${chaveLocal(s.cidade)} `))
  return contem.length === 1 ? contem[0].id : null
}
