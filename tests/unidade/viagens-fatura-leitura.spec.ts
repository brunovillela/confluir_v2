import { expect, test } from "playwright/test"

import {
  casarLinhasComItens,
  palavrasDoNome,
  quartosNaFatura,
  semelhancaNome,
  type ItemCandidato,
  type LinhaLida,
} from "../../src/lib/viagens-fatura-leitura"

const linha = (l: Partial<LinhaLida>): LinhaLida => ({
  tipo: null,
  pessoas: [],
  localizador: null,
  origem: null,
  destino: null,
  data: null,
  cidade: null,
  checkin: null,
  checkout: null,
  valor: null,
  texto: "",
  ...l,
})

const item = (i: Partial<ItemCandidato> & { itemId: string }): ItemCandidato => ({
  tipo: "passagem",
  beneficiarioNome: "",
  localizador: null,
  origem: null,
  destino: null,
  data: null,
  cidade: null,
  checkin: null,
  checkout: null,
  ...i,
})

test.describe("leitura da fatura de viagens: casamento das linhas", () => {
  test("nome no formato da companhia aérea", () => {
    expect(palavrasDoNome("RIBEIRO/MARIANA SOUZA MRS")).toEqual(["ribeiro", "mariana", "souza"])
    expect(semelhancaNome("RIBEIRO/MARIANA", "Mariana Souza Ribeiro")).toBe(1)
    // Sobrenome que não é o dela: não confere.
    expect(semelhancaNome("SILVA/MARIANA", "Mariana Souza Ribeiro")).toBe(0)
    // Só o primeiro nome: fraco.
    expect(semelhancaNome("Mariana", "Mariana Souza Ribeiro")).toBe(0.5)
    expect(semelhancaNome("Carlos Andrade", "Carlos Andrade da Silva")).toBe(1)
  })

  test("casa pela pessoa e pela data; o localizador reforça", () => {
    const itens = [
      item({ itemId: "ida", beneficiarioNome: "Mariana Souza Ribeiro", origem: "Rio de Janeiro (SDU)", destino: "Brasília (BSB)", data: "2026-10-27", localizador: "ABC123" }),
      item({ itemId: "volta", beneficiarioNome: "Mariana Souza Ribeiro", origem: "Brasília (BSB)", destino: "Rio de Janeiro (SDU)", data: "2026-10-30" }),
      item({ itemId: "outro", beneficiarioNome: "Carlos Andrade da Silva", origem: "Rio de Janeiro (SDU)", destino: "Brasília (BSB)", data: "2026-10-27" }),
    ]
    const { casamentos, semItem } = casarLinhasComItens(
      [
        linha({ tipo: "passagem", pessoas: ["RIBEIRO/MARIANA"], origem: "SDU", destino: "BSB", data: "2026-10-27", valor: 720, localizador: "abc-123" }),
        linha({ tipo: "passagem", pessoas: ["RIBEIRO/MARIANA"], origem: "BSB", destino: "SDU", data: "2026-10-30", valor: 650.5 }),
        linha({ tipo: "passagem", pessoas: ["SANTOS/JOAO"], origem: "SDU", destino: "BSB", data: "2026-10-27", valor: 700 }),
      ],
      itens
    )
    expect(casamentos.map((c) => [c.itemId, c.linha, c.valor])).toEqual(
      expect.arrayContaining([
        ["ida", 0, 720],
        ["volta", 1, 650.5],
      ])
    )
    expect(casamentos).toHaveLength(2)
    // João não está entre os itens: fica sem item, não cai no Carlos.
    expect(semItem).toEqual([{ linha: 2, pessoa: "SANTOS/JOAO" }])
  })

  test("data e cidade sozinhas não casam", () => {
    const { casamentos } = casarLinhasComItens(
      [linha({ tipo: "passagem", pessoas: [], origem: "SDU", destino: "BSB", data: "2026-10-27", valor: 500 })],
      [item({ itemId: "x", beneficiarioNome: "Mariana Souza Ribeiro", origem: "SDU", destino: "BSB", data: "2026-10-27" })]
    )
    expect(casamentos).toHaveLength(0)
  })

  test("localizador igual sem nome na linha casa; com nome de outra pessoa, não", () => {
    const itens = [item({ itemId: "x", beneficiarioNome: "Mariana Souza Ribeiro", data: "2026-10-27", localizador: "XYZ789" })]
    expect(casarLinhasComItens([linha({ tipo: "passagem", localizador: "XYZ789", valor: 300 })], itens).casamentos).toHaveLength(1)
    expect(
      casarLinhasComItens([linha({ tipo: "passagem", pessoas: ["SANTOS/JOAO"], localizador: "XYZ789", valor: 300 })], itens).casamentos
    ).toHaveLength(0)
  })

  test("quarto coletivo: a linha com dois hóspedes é dividida em partes iguais", () => {
    const itens = [
      item({ itemId: "h1", tipo: "hospedagem", beneficiarioNome: "Mariana Souza Ribeiro", cidade: "Brasília", checkin: "2026-10-27", checkout: "2026-10-30" }),
      item({ itemId: "h2", tipo: "hospedagem", beneficiarioNome: "Carlos Andrade da Silva", cidade: "Brasília", checkin: "2026-10-27", checkout: "2026-10-30" }),
    ]
    const { casamentos } = casarLinhasComItens(
      [linha({ tipo: "hospedagem", pessoas: ["Mariana Ribeiro", "Carlos Andrade"], cidade: "Brasilia", checkin: "2026-10-27", checkout: "2026-10-30", valor: 1000.01 })],
      itens
    )
    const porItem = Object.fromEntries(casamentos.map((c) => [c.itemId, c.valor]))
    expect(porItem).toEqual({ h1: 500.01, h2: 500 })
  })

  test("inicial e tratamento: RIBEIRO/M MRS é Mariana, RIBEIRO/J não; nome curto vale", () => {
    expect(semelhancaNome("RIBEIRO/M MRS", "Mariana Souza Ribeiro")).toBe(0.7)
    expect(semelhancaNome("RIBEIRO/J MR", "Mariana Souza Ribeiro")).toBe(0)
    expect(semelhancaNome("SOUZA/MARIANA MISS", "Mariana Souza Ribeiro")).toBe(1)
    expect(semelhancaNome("LI/WEI MSTR", "Wei Li")).toBe(1)
  })

  test("homônimos no mesmo voo: duas Ribeiro e a linha só com o sobrenome viram aviso, não palpite", () => {
    const itens = [
      item({ itemId: "mariana", beneficiarioNome: "Mariana Souza Ribeiro", data: "2026-10-27" }),
      item({ itemId: "joana", beneficiarioNome: "Joana Ribeiro", data: "2026-10-27" }),
    ]
    const r = casarLinhasComItens([linha({ tipo: "passagem", pessoas: ["RIBEIRO"], data: "2026-10-27", valor: 500 })], itens)
    expect(r.casamentos).toHaveLength(0)
    expect(r.ambiguos).toEqual([{ linha: 0, pessoa: "RIBEIRO" }])
    // Com a inicial, desempata.
    const comInicial = casarLinhasComItens([linha({ tipo: "passagem", pessoas: ["RIBEIRO/J"], data: "2026-10-27", valor: 500 })], itens)
    expect(comInicial.casamentos.map((c) => c.itemId)).toEqual(["joana"])
  })

  test("ida e volta sem data na linha: empate, nenhum dos dois é marcado", () => {
    const itens = [
      item({ itemId: "ida", beneficiarioNome: "Mariana Souza Ribeiro", data: "2026-10-27" }),
      item({ itemId: "volta", beneficiarioNome: "Mariana Souza Ribeiro", data: "2026-10-30" }),
    ]
    const r = casarLinhasComItens([linha({ tipo: "passagem", pessoas: ["RIBEIRO/MARIANA"], valor: 900 })], itens)
    expect(r.casamentos).toHaveLength(0)
    expect(r.ambiguos).toHaveLength(1)
  })

  test("localizador de grupo sem nome na linha não escolhe ninguém", () => {
    const itens = [
      item({ itemId: "a", beneficiarioNome: "Mariana Souza Ribeiro", localizador: "GRP777" }),
      item({ itemId: "b", beneficiarioNome: "Carlos Andrade da Silva", localizador: "GRP777" }),
    ]
    const r = casarLinhasComItens([linha({ tipo: "passagem", localizador: "GRP777", valor: 1800 })], itens)
    expect(r.casamentos).toHaveLength(0)
    // Com o nome, casa.
    const comNome = casarLinhasComItens([linha({ tipo: "passagem", pessoas: ["ANDRADE/CARLOS"], localizador: "GRP777", valor: 900 })], itens)
    expect(comNome.casamentos.map((c) => c.itemId)).toEqual(["b"])
  })

  test("tipo diferente não casa (passagem × hospedagem)", () => {
    const { casamentos } = casarLinhasComItens(
      [linha({ tipo: "hospedagem", pessoas: ["Mariana Souza Ribeiro"], checkin: "2026-10-27" })],
      [item({ itemId: "p", tipo: "passagem", beneficiarioNome: "Mariana Souza Ribeiro", data: "2026-10-27" })]
    )
    expect(casamentos).toHaveLength(0)
  })
})

test.describe("leitura da fatura de viagens: quarto dividido", () => {
  const quarto = new Map([["a", "q1"], ["b", "q1"], ["c", "q2"]])
  const casa = (itemId: string, n: number, valor: number | null) => ({ itemId, linha: n, pessoa: itemId, valor, pontos: 90 })

  test("a linha de um quarto vale inteira, mesmo com hóspede que não casou", () => {
    const linhas = [linha({ tipo: "hospedagem", pessoas: ["A", "B", "X"], valor: 900 })]
    const r = quartosNaFatura([casa("a", 0, 300), casa("b", 0, 300)], linhas, quarto)
    expect(r.quartos.get("q1")).toEqual({ valor: 900, linhas: [0] })
    expect(r.linhasInteiras.has(0)).toBe(true)
  })

  test("uma linha por hóspede soma; sem valor na fatura fica nulo", () => {
    const linhas = [linha({ valor: 300.1 }), linha({ valor: 300.2 }), linha({ valor: null })]
    const r = quartosNaFatura([casa("a", 0, 300.1), casa("b", 1, 300.2), casa("c", 2, null)], linhas, quarto)
    expect(r.quartos.get("q1")?.valor).toBe(600.3)
    expect(r.quartos.get("q2")?.valor).toBeNull()
  })

  test("linha com dois quartos, ou quarto e avulsa, entra pelas partes", () => {
    const linhas = [linha({ valor: 900 })]
    const r = quartosNaFatura([casa("a", 0, 300), casa("c", 0, 300), casa("solto", 0, 300)], linhas, quarto)
    expect(r.quartos.get("q1")?.valor).toBe(300)
    expect(r.quartos.get("q2")?.valor).toBe(300)
    expect(r.linhasInteiras.size).toBe(0)
  })
})
