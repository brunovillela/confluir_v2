import { expect, test } from "playwright/test"

import { pseudonimos } from "../../src/lib/ia-pseudonimos"

test.describe("IA: nomes trocados por códigos", () => {
  test("cada nome vira um código estável e volta na resposta", () => {
    const { codigo, restaurar } = pseudonimos(["Ana Souza", "Bruno Lima", "Ana Souza"])
    expect(codigo("Ana Souza")).toBe("F01")
    expect(codigo("Bruno Lima")).toBe("F02")
    const resposta = {
      panorama: "F02 concentra as horas; a funcionária F01 também (F01, F02).",
      acompanhar_funcionarios: [{ nome: "F01", motivo: "x", sugestao: "y" }],
      n: 3,
    }
    expect(restaurar(resposta)).toEqual({
      panorama: "Bruno Lima concentra as horas; a funcionária Ana Souza também (Ana Souza, Bruno Lima).",
      acompanhar_funcionarios: [{ nome: "Ana Souza", motivo: "x", sugestao: "y" }],
      n: 3,
    })
  })
  test("código desconhecido fica como veio; palavra com F e dígitos no meio não é código", () => {
    expect(pseudonimos(["Ana"]).restaurar("F09 e F01; art. F014x")).toBe("F09 e Ana; art. F014x")
  })
})
