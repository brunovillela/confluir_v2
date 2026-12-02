import { expect, test } from "playwright/test"

import { assembleiasForaDoPeriodo } from "../../src/lib/assembleias-constantes"

const a = (nome: string, data_inicio: string | null, data_termino: string | null) => ({
  nome,
  data_inicio,
  data_termino,
})

test.describe("assembleiasForaDoPeriodo (encurtar a rodada)", () => {
  const lista = [
    a("A", "2026-10-05", "2026-10-06"),
    a("B", "2026-10-10", "2026-10-12"),
    a("C", "2026-10-20T08:00:00-03:00", "2026-10-20T18:00:00-03:00"),
  ]

  test("período que contém todas não acusa nenhuma", () => {
    expect(assembleiasForaDoPeriodo("2026-10-01", "2026-10-31", lista)).toEqual([])
  })

  test("encurtar o término acusa a que termina depois", () => {
    expect(assembleiasForaDoPeriodo("2026-10-01", "2026-10-15", lista).map((x) => x.nome)).toEqual(["C"])
  })

  test("adiar o início acusa a que começa antes", () => {
    expect(assembleiasForaDoPeriodo("2026-10-06", null, lista).map((x) => x.nome)).toEqual(["A"])
  })

  test("o último dia da rodada ainda vale", () => {
    expect(assembleiasForaDoPeriodo("2026-10-05", "2026-10-20", lista)).toEqual([])
  })

  test("assembleia sem datas e rodada sem período não acusam", () => {
    expect(assembleiasForaDoPeriodo("2026-10-01", "2026-10-02", [a("D", null, null)])).toEqual([])
    expect(assembleiasForaDoPeriodo(null, null, lista)).toEqual([])
  })
})
