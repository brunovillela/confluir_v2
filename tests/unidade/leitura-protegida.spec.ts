import { expect, test } from "playwright/test"

import { leituraProtegida } from "../../src/lib/leitura-protegida"

// Proteção contra a avalanche que derrubou o banco (04/12 e 10–11/12/2026):
// pedidos simultâneos dividem uma leitura, e a falha não gera nova tentativa
// a cada pedido.

const silenciar = () => {
  const original = console.error
  console.error = () => {}
  return () => {
    console.error = original
  }
}

test("pedidos simultâneos fazem uma leitura só e depois usam o cache", async () => {
  const l = leituraProtegida<number>({ nome: "t", validadeMs: 60_000 })
  let leituras = 0
  const calcular = async () => {
    leituras++
    await new Promise((r) => setTimeout(r, 20))
    return 42
  }
  const r = await Promise.all([l.ler("a", calcular), l.ler("a", calcular), l.ler("a", calcular)])
  expect(r).toEqual([42, 42, 42])
  expect(await l.ler("a", calcular)).toBe(42)
  expect(leituras).toBe(1)
  // Outra chave (outra entidade) é outra leitura.
  await l.ler("b", calcular)
  expect(leituras).toBe(2)
})

test("após falha, vale o último resultado bom e o banco não é chamado na pausa", async () => {
  const volta = silenciar()
  try {
    const l = leituraProtegida<number>({ nome: "t", validadeMs: 0, pausaAposFalhaMs: 60_000 })
    let leituras = 0
    expect(await l.ler("a", async () => (leituras++, 7))).toBe(7)
    const falha = async () => {
      leituras++
      throw new Error("banco fora")
    }
    expect(await l.ler("a", falha)).toBe(7)
    expect(await l.ler("a", falha)).toBe(7)
    expect(leituras).toBe(2)
  } finally {
    volta()
  }
})

test("sem resultado bom, o erro se repete na pausa sem nova leitura", async () => {
  const volta = silenciar()
  try {
    const l = leituraProtegida<number>({ nome: "t", validadeMs: 60_000, pausaAposFalhaMs: 60_000 })
    let leituras = 0
    const falha = async (): Promise<number> => {
      leituras++
      throw new Error("banco fora")
    }
    await expect(l.ler("a", falha)).rejects.toThrow("banco fora")
    await expect(l.ler("a", falha)).rejects.toThrow("banco fora")
    expect(leituras).toBe(1)
  } finally {
    volta()
  }
})

test("invalidar descarta o cache e a leitura em andamento não é guardada", async () => {
  const l = leituraProtegida<number>({ nome: "t", validadeMs: 60_000 })
  let valor = 1
  let soltar = () => {}
  const lenta = l.ler("a", () => new Promise<number>((r) => (soltar = () => r(valor))))
  l.invalidar()
  valor = 2
  await new Promise((r) => setTimeout(r, 0)) // a leitura começa no tick seguinte
  soltar()
  expect(await lenta).toBe(2)
  valor = 3
  // A leitura antiga não ficou no cache: esta lê de novo.
  expect(await l.ler("a", async () => valor)).toBe(3)
  expect(await l.ler("a", async () => 99)).toBe(3)
})
