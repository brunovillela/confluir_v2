import { expect, test } from "playwright/test"

import { parseMoedaBR, parseValorBR } from "@/lib/valores"

test("dinheiro com ponto de milhar e sem vírgula é real inteiro", () => {
  expect(parseMoedaBR("2.450")).toBe(2450)
  expect(parseMoedaBR("1.234.567")).toBe(1234567)
  expect(parseMoedaBR("R$ 3.000")).toBe(3000)
  expect(parseMoedaBR("1.234,56")).toBe(1234.56)
  expect(parseMoedaBR("1234.56")).toBe(1234.56)
  expect(parseMoedaBR("2,45")).toBe(2.45)
  expect(parseMoedaBR("")).toBeNull()
})

test("litros seguem decimais: 42.123 de bomba não vira 42 mil", () => {
  expect(parseValorBR("42.123")).toBe(42.123)
})

test("negativo de relatório e texto sem número (revisão da Filiação, item 11)", () => {
  expect(parseValorBR("12,34-")).toBe(-12.34)
  expect(parseValorBR("(12,34)")).toBe(-12.34)
  expect(parseValorBR("-1.234,56")).toBe(-1234.56)
  expect(parseValorBR("0,00")).toBe(0)
  expect(parseValorBR("abc")).toBeNull()
  expect(parseValorBR("-")).toBeNull()
})
