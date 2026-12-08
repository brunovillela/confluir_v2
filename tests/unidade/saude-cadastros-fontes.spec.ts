import { expect, test } from "playwright/test"

import {
  GRUPO_SEM_VINCULO,
  indiceConcentracao,
  resumirPorFonte,
  type ItemSaudeFonte,
} from "../../src/lib/saude-cadastros-fontes"

const item = (grupo: string, tipos: string[] = [], faltasVinculo: string[] = [], extra: Partial<ItemSaudeFonte> = {}): ItemSaudeFonte => ({
  grupo,
  tipos,
  faltasVinculo,
  apontamento: false,
  variasFontes: false,
  ...extra,
})

test.describe("saúde dos cadastros por fonte", () => {
  test("agrupa, conta completos e pendentes e soma o total", () => {
    const itens = [
      item("fonte-a"),
      item("fonte-a", ["vinculo"], ["v_ficha", "v_cargo"]),
      item("fonte-a", ["cpf", "vinculo"], ["v_ficha"], { apontamento: true }),
      item("fonte-b", [], [], { apontamento: true, variasFontes: true }),
      item(GRUPO_SEM_VINCULO, ["historico"]),
    ]
    const r = resumirPorFonte(itens)
    expect(r.reduce((s, x) => s + x.ativos, 0)).toBe(itens.length)
    const a = r.find((x) => x.grupo === "fonte-a")!
    expect(a).toMatchObject({ ativos: 3, completos: 1, pendentes: 2, comApontamento: 1 })
    expect(a.porTipo).toEqual({ vinculo: 2, cpf: 1 })
    expect(a.porCampoVinculo).toEqual({ v_ficha: 2, v_cargo: 1 })
    const b = r.find((x) => x.grupo === "fonte-b")!
    // Apontamento não derruba: segue completo.
    expect(b).toMatchObject({ ativos: 1, completos: 1, pendentes: 0, comApontamento: 1, comOutraFonte: 1 })
  })

  test("ordena por pendentes e, no empate, por ativos", () => {
    const r = resumirPorFonte([
      item("pequena", ["cpf"]),
      item("grande", ["cpf"]),
      item("grande"),
      item("maior", ["cpf"]),
      item("maior", ["nome"]),
    ])
    expect(r.map((x) => x.grupo)).toEqual(["maior", "grande", "pequena"])
  })

  test("não conta o mesmo tipo duas vezes na mesma pessoa", () => {
    const [r] = resumirPorFonte([item("f", ["vinculo", "vinculo"], ["v_ficha", "v_ficha"])])
    expect(r.porTipo.vinculo).toBe(1)
    expect(r.porCampoVinculo.v_ficha).toBe(1)
  })

  test("concentração: parte nos pendentes ÷ parte nos ativos", () => {
    const [r] = resumirPorFonte([item("f", ["cpf"]), item("f", ["cpf"]), item("f")])
    // 2 de 4 pendentes (50%) com 3 de 12 ativos (25%) → 2×.
    expect(indiceConcentracao(r, 12, 4)).toBeCloseTo(2)
    expect(indiceConcentracao(r, 12, 0)).toBeNull()
  })
})
