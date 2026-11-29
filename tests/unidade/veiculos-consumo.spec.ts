import { expect, test } from "playwright/test"

import { consumoPorAbastecimento } from "@/lib/veiculos-consumo"

/** Abastecimentos a cada 400 km com 40 L (10 km/l), menos os que o teste trocar. */
function serie(n: number, troca: Record<number, { km?: number; litros?: number }> = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: `a${i}`,
    quando: `2026-01-${String(i + 1).padStart(2, "0")}T10:00:00Z`,
    km: troca[i]?.km ?? 10_000 + i * 400,
    litros: troca[i]?.litros ?? 40,
  }))
}

test("km/l de cada abastecimento pelo km desde o anterior", () => {
  const r = consumoPorAbastecimento(serie(6))
  expect(r.get("a0")).toBeUndefined() // o primeiro não tem anterior
  expect(r.get("a1")).toMatchObject({ kmL: 10, kmDesde: 400, padrao: 10, situacao: null })
})

test("litros demais para o km rodado: consumo alto", () => {
  const r = consumoPorAbastecimento(serie(8, { 4: { litros: 90 } }))
  expect(r.get("a4")).toMatchObject({ situacao: "alto" })
  expect([...r.values()].filter((c) => c.situacao).length).toBe(1)
})

test("rendeu demais: poucos litros para o km", () => {
  const r = consumoPorAbastecimento(serie(8, { 5: { litros: 15 } }))
  expect(r.get("a5")?.situacao).toBe("rendeu_demais")
})

test("com poucos abastecimentos não há padrão nem alerta", () => {
  const r = consumoPorAbastecimento(serie(4, { 2: { litros: 90 } }))
  expect(r.get("a2")).toMatchObject({ padrao: null, situacao: null })
})

test("completa a poucos km soma os litros no abastecimento seguinte", () => {
  const lista = serie(8)
  lista.splice(4, 0, { id: "completa", quando: "2026-01-04T18:00:00Z", km: 11_230, litros: 5 })
  const r = consumoPorAbastecimento(lista)
  expect(r.get("completa")).toBeUndefined()
  expect(r.get("a4")).toMatchObject({ kmL: 8.9, situacao: null }) // 400 km / 45 L
})

test("pico de hodômetro (dígito a mais) não trava os seguintes", () => {
  const r = consumoPorAbastecimento(serie(8, { 3: { km: 112_000 } }))
  expect(r.get("a3")).toBeUndefined()
  expect(r.get("a5")).toMatchObject({ kmL: 10 })
})

test("padrão implausível (hodômetro mal informado) não gera alerta", () => {
  const lista = serie(8).map((a, i) => ({ ...a, km: 10_000 + i * 160, litros: 80 }))
  const r = consumoPorAbastecimento(lista)
  expect([...r.values()].every((c) => c.padrao === null && c.situacao === null)).toBe(true)
})

test("hodômetro digitado errado não gera km/l nem estraga o seguinte", () => {
  const r = consumoPorAbastecimento(serie(8, { 3: { km: 1_120 } })) // dígito a menos
  expect(r.get("a3")).toBeUndefined()
  expect(r.get("a4")?.kmL).toBe(20) // 800 km desde o a2 / 40 L
})
