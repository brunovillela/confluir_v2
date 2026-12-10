import { expect, test } from "playwright/test"

import { textoDaNotaCat } from "@/lib/cat-prontuario"

test.describe("nota da CAT no prontuário", () => {
  test("leva número, data do acidente e empregador — nada clínico", () => {
    expect(
      textoDaNotaCat({ numero_cat: "2023.123.456-7/01", data_acidente: "2023-06-05", empregador_razao_social: "Empresa Fictícia Ltda" })
    ).toBe("Comunicação de acidente de trabalho (CAT nº 2023.123.456-7/01): acidente em 05/06/2023, empregador Empresa Fictícia Ltda. Os detalhes ficam em Saúde › CAT.")
  })

  test("sem número nem data, só o empregador", () => {
    expect(textoDaNotaCat({ numero_cat: null, data_acidente: null, empregador_razao_social: "Empresa Fictícia" })).toBe(
      "Comunicação de acidente de trabalho (CAT): empregador Empresa Fictícia. Os detalhes ficam em Saúde › CAT."
    )
  })
})
