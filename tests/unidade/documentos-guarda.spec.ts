import { expect, test } from "playwright/test"

import {
  chaveDoTitulo,
  dataValida,
  documentoParecido,
  guardaEmTexto,
  lerGuarda,
  lerSugestaoDoLote,
  mesesEmTexto,
  tituloDoArquivo,
} from "../../src/lib/documentos-guarda"

const CATEGORIAS = [{ id: "a" }, { id: "b" }, { id: "c" }]
const ler = (d: Record<string, unknown> | null) => lerSugestaoDoLote(d, "alvara_sede-2026.pdf", CATEGORIAS)

test.describe("prazo de guarda", () => {
  test("texto do prazo", () => {
    expect([1, 12, 18, 60].map(mesesEmTexto)).toEqual(["1 mês", "1 ano", "18 meses", "5 anos"])
    expect(guardaEmTexto(null)).toBe("Prazo de guarda não definido")
  })
  test("anos viram meses; vazio fica sem prazo", () => {
    expect(lerGuarda("prazo", "5", "anos")).toEqual({ guarda: { tipo: "prazo", meses: 60 } })
    expect(lerGuarda("prazo", "5", "meses")).toEqual({ guarda: { tipo: "prazo", meses: 5 } })
    expect(lerGuarda("permanente", "5", "anos")).toEqual({ guarda: { tipo: "permanente" } })
    expect(lerGuarda("", "", "")).toEqual({ guarda: null })
  })
  test("recusa prazo zero, quebrado, negativo ou absurdo", () => {
    for (const n of ["", "0", "1.5", "-2", "101", "abc"]) expect(lerGuarda("prazo", n, "anos")).toHaveProperty("erro")
  })
})

test.describe("sugestão do envio em lote", () => {
  test("sem IA, o título sai do nome do arquivo", () => {
    expect(ler(null)).toEqual({ titulo: "Alvara sede 2026", categoriaIds: [], inicio: null, termino: null, semVigencia: false, resumo: null, tipo: null })
    expect(tituloDoArquivo("Ata - posse.pdf")).toBe("Ata - posse")
    expect(tituloDoArquivo(".pdf")).toBe("Documento sem título")
  })
  test("categoria só da lista, sem repetir", () => {
    expect(ler({ categorias: [2, 2, 9, 0, -1, "1", "x"] }).categoriaIds).toEqual(["b", "a"])
  })
  test("data que não existe ou fora de ordem não entra", () => {
    expect(["2026-02-30", "31/12/2026", "0001-01-01", null, "2028-02-29"].map(dataValida)).toEqual([null, null, null, null, "2028-02-29"])
    expect(ler({ vigencia_inicio: "2026-05-01", vigencia_termino: "2025-05-01" })).toMatchObject({ inicio: "2026-05-01", termino: null })
  })
  test("com término, não é indeterminada", () => {
    expect(ler({ vigencia_termino: "2027-01-01", sem_vigencia: true }).semVigencia).toBe(false)
    expect(ler({ sem_vigencia: true }).semVigencia).toBe(true)
  })
  test("tipo desconhecido é ignorado e o texto vem em uma linha", () => {
    expect(ler({ tipo: "alvara" }).tipo).toBeNull()
    expect(ler({ tipo: "procedimento", titulo: "  Um\n  título " })).toMatchObject({ tipo: "procedimento", titulo: "Um título" })
  })
})

test.describe("documento parecido", () => {
  const docs = [{ nome: "Alvará de Funcionamento 2025" }, { nome: "Estatuto" }]
  test("ano, acento e pontuação não contam", () => {
    expect(documentoParecido("ALVARA DE FUNCIONAMENTO - 2026", docs)).toBe(docs[0])
  })
  test("título diferente ou só com números não casa", () => {
    expect(documentoParecido("Alvará sanitário", docs)).toBeNull()
    expect(documentoParecido("2026", [{ nome: "2025" }])).toBeNull()
    expect(chaveDoTitulo("2026")).toBe("")
  })
})
