import { expect, test } from "playwright/test"

import { BASE_AJUDA } from "../../src/lib/ajuda/base-conhecimento"
import { AREAS_AJUDA } from "../../src/lib/ajuda/manifesto"
import {
  dividir,
  raiz,
  selecionarArtigos,
  termosDaPergunta,
  type ArtigoSelecionavel,
} from "../../src/lib/ajuda/selecao"

const titulos = new Map<string, string>()
for (const area of AREAS_AJUDA)
  for (const art of area.artigos) titulos.set(`${area.slug}/${art.slug}`, art.titulo)
const ARTIGOS: ArtigoSelecionavel[] = BASE_AJUDA.map((a) => ({
  ...a,
  titulo: titulos.get(`${a.area}/${a.slug}`),
}))

const ORC = { orcamento: 100000, reserva: (a: ArtigoSelecionavel) => a.area === "introducao" }

/** Os 3 artigos mais relevantes, como "area/slug". */
function top(pergunta: string, n = 3): string[] {
  return selecionarArtigos(pergunta, ARTIGOS, ORC)
    .artigos.slice(0, n)
    .map((a) => `${a.area}/${a.slug}`)
}

test("raiz junta plural, acento e terminações", () => {
  expect(termosDaPergunta("Como pedir férias?")).toEqual(["pedir", "feria"])
  expect(raiz("aprovacao")).toBe(raiz("aprovar"))
  expect(raiz("lancamentos")).toBe(raiz("lancamento"))
})

test("trechos respeitam o tamanho e não perdem texto", () => {
  const longo = ARTIGOS.reduce((a, b) => (b.texto.length > a.texto.length ? b : a))
  const partes = dividir(longo.texto)
  expect(partes.length).toBeGreaterThan(5)
  expect(partes.join("\n\n").replace(/\s+/g, "")).toBe(longo.texto.replace(/\s+/g, ""))
})

test("a pergunta acha o artigo da área certa, mesmo no fim do manual", () => {
  expect(top("como pedir férias pelo meu perfil")).toEqual(
    expect.arrayContaining([expect.stringMatching(/ferias|meu-perfil/)])
  )
  expect(top("como registrar a devolução do veículo e o hodômetro")).toEqual(
    expect.arrayContaining([expect.stringMatching(/^veiculos\//)])
  )
  expect(top("encerrar a apuração da urna")).toEqual(
    expect.arrayContaining([expect.stringMatching(/votac/)])
  )
  expect(top("como gerar a remessa de pagamento para o banco")).toEqual(
    expect.arrayContaining(["financeiro/remessas"])
  )
  expect(top("admitir funcionário novo")).toEqual(
    expect.arrayContaining(["pessoal/roteiros"])
  )
  expect(top("prestação de contas do caixa")).toEqual(
    expect.arrayContaining(["financeiro/caixa"])
  )
})

test("respeita o orçamento e põe o começo do artigo junto", () => {
  const s = selecionarArtigos("justificativa do ponto prazo", ARTIGOS, ORC)
  const total = s.artigos.reduce((n, a) => n + a.trechos.join("").length, 0)
  expect(total).toBeLessThanOrEqual(100000)
  const ponto = s.artigos.find((a) => a.slug === "ponto")
  expect(ponto).toBeTruthy()
  const original = ARTIGOS.find((a) => a.area === "pessoal" && a.slug === "ponto")!
  expect(ponto!.trechos[0]).toBe(dividir(original.texto)[0])
})

test("pergunta sem nenhuma palavra do manual cai na Introdução", () => {
  const s = selecionarArtigos("xyzzy qwerty", ARTIGOS, ORC)
  expect(s.semCasamento).toBe(true)
  expect(s.artigos.length).toBeGreaterThan(0)
  expect(s.artigos.every((a) => a.area === "introducao")).toBe(true)
})
