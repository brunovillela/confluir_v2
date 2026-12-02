import { expect, test } from "playwright/test"

import { ocorrenciaAbona, REGRAS_PADRAO } from "../../src/lib/ponto-apuracao"

// A lista como a apuração usa: minúscula e sem acento.
const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()
const abonam = [...REGRAS_PADRAO.ocorrenciasAbonam, "ACT 8ª", "Capacitação", "CONFRAT", "FESTA", "CLT MED"].map(sem)

test.describe("ocorrência que abona o dia (01/12/2026)", () => {
  test("nome inteiro, com ou sem acento e caixa", () => {
    expect(ocorrenciaAbona("Atestado", abonam)).toBe(true)
    expect(ocorrenciaAbona("FÉRIAS", abonam)).toBe(true)
    expect(ocorrenciaAbona("Atestado — Afastamento médico", abonam)).toBe(true)
  })

  test("abreviação cortada do espelho do Secullum", () => {
    expect(ocorrenciaAbona("ATESTAD", abonam)).toBe(true)
    expect(ocorrenciaAbona("COMPE", abonam)).toBe(true)
    expect(ocorrenciaAbona("Fer", abonam)).toBe(true)
    expect(ocorrenciaAbona("CAPACIT", abonam)).toBe(true)
    expect(ocorrenciaAbona("ACT 8ª", abonam)).toBe(true)
  })

  test("o que não abona continua contando", () => {
    expect(ocorrenciaAbona("BANCO H", abonam)).toBe(false)
    expect(ocorrenciaAbona("Falta", abonam)).toBe(false)
    expect(ocorrenciaAbona("AT", abonam)).toBe(false)
    expect(ocorrenciaAbona(null, abonam)).toBe(false)
    expect(ocorrenciaAbona("", abonam)).toBe(false)
  })

  test("várias no mesmo dia: basta uma", () => {
    expect(ocorrenciaAbona("CAPACIT; BANCO H", abonam)).toBe(true)
    expect(ocorrenciaAbona("FÉRIAS/Feriado", abonam)).toBe(true)
  })
})
