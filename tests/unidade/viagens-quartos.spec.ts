import { expect, test } from "playwright/test"

import {
  citado,
  conferirQuartosDaFatura,
  dividirCentavos,
  estadiasSeCruzam,
  noitesDe,
  nomeDoQuarto,
  pesoDaSugestao,
  quartosComOcupantes,
} from "../../src/lib/viagens-quartos"

test.describe("quartos divididos em Viagens", () => {
  test("divisão igual: a sobra vai para a maior parte e a soma bate", () => {
    expect(dividirCentavos(10000, [1, 1, 1])).toEqual([3334, 3333, 3333])
    expect(dividirCentavos(90000, [1, 1])).toEqual([45000, 45000])
  })

  test("divisão por noites", () => {
    expect(dividirCentavos(10000, [3, 1])).toEqual([7500, 2500])
    expect(dividirCentavos(10001, [1, 2])).toEqual([3333, 6668])
  })

  test("sem noites, divide igual; sem ninguém, nada", () => {
    expect(dividirCentavos(100, [0, 0])).toEqual([50, 50])
    expect(dividirCentavos(100, [])).toEqual([])
  })

  test("noites e estadias que se cruzam", () => {
    expect(noitesDe("2026-12-30", "2027-01-02")).toBe(3)
    const a = { checkin: "2026-12-10", checkout: "2026-12-12" }
    expect(estadiasSeCruzam(a, { checkin: "2026-12-11", checkout: "2026-12-14" })).toBe(true)
    // Um sai no dia em que o outro entra: não dividem noite.
    expect(estadiasSeCruzam(a, { checkin: "2026-12-12", checkout: "2026-12-14" })).toBe(false)
  })

  test("nome do quarto", () => {
    expect(nomeDoQuarto(2)).toBe("quarto duplo")
    expect(nomeDoQuarto(5)).toBe("quarto para 5 pessoas")
  })

  test("preferência citada em texto livre", () => {
    expect(citado("João Pereira ou Ana", "João Carlos Pereira")).toBe(true)
    expect(citado("joao", "João Carlos Pereira")).toBe(true)
    expect(citado("João Souza", "João Carlos Pereira")).toBe(false)
    expect(citado(null, "João")).toBe(false)
  })

  test("sugestões: mesma cidade, preferência e quem pediu coletivo primeiro", () => {
    const eu = { nome: "Ana Lima", cidade: "Brasília", quartoPedido: "coletivo", dividirCom: "Bia Costa" }
    const bia = { nome: "Bia Costa", cidade: "brasilia", quartoPedido: "individual", dividirCom: null }
    const carla = { nome: "Carla Dias", cidade: "Brasília", quartoPedido: "coletivo", dividirCom: null }
    const dora = { nome: "Dora Reis", cidade: "Macaé", quartoPedido: "coletivo", dividirCom: "Ana Lima" }
    const ordem = [dora, carla, bia].sort((x, y) => pesoDaSugestao(eu, y) - pesoDaSugestao(eu, x))
    expect(ordem.map((o) => o.nome)).toEqual(["Bia Costa", "Carla Dias", "Dora Reis"])
  })
})

test.describe("quarto na exportação", () => {
  const viagem = (nome: string, situacao: string, id: string, quartoId: string | null, reservado = false) => ({
    beneficiarioNome: nome,
    situacao,
    itens: [{ id, quartoId, reservado }],
  })

  test("tipo e ocupantes, iguais em todas as linhas do quarto", () => {
    const q = quartosComOcupantes([
      viagem("Caio", "atendida", "c", "q1", true),
      viagem("Ana", "em_atendimento", "a", "q1", true),
      viagem("Bia", "solicitada", "b", null),
    ])
    expect(q.get("a")).toBe("Quarto duplo: Ana, Caio")
    expect(q.get("c")).toBe(q.get("a"))
    expect(q.has("b")).toBe(false)
  })

  test("cancelada antes da reserva sai do quarto; depois, fica", () => {
    const base = [viagem("Ana", "atendida", "a", "q", true), viagem("Bia", "atendida", "b", "q", true)]
    expect(quartosComOcupantes([...base, viagem("Caio", "cancelada", "c", "q")]).get("a")).toBe("Quarto duplo: Ana, Bia")
    expect(quartosComOcupantes([...base, viagem("Caio", "cancelada", "c", "q", true)]).get("c")).toBe(
      "Quarto triplo: Ana, Bia, Caio"
    )
  })
})

test.describe("quarto na fatura", () => {
  const faturaveis = [
    { itemId: "a", quartoId: "q", beneficiarioNome: "Ana" },
    { itemId: "b", quartoId: "q", beneficiarioNome: "Bia" },
    { itemId: "c", quartoId: null, beneficiarioNome: "Caio" },
  ]
  const q = (total: number) => [{ quartoId: "q", total, divisao: "igual" as const }]

  test("entra inteiro, e as partes somam o total", () => {
    const ambos = [{ itemId: "a", valor: 100.5 }, { itemId: "b", valor: 0 }]
    expect(conferirQuartosDaFatura(faturaveis, ambos, q(100.5))).toBeNull()
    expect(conferirQuartosDaFatura(faturaveis, [{ itemId: "a", valor: 10 }], q(10))).toContain("falta Bia")
    expect(conferirQuartosDaFatura(faturaveis, ambos, q(90))).toContain("somam R$ 100,50")
    expect(conferirQuartosDaFatura(faturaveis, ambos, q(0))).toContain("valor total")
  })

  test("quarto que mudou, e item avulso", () => {
    expect(conferirQuartosDaFatura(faturaveis, [{ itemId: "c", valor: 10 }], [])).toBeNull()
    expect(conferirQuartosDaFatura(faturaveis, [{ itemId: "c", valor: 10 }], q(10))).toContain("recarregue")
    expect(conferirQuartosDaFatura(faturaveis, [{ itemId: "a", valor: 5 }, { itemId: "b", valor: 5 }], [])).toContain("recarregue")
  })
})
