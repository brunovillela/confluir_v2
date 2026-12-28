import { expect, test } from "playwright/test"
import { createClient } from "@supabase/supabase-js"

import { comLimiteDeLeitura, comTeto, fetchLimitado } from "../../src/lib/supabase/leitura-limitada"

/** Responde na tentativa indicada; antes disso fica preso até ser cortado, como a conexão morta. */
function conexao(respondeNa: number) {
  let tentativas = 0
  const base = ((_u: unknown, init?: RequestInit) => {
    tentativas++
    if (tentativas >= respondeNa) return Promise.resolve(new Response(null, { status: 200, headers: { "content-range": "*/7" } }))
    return new Promise((_ok, falha) => {
      const vivo = setTimeout(() => falha(new Error("não foi cortada")), 5_000)
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(vivo)
        falha(init.signal!.reason)
      })
    })
  }) as typeof fetch
  const cliente = createClient("http://exemplo.test", "chave", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (u, i) => fetchLimitado(u, i, base) },
  })
  const contar = async () => cliente.from("filas").select("id", { count: "exact", head: true })
  return { contar, cliente, tentativas: () => tentativas }
}

test("leitura presa é cortada e repetida: a contagem sai certa", async () => {
  const c = conexao(2)
  const { valor, estourou } = await comLimiteDeLeitura(60, c.contar)
  expect(valor.count).toBe(7)
  expect(estourou).toBe(false)
  expect(c.tentativas()).toBe(2)
})

test("presa também na repetição: desiste e avisa que ficou incompleta", async () => {
  const c = conexao(99)
  const { valor, estourou } = await comLimiteDeLeitura(60, c.contar)
  expect(valor.error).toBeTruthy()
  expect(estourou).toBe(true)
  expect(c.tentativas()).toBe(2)
})

test("fora do trecho limitado e nas escritas, nada é cortado", async () => {
  const sinais: unknown[] = []
  const base = ((_u: unknown, init?: RequestInit) => {
    sinais.push(init?.signal)
    return Promise.resolve(new Response(null))
  }) as typeof fetch
  await fetchLimitado("http://exemplo.test", {}, base)
  await comLimiteDeLeitura(60, () => fetchLimitado("http://exemplo.test", { method: "POST" }, base))
  expect(sinais).toEqual([undefined, undefined])
})

test("teto da fila: conta que não termina vira null e marca incompleta", async () => {
  let avisos = 0
  const { valor, estourou } = await comLimiteDeLeitura(1_000, () => comTeto(30, new Promise<number>(() => {}), () => avisos++))
  expect([valor, estourou, avisos]).toEqual([null, true, 1])
  expect(await comTeto(1_000, Promise.resolve(3), () => avisos++)).toBe(3)
  expect(avisos).toBe(1)
})
