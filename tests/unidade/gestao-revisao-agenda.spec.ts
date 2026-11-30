import { expect, test } from "playwright/test"

test("revisão automática: abre uma vez por trimestre, nunca com outra aberta", async () => {
  const { deveAbrirRevisao, trimestreDe } = await import("../../src/lib/acessos-revisao-agenda")
  expect(trimestreDe("2026-11-29")).toEqual({ inicio: "2026-10-01", titulo: "4º trimestre de 2026" })
  expect(trimestreDe("2027-01-01")).toEqual({ inicio: "2027-01-01", titulo: "1º trimestre de 2027" })
  expect(trimestreDe("2027-06-30").inicio).toBe("2027-04-01")

  const base = { automatica: true, haAberta: false, ultimaAbertura: null, hoje: "2027-01-01" }
  expect(deveAbrirRevisao(base)).toBe(true) // nunca houve revisão
  expect(deveAbrirRevisao({ ...base, automatica: false })).toBe(false)
  expect(deveAbrirRevisao({ ...base, haAberta: true })).toBe(false)
  expect(deveAbrirRevisao({ ...base, ultimaAbertura: "2026-10-05" })).toBe(true) // última no trimestre anterior
  expect(deveAbrirRevisao({ ...base, hoje: "2027-02-10", ultimaAbertura: "2027-01-01" })).toBe(false) // já houve neste
})

test("revisão automática: lembretes semanais, véspera, prazo e vencido", async () => {
  const { lembreteDoDia, textoLembrete, diasEntre, somarDiasData } = await import("../../src/lib/acessos-revisao-agenda")
  expect(diasEntre("2026-11-01", "2026-11-15")).toBe(14)
  expect(somarDiasData("2026-12-25", 15)).toBe("2027-01-09")

  const aberto = "2026-11-01"
  const prazo = "2026-11-20"
  expect(lembreteDoDia(aberto, prazo, "2026-11-01")).toBeNull() // dia da abertura: já houve o aviso de abertura
  expect(lembreteDoDia(aberto, prazo, "2026-11-05")).toBeNull()
  expect(lembreteDoDia(aberto, prazo, "2026-11-08")).toBe("semanal")
  expect(lembreteDoDia(aberto, prazo, "2026-11-15")).toBe("semanal")
  expect(lembreteDoDia(aberto, prazo, "2026-11-18")).toBe("vespera")
  expect(lembreteDoDia(aberto, prazo, "2026-11-20")).toBe("prazo")
  expect(lembreteDoDia(aberto, prazo, "2026-11-21")).toBe("vencido")
  expect(lembreteDoDia(aberto, prazo, "2026-11-28")).toBeNull() // depois disso, só a Saúde do sistema

  expect(textoLembrete("prazo", "4º trimestre de 2026", 1, prazo)).toBe(
    "Revisão de acessos (4º trimestre de 2026): 1 pessoa da sua equipe ainda espera a sua confirmação. O prazo vence hoje."
  )
  expect(textoLembrete("semanal", "4º trimestre de 2026", 3, prazo)).toMatch(/3 pessoas .* Prazo: 20\/11\.$/)
})
