import { expect, test } from "playwright/test"

import { consolidarHoras } from "../../src/lib/ponto-consolidado"

const l = (competencia: string, funcionarioId: string, he70: number, he100: number) => ({ competencia, funcionarioId, nome: funcionarioId, he70, he100 })

test("volume por mês e faixa soma só o positivo de cada pessoa", () => {
  const [a] = consolidarHoras([l("2026-01", "ana", 5, 2), l("2026-01", "beto", -8, 0), l("2026-02", "beto", 3, -4), l("2026-02", "ana", 0, 1.5)])
  expect(a.meses).toEqual([
    { competencia: "2026-01", horas: { f1: 5, f2: 2 }, total: 7, pessoas: 1 },
    { competencia: "2026-02", horas: { f1: 3, f2: 1.5 }, total: 4.5, pessoas: 2 },
  ])
  expect(a.horas).toEqual({ f1: 8, f2: 3.5 })
  expect(a.pessoas.map((p) => [p.nome, p.total, p.mesesComHoras])).toEqual([["ana", 8.5, 2], ["beto", 3, 1]])
})

test("quem só ficou devendo não aparece, e o mês sem horas continua na lista", () => {
  const [a] = consolidarHoras([l("2026-01", "ana", -5, 0)])
  expect(a.pessoas).toEqual([])
  expect(a.meses).toEqual([{ competencia: "2026-01", horas: { f1: 0, f2: 0 }, total: 0, pessoas: 0 }])
})

test("um bloco por ano", () => {
  expect(consolidarHoras([l("2027-01", "ana", 1, 0), l("2026-12", "ana", 2, 0)]).map((a) => [a.ano, a.total])).toEqual([["2026", 2], ["2027", 1]])
})

test("conciliação: negativas do ano e o líquido que o Relatório mostra", () => {
  const [a] = consolidarHoras([l("2026-01", "ana", 5, 2), l("2026-01", "beto", -8, 0), l("2026-02", "beto", 3, -4)])
  expect(a.total).toBe(10)
  expect(a.negativas).toEqual({ f1: -8, f2: -4, total: -12 })
  expect(a.liquido).toBe(-2)
})
