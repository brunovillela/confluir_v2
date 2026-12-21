import { expect, test } from "playwright/test"

import { avisoPainelAte, avisoPainelAtePadrao, mostrarAvisoNoPainel } from "../../src/lib/retrospectiva/config"

test("faixa do painel: prazo padrão é 31/01 do ano seguinte; data definida prevalece", () => {
  expect(avisoPainelAtePadrao(2026)).toBe("2027-01-31")
  expect(avisoPainelAte(2026, null)).toBe("2027-01-31")
  expect(avisoPainelAte(2026, "lixo")).toBe("2027-01-31")
  expect(avisoPainelAte(2026, "2027-02-15")).toBe("2027-02-15")
})

test("faixa do painel: some para quem já abriu, depois do prazo e para quem não tem", () => {
  const base = { tem: true, vistaEm: null, hoje: "2026-12-21", ate: "2027-01-31" }
  expect(mostrarAvisoNoPainel(base)).toBe(true)
  expect(mostrarAvisoNoPainel({ ...base, hoje: "2027-01-31" })).toBe(true)
  expect(mostrarAvisoNoPainel({ ...base, hoje: "2027-02-01" })).toBe(false)
  expect(mostrarAvisoNoPainel({ ...base, vistaEm: "2026-12-21T10:00:00Z" })).toBe(false)
  expect(mostrarAvisoNoPainel({ ...base, tem: false })).toBe(false)
})
