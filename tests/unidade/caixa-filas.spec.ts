import { readFileSync } from "node:fs"

import { expect, test } from "playwright/test"

import {
  AREAS_CAIXA,
  FONTES_ALCADA,
  FONTES_PESSOAIS,
  FONTES_SEM_RESPONSAVEL,
  NOMES_FILAS,
  publicoDoAviso,
  separarPorResponsavel,
  situacaoNaCaixa,
  tipoDaFonte,
} from "../../src/lib/caixa-filas"

const fonte = readFileSync("src/lib/db/pendencias.ts", "utf8")
const chaves = [...new Set([...fonte.matchAll(/chave: "([a-z0-9_]+)"/g)].map((m) => m[1]))]

test("toda fonte da Caixa está classificada (pessoal, alçada ou fila de uma área)", () => {
  expect(chaves.length).toBeGreaterThan(40)
  const filas = new Set(AREAS_CAIXA.flatMap((a) => a.filas))
  const soltas = chaves.filter((c) => !FONTES_PESSOAIS.has(c) && !FONTES_ALCADA.has(c) && !FONTES_SEM_RESPONSAVEL.has(c) && !filas.has(c))
  expect(soltas).toEqual([])
})

test("nenhuma fila está em duas áreas nem é também pessoal", () => {
  const todas = AREAS_CAIXA.flatMap((a) => a.filas)
  expect(new Set(todas).size).toBe(todas.length)
  expect(todas.filter((f) => FONTES_PESSOAIS.has(f) || FONTES_ALCADA.has(f) || FONTES_SEM_RESPONSAVEL.has(f))).toEqual([])
  expect(todas.filter((f) => !chaves.includes(f))).toEqual([])
  expect(todas.filter((f) => !NOMES_FILAS[f])).toEqual([])
  expect(new Set(AREAS_CAIXA.map((a) => a.id)).size).toBe(AREAS_CAIXA.length)
})

test("o acesso de cada área é o mesmo portão das filas dela em pendencias.ts", () => {
  const linhas = fonte.split(/\r?\n/)
  const portaoDe = (fila: string): string[] => {
    let i = linhas.findIndex((l) => l.includes(`chave: "${fila}"`))
    for (; i >= 0; i--) {
      const m = linhas[i].match(/pode\("([a-z_]+)"(?:, \[([^\]]*)\])?\)/)
      if (m) return [m[1], ...(m[2] ?? "").split(",").map((x) => x.trim().replace(/"/g, "")).filter(Boolean)]
      const p = linhas[i].match(/p\["([a-z_]+)"\] === true/)
      if (p) return [p[1]]
    }
    return []
  }
  for (const area of AREAS_CAIXA) {
    for (const fila of area.filas) expect(portaoDe(fila), `${area.id} › ${fila}`).toEqual([...area.acesso])
  }
})

test("tipo da fonte", () => {
  expect(tipoDaFonte("ordens")).toBe("alcada")
  expect(tipoDaFonte("ferias")).toBe("fila")
  expect(tipoDaFonte("assinaturas")).toBe("pessoal")
  expect(tipoDaFonte("fonte_nova_desconhecida")).toBe("pessoal")
})

const resp = new Map([
  ["area:pessoal_ponto", ["ana"]],
  ["fila:ponto_justificativas", ["bia"]],
])

test("responsável da área, exceção da fila, acompanhar e sem responsável", () => {
  const nada = new Set<string>()
  expect(situacaoNaCaixa("ponto_conferir", "ana", resp, nada)).toBe("minha")
  expect(situacaoNaCaixa("ponto_conferir", "bia", resp, nada)).toBe("outra")
  // a exceção da fila vence a área
  expect(situacaoNaCaixa("ponto_justificativas", "bia", resp, nada)).toBe("minha")
  expect(situacaoNaCaixa("ponto_justificativas", "ana", resp, nada)).toBe("outra")
  expect(situacaoNaCaixa("ponto_conferir", "bia", resp, new Set(["ponto_conferir"]))).toBe("acompanhada")
  expect(situacaoNaCaixa("viagens", "bia", resp, nada)).toBe("sem_responsavel")
  // pessoal e alçada nunca saem
  expect(situacaoNaCaixa("assinaturas", "bia", resp, nada)).toBe("minha")
  expect(situacaoNaCaixa("ordens", "bia", resp, nada)).toBe("minha")
  // sem usuário (rotina), tudo fica
  expect(situacaoNaCaixa("ponto_conferir", undefined, resp, nada)).toBe("minha")
})

test("separar a lista", () => {
  const lista = ["ponto_conferir", "ponto_justificativas", "viagens", "assinaturas"].map((chave) => ({ chave, quantidade: 1 }))
  const { minhas, outras } = separarPorResponsavel(lista, "bia", resp, new Set())
  expect(minhas.map((p) => p.chave)).toEqual(["ponto_justificativas", "viagens", "assinaturas"])
  expect(minhas.find((p) => p.chave === "viagens")?.semResponsavel).toBe(true)
  expect(outras.map((p) => p.chave)).toEqual(["ponto_conferir"])
})

test("público do aviso de pedido novo", () => {
  const comAcesso = [{ id: "ana" }, { id: "bia" }, { id: "caio" }]
  expect(publicoDoAviso("ponto_conferir", comAcesso, resp, new Set()).map((d) => d.id)).toEqual(["ana"])
  expect(publicoDoAviso("ponto_conferir", comAcesso, resp, new Set(["caio"])).map((d) => d.id)).toEqual(["ana", "caio"])
  expect(publicoDoAviso("viagens", comAcesso, resp, new Set()).map((d) => d.id)).toEqual(["ana", "bia", "caio"])
  // responsável que perdeu o acesso: o pedido volta a ir para todos com acesso
  expect(publicoDoAviso("ponto_justificativas", [{ id: "ana" }], resp, new Set()).map((d) => d.id)).toEqual(["ana"])
})
