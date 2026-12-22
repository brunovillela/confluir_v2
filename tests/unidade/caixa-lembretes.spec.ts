import { expect, test } from "playwright/test"

import { contaDaGaveta, haQuantosDias, resumoDosLembretes, totalComOutros } from "../../src/lib/caixa-lembretes"

const sem = (s: string | null) => s?.replace(/\u00a0/g, " ") ?? null

test("há quantos dias, inclusive na virada do ano", () => {
  expect(haQuantosDias("2026-12-22", "2026-12-22")).toBe("hoje")
  expect(haQuantosDias("2026-12-21", "2026-12-22")).toBe("há 1 dia")
  expect(haQuantosDias("2026-12-30", "2027-01-02")).toBe("há 3 dias")
})

test("conta da gaveta: saldo menos o que está com outras pessoas", () => {
  expect(totalComOutros([{ valor: 0.1 }, { valor: 0.2 }])).toBe(0.3)
  expect(sem(contaDaGaveta([{ valor: 100 }], 500))).toBe(
    "R$ 100,00 com outras pessoas. Pelo saldo, na gaveta deve haver R$ 400,00."
  )
  expect(sem(contaDaGaveta([{ valor: 100 }], 100))).toContain("deve haver R$ 0,00")
  expect(sem(contaDaGaveta([{ valor: 100 }], 40))).toContain("mais do que o saldo do caixa (R$ 40,00)")
})

test("resumo para a prestação de contas", () => {
  const l = (nome: string, valor: number) => ({ nome, valor })
  expect(resumoDosLembretes([])).toBeNull()
  expect(sem(resumoDosLembretes([l("José", 100)]))).toBe("R$ 100,00 com José")
  expect(sem(resumoDosLembretes([l("José", 100), l("Ana", 50)]))).toBe("R$ 100,00 com José e R$ 50,00 com Ana")
  expect(sem(resumoDosLembretes([l("A", 1), l("B", 2), l("C", 3), l("D", 4)]))).toBe(
    "R$ 1,00 com A, R$ 2,00 com B, R$ 3,00 com C e mais 1 anotação"
  )
})
