import { expect, test } from "playwright/test"

import { diferencaDeCaixa, registroDaDiferenca, rotuloDaDiferenca } from "../../src/lib/caixa-diferenca"

const sem = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null

test("bate: sem diferença nem registro, sem erro de centavo", () => {
  expect(diferencaDeCaixa(100, 100)).toBe(0)
  expect(diferencaDeCaixa(0.3, 0.1 + 0.2)).toBe(0)
  expect(rotuloDaDiferenca(100, 100)).toBeNull()
  expect(registroDaDiferenca(0, 0)).toBeNull()
})

test("falta e sobra", () => {
  expect(diferencaDeCaixa(90, 100)).toBe(-10)
  expect(sem(rotuloDaDiferenca(90, 100))).toBe("falta de R$ 10,00")
  expect(sem(rotuloDaDiferenca(100.05, 100))).toBe("sobra de R$ 0,05")
  expect(sem(registroDaDiferenca(90, 100))).toBe(
    "Diferença de caixa: falta de R$ 10,00 (declarado R$ 90,00, saldo do sistema R$ 100,00)"
  )
})

test("saldo zero com dinheiro em mãos também é diferença", () => {
  expect(sem(rotuloDaDiferenca(50, 0))).toBe("sobra de R$ 50,00")
})

test("não declarado fica registrado, e não vira falta", () => {
  expect(diferencaDeCaixa(null, 100)).toBeNull()
  expect(rotuloDaDiferenca(null, 100)).toBeNull()
  expect(sem(registroDaDiferenca(null, 100))).toBe(
    "Dinheiro em mãos não declarado; saldo do sistema R$ 100,00"
  )
})
