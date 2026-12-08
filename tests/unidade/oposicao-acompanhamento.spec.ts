import { expect, test } from "playwright/test"

import {
  decompor,
  diaSPDe,
  fraseDoPrazo,
  limitesDoPrazo,
  resumoAvaliacao,
  ritmoDaCampanha,
  serieDiaria,
} from "../../src/lib/oposicao-acompanhamento"

// Acompanhamento da oposição (08/12/2026): dia a dia, ritmo, prazo e avaliadores.

test("dia em São Paulo: 23h de SP não vira o dia seguinte (UTC)", () => {
  expect(diaSPDe("2026-11-24T01:30:00Z")).toBe("2026-11-23")
  expect(diaSPDe("2026-11-24T03:30:00Z")).toBe("2026-11-24")
  expect(diaSPDe(null)).toBeNull()
})

test("série diária: preenche os dias sem registro e soma o acumulado", () => {
  const s = serieDiaria(
    [
      { confirmadoEm: "2026-11-23T12:00:00Z", filiado: true },
      { confirmadoEm: "2026-11-23T13:00:00Z", filiado: false },
      { confirmadoEm: "2026-11-25T12:00:00Z", filiado: true },
      { confirmadoEm: null, filiado: true },
    ],
    "2026-11-23",
    "2027-01-03",
    "2026-11-26"
  )
  expect(s.dias).toEqual(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26"])
  expect(s.filiados).toEqual([1, 0, 1, 0])
  expect(s.naoFiliados).toEqual([1, 0, 0, 0])
  expect(s.acumulado).toEqual([2, 2, 3, 3])
  expect(s.semData).toBe(1)
})

test("série diária: registro fora do prazo estica o eixo (nada some)", () => {
  const s = serieDiaria([{ confirmadoEm: "2026-11-21T12:00:00Z", filiado: true }], "2026-11-23", "2026-11-24", "2026-12-08")
  expect(s.dias).toEqual(["2026-11-21", "2026-11-22", "2026-11-23", "2026-11-24"])
  expect(s.acumulado.at(-1)).toBe(1)
})

test("ritmo: total ÷ dias corridos, até hoje ou até o fim do prazo", () => {
  expect(ritmoDaCampanha(300, "2026-11-23", "2027-01-03", "2026-11-25")).toEqual({ porDia: 100, dias: 3 })
  expect(ritmoDaCampanha(100, "2026-11-01", "2026-11-10", "2026-12-08")).toEqual({ porDia: 10, dias: 10 })
  expect(ritmoDaCampanha(5, "2026-12-10", "2026-12-20", "2026-12-08")).toBeNull()
  expect(ritmoDaCampanha(5, null, null, "2026-12-08")).toBeNull()
})

test("prazo: termina às 23h59 de Brasília do último dia", () => {
  const { abreEm, fechaEm } = limitesDoPrazo("2026-11-23", "2027-01-03")
  expect(new Date(abreEm!).toISOString()).toBe("2026-11-23T03:00:00.000Z")
  expect(new Date(fechaEm!).toISOString()).toBe("2027-01-04T02:59:59.999Z")
  expect(decompor(90_061_000)).toEqual({ dias: 1, horas: 1, minutos: 1, segundos: 1 })
  expect(fraseDoPrazo("2026-11-23", "2027-01-03", "2026-12-08")).toBe("faltam 26 dias")
  expect(fraseDoPrazo("2026-11-23", "2027-01-03", "2027-01-03")).toBe("último dia")
  expect(fraseDoPrazo("2026-12-10", "2027-01-03", "2026-12-08")).toBe("abre em 2 dias")
  expect(fraseDoPrazo("2026-11-23", "2026-12-01", "2026-12-08")).toBeNull()
})

test("avaliadores: decisões vigentes por pessoa, tempo pela trilha, fila comum", () => {
  const r = resumoAvaliacao(
    [
      { id: "1", situacao: "aprovada", avaliadorId: "ana", avaliadaEm: "2026-12-08", confirmadoEm: "2026-12-08T10:00:00Z" },
      { id: "2", situacao: "reprovada", avaliadorId: "ana", avaliadaEm: "2026-12-08", confirmadoEm: "2026-12-08T10:00:00Z" },
      { id: "3", situacao: "aprovada", avaliadorId: "bia", avaliadaEm: "2026-12-01", confirmadoEm: "2026-11-30T10:00:00Z" },
      { id: "4", situacao: "nao_avaliada", avaliadorId: null, avaliadaEm: null, confirmadoEm: "2026-12-05T10:00:00Z" },
      { id: "5", situacao: "aguardando_documento", avaliadorId: null, avaliadaEm: null, confirmadoEm: null },
    ],
    [
      { opositorId: "1", usuarioId: "ana", criadoEm: "2026-12-08T12:00:00Z", aprovada: true, lote: false },
      { opositorId: "2", usuarioId: "ana", criadoEm: "2026-12-08T14:00:00Z", aprovada: false, lote: true },
      { opositorId: "3", usuarioId: "bia", criadoEm: "2026-12-01T10:00:00Z", aprovada: true, lote: false },
    ],
    "2026-12-08"
  )
  expect(r.fila).toBe(1)
  expect(r.aguardandoDocumento).toBe(1)
  expect(r.avaliadas).toBe(3)
  expect(r.maisAntigaDesde).toBe("2026-12-05T10:00:00Z")
  const ana = r.avaliadores.find((a) => a.usuarioId === "ana")!
  expect(ana).toMatchObject({ total: 2, aprovadas: 1, reprovadas: 1, hoje: 2, ultimos7: 2, emLote: 1, diasAtivos: 1, porDiaAtivo: 2 })
  const bia = r.avaliadores.find((a) => a.usuarioId === "bia")!
  expect(bia).toMatchObject({ total: 1, hoje: 0, ultimos7: 0 }) // 01/12 fica fora dos 7 dias (02 a 08/12)
  expect(r.ritmo7).toBeCloseTo(2 / 7)
  expect(r.diasParaZerar).toBe(4)
  expect(r.esperaMedianaHoras).toBe(4) // 2 h, 4 h e 24 h
  expect(r.dias[0]).toBe("2026-12-01")
  expect(r.porDia.reduce((a, b) => a + b, 0)).toBe(3)
})
