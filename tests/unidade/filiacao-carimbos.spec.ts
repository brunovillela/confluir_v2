import { expect, test } from "playwright/test"

import { carimbosAoCriar } from "@/lib/filiacao"

/** Cadastro que nasce numa condição (revisão da Filiação, item 18). */
const agora = "2026-12-01T15:00:00.000Z"

test("sempre carimba condicao_desde", () => {
  expect(carimbosAoCriar("Ativo", { agora })).toEqual({ condicao_desde: agora })
  expect(carimbosAoCriar("Inativo", { agora })).toEqual({ condicao_desde: agora })
})

test("etapa de processo leva a data da etapa", () => {
  expect(carimbosAoCriar("Filiação não informada à fonte", { agora })).toEqual({
    condicao_desde: agora,
    ficha_assinada_em: agora,
  })
  expect(carimbosAoCriar("Desfiliação aguarda fonte", { agora })).toEqual({
    condicao_desde: agora,
    desfiliacao_informada_fonte_em: agora,
  })
})

test("Ativo usa a data de filiação informada, não hoje", () => {
  expect(carimbosAoCriar("Ativo", { agora, dataFiliacao: "2015-03-10" })).toEqual({
    condicao_desde: agora,
    ativo_em: "2015-03-10T12:00:00-03:00",
  })
})
