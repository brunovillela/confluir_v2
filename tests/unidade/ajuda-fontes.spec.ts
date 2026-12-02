import { expect, test } from "playwright/test"

import { separarFontes } from "../../src/lib/ajuda/fontes"

const INDICE = [
  { href: "/painel/ajuda/viagens", titulo: "Viagens" },
  { href: "/painel/ajuda/pessoal/ferias", titulo: "Férias" },
]

test("a linha FONTES sai do texto e vira link conferido", () => {
  const r = separarFontes("Abra Férias.\n\nFONTES: /painel/ajuda/pessoal/ferias, /painel/ajuda/viagens.", INDICE)
  expect(r.texto).toBe("Abra Férias.")
  expect(r.fontes.map((f) => f.titulo)).toEqual(["Férias", "Viagens"])
})

test("endereço inventado ou repetido não vira link", () => {
  const r = separarFontes("Ok.\nFONTES: /painel/ajuda/nao/existe, /painel/ajuda/viagens, /painel/ajuda/viagens", INDICE)
  expect(r.fontes.map((f) => f.href)).toEqual(["/painel/ajuda/viagens"])
})

test("fontes em lista, uma por linha", () => {
  const r = separarFontes("Ok.\n**FONTES:**\n- /painel/ajuda/viagens\n- /painel/ajuda/pessoal/ferias", INDICE)
  expect(r.texto).toBe("Ok.")
  expect(r.fontes).toHaveLength(2)
})

test("sem a linha, ou sem fonte, a resposta fica inteira", () => {
  expect(separarFontes("Só a resposta.", INDICE)).toEqual({ texto: "Só a resposta.", fontes: [] })
  expect(separarFontes("Não está no manual.\nFONTES: nenhuma", INDICE)).toEqual({ texto: "Não está no manual.", fontes: [] })
})

test("a palavra fontes no meio da resposta não corta o texto", () => {
  const t = "Em Receitas, as fontes: folha e boleto.\nDepois confira."
  expect(separarFontes(t, INDICE).texto).toBe(t)
})
