import { expect, test } from "playwright/test"

import { MODULOS_NOVIDADE, NOVIDADES, porModulo } from "../../src/lib/novidades"

// Regra do "O que há de novo" (AGENTS.md): todo item diz o módulo, e o texto
// não repete o nome do módulo no começo (ele já é o título do grupo).

test("todo item tem um módulo da lista e texto", () => {
  for (const n of NOVIDADES) {
    for (const i of n.itens) {
      expect(MODULOS_NOVIDADE, `${n.id}: ${i.texto.slice(0, 60)}`).toContain(i.modulo)
      expect(i.texto.trim().length, `${n.id}: item vazio`).toBeGreaterThan(10)
    }
  }
})

test("o texto não começa repetindo o módulo", () => {
  for (const n of NOVIDADES) {
    for (const i of n.itens) {
      const repete = [": ", " → "].some((sep) => i.texto.startsWith(i.modulo + sep))
      expect(repete, `${n.id}: tire "${i.modulo}" do começo de "${i.texto.slice(0, 60)}"`).toBe(false)
    }
  }
})

test("entregas em ordem, da mais recente, sem data repetida", () => {
  const ids = NOVIDADES.map((n) => n.id)
  expect(ids.every((id) => /^\d{4}-\d{2}-\d{2}$/.test(id))).toBe(true)
  expect(new Set(ids).size).toBe(ids.length)
  expect([...ids].sort().reverse()).toEqual(ids)
})

test("porModulo segue a ordem dos módulos e não perde item", () => {
  for (const n of NOVIDADES) {
    const grupos = porModulo(n.itens)
    expect(grupos.reduce((t, g) => t + g.textos.length, 0)).toBe(n.itens.length)
    const ordem = grupos.map((g) => MODULOS_NOVIDADE.indexOf(g.modulo))
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem)
  }
})
