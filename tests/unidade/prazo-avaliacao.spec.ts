import { expect, test } from "playwright/test"

import { esperaDaAvaliacao } from "@/lib/ficha-filiacao"

test.describe("prazo da avaliação da ficha", () => {
  const agora = new Date("2026-12-10T12:00:00Z").getTime()

  test("no último dia do prazo ainda vale; no seguinte, fora", () => {
    expect(esperaDaAvaliacao("2026-12-05T12:00:00Z", 5, agora)).toEqual({ dias: 5, fora: false, texto: "há 5 dias" })
    expect(esperaDaAvaliacao("2026-12-04T12:00:00Z", 5, agora)).toEqual({ dias: 6, fora: true, texto: "há 6 dias" })
  })

  test("sem prazo configurado, nada está fora", () => {
    expect(esperaDaAvaliacao("2026-01-01T12:00:00Z", null, agora).fora).toBe(false)
  })
})
