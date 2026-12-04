import { expect, test } from "playwright/test"

import { celulaCsv } from "../../src/lib/csv"

test.describe("CSV: célula para o Excel", () => {
  test("aspas quando há ; aspas ou quebra de linha", () => {
    expect(celulaCsv("a;b")).toBe('"a;b"')
    expect(celulaCsv('diz "oi"')).toBe('"diz ""oi"""')
    expect(celulaCsv(null)).toBe("")
  })
  test("texto que o Excel leria como fórmula ganha apóstrofo", () => {
    expect(celulaCsv("=SOMA(A1)")).toBe("'=SOMA(A1)")
    expect(celulaCsv("+55 22 9999")).toBe("'+55 22 9999")
    expect(celulaCsv("@nome")).toBe("'@nome")
    expect(celulaCsv("-texto")).toBe("'-texto")
  })
  test("número e hora negativos continuam números", () => {
    expect(celulaCsv("-2,50")).toBe("-2,50")
    expect(celulaCsv("-1:30")).toBe("-1:30")
    expect(celulaCsv("−1:30")).toBe("−1:30")
    expect(celulaCsv(-3.5)).toBe("-3.5")
    expect(celulaCsv("+15:08")).toBe("+15:08")
  })
})
