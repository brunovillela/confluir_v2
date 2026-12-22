import { expect, test } from "playwright/test"

import { divergenciasDaNota, mesmaNota, normalizarNota } from "../../src/lib/nota-conferencia"

// CNPJs públicos, com dígitos verificadores válidos.
const PETROBRAS = "33000167000101"
const PETROBRAS_FILIAL = "33000167064304"
const BB = "00000000000191"
const nota = (d: Record<string, unknown> = {}) =>
  normalizarNota({ tipo: "NF-e", comprova: true, numero: "000.123", emitenteDoc: PETROBRAS, dataEmissao: "2026-12-05", valorTotal: 1500, ...d })

test.describe("conferência da nota com a ordem", () => {
  test("tudo igual: nada a apontar", () => {
    expect(divergenciasDaNota(nota(), { valor: 1500, docFavorecido: PETROBRAS })).toEqual([])
  })
  test("valor diferente aponta os dois valores", () => {
    const p = divergenciasDaNota(nota(), { valor: 1050, docFavorecido: PETROBRAS })
    expect(p).toHaveLength(1)
    expect(p[0]).toMatch(/1\.500,00.*1\.050,00/)
  })
  test("NFS-e com retenção: vale o bruto ou o líquido", () => {
    const n = nota({ valorLiquido: 1425.5 })
    expect(divergenciasDaNota(n, { valor: 1425.5, docFavorecido: PETROBRAS })).toEqual([])
    expect(divergenciasDaNota(n, { valor: 1500, docFavorecido: PETROBRAS })).toEqual([])
    expect(divergenciasDaNota(n, { valor: 1400, docFavorecido: PETROBRAS })).toHaveLength(1)
  })
  test("emitente: outro CNPJ aponta, filial do mesmo não", () => {
    expect(divergenciasDaNota(nota({ emitenteDoc: BB }), { valor: 1500, docFavorecido: PETROBRAS })[0]).toContain("emitida por")
    if (normalizarNota({ emitenteDoc: PETROBRAS_FILIAL }).emitenteDoc) {
      expect(divergenciasDaNota(nota({ emitenteDoc: PETROBRAS_FILIAL }), { valor: 1500, docFavorecido: PETROBRAS })).toEqual([])
    }
  })
  test("o que não foi lido, ou foi lido errado, não vira apontamento", () => {
    expect(divergenciasDaNota(normalizarNota({}), { valor: 1500, docFavorecido: PETROBRAS })).toEqual([])
    expect(normalizarNota({ emitenteDoc: "33000167000102" }).emitenteDoc).toBeNull()
    expect(divergenciasDaNota(nota(), { valor: 1500, docFavorecido: "44555666000177" })).toEqual([])
  })
  test("boleto no lugar da nota", () => {
    expect(divergenciasDaNota(nota({ tipo: "Boleto", comprova: false }), { valor: 1500, docFavorecido: PETROBRAS })[0]).toContain("Boleto")
  })
  test("mesma nota: pela chave, ou por número e data", () => {
    const c1 = "1".repeat(44)
    expect(mesmaNota(nota({ chave: c1 }), nota({ chave: c1, numero: "9" }))).toBe(true)
    expect(mesmaNota(nota({ chave: c1 }), nota({ chave: "2".repeat(44) }))).toBe(false)
    expect(mesmaNota(nota(), nota({ numero: "123" }))).toBe(true)
    expect(mesmaNota(nota(), nota({ dataEmissao: "2026-11-05" }))).toBe(false)
    expect(mesmaNota(nota({ numero: null }), nota({ numero: null }))).toBe(false)
  })
})
