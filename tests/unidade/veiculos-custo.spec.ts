import { expect, test } from "playwright/test"

import { fecharCusto, kmRodado, parteNaJanela } from "@/lib/veiculos-custo"

test("km rodado soma os avanços entre leituras em ordem de data", () => {
  expect(
    kmRodado([
      { quando: "2026-01-10", km: 10_400 },
      { quando: "2026-01-01", km: 10_000 },
      { quando: "2026-01-20", km: 11_000 },
    ])
  ).toBe(1000)
})

test("leitura com dígito a menos ou a mais não distorce", () => {
  expect(
    kmRodado([
      { quando: "2026-01-01", km: 48_000 },
      { quando: "2026-01-03", km: 48_200 },
      { quando: "2026-01-05", km: 4_850 }, // dígito a menos
      { quando: "2026-01-07", km: 48_500 },
      { quando: "2026-01-10", km: 485_000 }, // dígito a mais
      { quando: "2026-01-12", km: 48_800 },
      { quando: "2026-01-15", km: 49_000 },
    ])
  ).toBe(1000)
})

test("primeira leitura errada não zera o período", () => {
  expect(
    kmRodado([
      { quando: "2026-01-01", km: 480_000 },
      { quando: "2026-01-05", km: 48_000 },
      { quando: "2026-01-15", km: 49_500 },
    ])
  ).toBe(1500)
})

test("pico de alguns mil km a mais no meio não vira a nova referência", () => {
  expect(
    kmRodado([
      { quando: "2026-01-01", km: 30_000 },
      { quando: "2026-01-05", km: 30_500 },
      { quando: "2026-01-06", km: 35_000 }, // digitado errado
      { quando: "2026-01-10", km: 31_000 },
      { quando: "2026-01-20", km: 32_000 },
    ])
  ).toBe(2000)
})

test("uma leitura só, ou nenhuma, dá zero", () => {
  expect(kmRodado([{ quando: "2026-01-01", km: 1000 }])).toBe(0)
  expect(kmRodado([])).toBe(0)
})

test("cobrança da locação entra pelos dias dentro da janela", () => {
  expect(parteNaJanela({ de: "2026-11-01", ate: "2026-11-30", valor: 3000 }, { de: "2026-11-16", ate: "2027-01-31" })).toBe(1500)
  expect(parteNaJanela({ de: "2026-10-01", ate: "2026-10-31", valor: 3000 }, { de: "2026-11-01", ate: "2026-11-30" })).toBe(0)
  expect(parteNaJanela({ de: "2026-11-01", ate: "2026-11-30", valor: 3000 }, { de: "2026-01-01", ate: "2026-12-31" })).toBe(3000)
})

test("custo por km: total ÷ km; sem km, nulo", () => {
  const c = fecharCusto({ veiculoId: "v", rotulo: "X", origem: "proprio", km: 1000, combustivel: 600, manutencao: 300, locacao: 0, litros: 60 })
  expect([c.total, c.porKm]).toEqual([900, 0.9])
  expect(fecharCusto({ veiculoId: "v", rotulo: "X", origem: "proprio", km: 0, combustivel: 50, manutencao: 0, locacao: 0, litros: 5 }).porKm).toBeNull()
})
