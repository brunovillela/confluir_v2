import { expect, test } from "playwright/test"

import { choqueComUso, podeDesfazerBaixaMulta } from "../../src/lib/veiculos-constantes"

test("carro na rua só choca com a retirada de hoje ou até a volta prevista", () => {
  const hoje = "2026-12-02"
  expect(choqueComUso("2026-12-02", "2026-12-02", hoje)).toBe(true)
  expect(choqueComUso("2026-12-02", null, hoje)).toBe(true)
  expect(choqueComUso(null, null, hoje)).toBe(true)
  expect(choqueComUso("2026-12-05", "2026-12-05T18:00:00", hoje)).toBe(true)
  expect(choqueComUso("2026-12-05", "2026-12-04", hoje)).toBe(false)
  expect(choqueComUso("2026-12-05", null, hoje)).toBe(false)
})

test("a baixa da diária e a do sistema anterior não se desfazem", () => {
  expect(podeDesfazerBaixaMulta({ baixaEm: "2026-12-01T10:00:00Z", observacao: "Depósito" })).toBe(true)
  expect(podeDesfazerBaixaMulta({ baixaEm: null, observacao: "Depósito" })).toBe(false)
  expect(podeDesfazerBaixaMulta({ baixaEm: "2026-12-01T10:00:00Z", observacao: "Descontada na diária (ordem 1)." })).toBe(false)
})
