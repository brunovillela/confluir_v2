import { expect, test } from "playwright/test"

import type { AcertoDaPessoa } from "../../src/lib/ponto-acertos"
import { planoDaCascata, saldoRemanescente, type RegistroDaCascata, type RemessaDaCascata } from "../../src/lib/ponto-saldo"

test.describe("ponto: conta do saldo", () => {
  test("anterior + realizadas − pagas, com duas casas", () => {
    expect(saldoRemanescente(10, 5.5, 3)).toBe(12.5)
    expect(saldoRemanescente(-4, 1.333, 0)).toBe(-2.67)
    expect(saldoRemanescente(0.1, 0.2, 0)).toBe(0.3)
  })
  test("vazio conta como zero; tudo vazio é null (sem base), não zero", () => {
    expect(saldoRemanescente(null, 8, null)).toBe(8)
    expect(saldoRemanescente(6, null, 2)).toBe(4)
    expect(saldoRemanescente(null, null, null)).toBeNull()
  })
})

const rem = (competencia: string, finalizada = false): RemessaDaCascata => ({ id: `r${competencia}`, competencia, nome: competencia, finalizada })
const reg = (competencia: string, r70: number | null, p70: number | null = 0, r100: number | null = 0, p100: number | null = 0): [string, RegistroDaCascata] => [
  `r${competencia}`,
  { id: `g${competencia}`, realizadas70: r70, pagas70: p70, realizadas100: r100, pagas100: p100 },
]
const acerto = (competencia: string, faixas: AcertoDaPessoa["faixas"] = "ambas"): AcertoDaPessoa => ({ acertoId: `a${competencia}`, competencia, faixas, motivo: "pago" })

test.describe("ponto: cascata do saldo entre remessas", () => {
  test("leva o saldo de mês a mês e pula a remessa sem registro da pessoa", () => {
    const p = planoDaCascata({
      depois: [rem("2026-02"), rem("2026-03"), rem("2026-04")],
      registros: new Map([reg("2026-02", 5, 2), reg("2026-04", -3, 0, 1)]),
      competenciaBase: "2026-01",
      base: { saldo70: 10, saldo100: 0 },
      acertos: [],
    })
    expect(p.passos.map((x) => [x.registroId, x.saldo_remessa_anterior_70, x.saldo_remanescente_70, x.saldo_remanescente_100])).toEqual([
      ["g2026-02", 10, 13, 0],
      ["g2026-04", 13, 10, 1],
    ])
    expect(p.paradaEm).toBeNull()
  })
  test("para na primeira remessa finalizada, sem mexer nela", () => {
    const p = planoDaCascata({
      depois: [rem("2026-02"), rem("2026-03", true), rem("2026-04")],
      registros: new Map([reg("2026-02", 1), reg("2026-03", 1), reg("2026-04", 1)]),
      competenciaBase: "2026-01",
      base: { saldo70: 0, saldo100: 0 },
      acertos: [],
    })
    expect(p.passos.map((x) => x.registroId)).toEqual(["g2026-02"])
    expect(p.paradaEm?.competencia).toBe("2026-03")
  })
  test("acerto que zera as duas faixas para a cadeia nele; lançando o próprio acerto, atravessa do zero", () => {
    const base = {
      depois: [rem("2026-02"), rem("2026-03")],
      registros: new Map([reg("2026-02", 4), reg("2026-03", 2)]),
      competenciaBase: "2026-01",
      base: { saldo70: 10, saldo100: 3 },
      acertos: [acerto("2026-02")],
    }
    const parado = planoDaCascata(base)
    expect(parado.passos.map((x) => x.registroId)).toEqual(["g2026-02"])
    expect(parado.paradaNoAcerto).toBe("2026-02")
    const atravessa = planoDaCascata({ ...base, atravessarAcertos: true })
    expect(atravessa.passos.map((x) => [x.saldo_remessa_anterior_70, x.saldo_remanescente_70, x.saldo_remessa_anterior_100])).toEqual([
      [10, 14, 3],
      [0, 2, 0],
    ])
  })
  test("acerto de uma faixa zera só ela e não para a cadeia", () => {
    const p = planoDaCascata({
      depois: [rem("2026-02"), rem("2026-03")],
      registros: new Map([reg("2026-02", 4, 0, 1), reg("2026-03", 2, 0, 1)]),
      competenciaBase: "2026-01",
      base: { saldo70: 10, saldo100: 3 },
      acertos: [acerto("2026-02", "faixa1")],
    })
    expect(p.passos.map((x) => [x.saldo_remessa_anterior_70, x.saldo_remessa_anterior_100])).toEqual([
      [10, 3],
      [0, 4],
    ])
  })
  test("sem registro anterior, parte do nada; registro sem horas fica sem base (null)", () => {
    const p = planoDaCascata({
      depois: [rem("2026-02")],
      registros: new Map([reg("2026-02", null, null, null, null)]),
      competenciaBase: null,
      base: { saldo70: null, saldo100: null },
      acertos: [],
    })
    expect(p.passos[0].saldo_remanescente_70).toBeNull()
    expect(p.passos[0].saldo_remanescente_100).toBeNull()
  })
})
