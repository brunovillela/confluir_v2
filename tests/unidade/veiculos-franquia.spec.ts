import { expect, test } from "playwright/test"

import { kmDoMes, usoDaFranquia } from "@/lib/veiculos-franquia"

const l = (quando: string, km: number) => ({ quando, km })

test("km do mês conta a partir da última leitura antes dele", () => {
  const leituras = [l("2026-10-25", 10_000), l("2026-11-05", 10_400), l("2026-11-20", 11_000)]
  expect(kmDoMes(leituras, "2026-11")).toBe(1000)
  expect(kmDoMes(leituras, "2026-10")).toBe(0) // só uma leitura em outubro
})

test("projeção pelo ritmo do mês: vai passar da franquia", () => {
  const leituras = [l("2026-10-31", 10_000), l("2026-11-15", 11_600)]
  const u = usoDaFranquia(leituras, 3000, "2026-11-15")
  expect(u.kmMes).toBe(1600)
  expect(u.projecao).toBe(3200) // 1.600 em 15 dias → 30 dias
  expect(u.situacao).toBe("vai_passar")
})

test("já passou da franquia no mês", () => {
  const u = usoDaFranquia([l("2026-10-31", 10_000), l("2026-11-20", 13_200)], 3000, "2026-11-20")
  expect(u.situacao).toBe("passou")
})

test("dentro da franquia; nos primeiros dias não projeta", () => {
  expect(usoDaFranquia([l("2026-10-31", 10_000), l("2026-11-15", 10_900)], 3000, "2026-11-15").situacao).toBeNull()
  const cedo = usoDaFranquia([l("2026-10-31", 10_000), l("2026-11-02", 10_500)], 3000, "2026-11-02")
  expect([cedo.projecao, cedo.situacao]).toEqual([null, null])
})

test("meses anteriores fechados", () => {
  const leituras = [l("2026-07-31", 1_000), l("2026-08-31", 3_500), l("2026-09-30", 6_500), l("2026-10-31", 8_000)]
  const u = usoDaFranquia(leituras, 3000, "2026-11-10")
  expect(u.anteriores).toEqual([
    { mes: "2026-10", km: 1500 },
    { mes: "2026-09", km: 3000 },
    { mes: "2026-08", km: 2500 },
  ])
})
