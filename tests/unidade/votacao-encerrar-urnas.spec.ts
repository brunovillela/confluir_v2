import { expect, test } from "playwright/test"

import { urnasQueImpedemEncerrar, type UrnaParaEncerrar } from "../../src/lib/assembleias-constantes"

const urna = (p: Partial<UrnaParaEncerrar>): UrnaParaEncerrar => ({
  id: "u",
  nome: "Urna",
  ativa: true,
  status: null,
  usada: false,
  ...p,
})
const impede = (p: Partial<UrnaParaEncerrar>) => urnasQueImpedemEncerrar([urna(p)]).length === 1

test("urna concluída nunca impede", () => {
  expect(impede({ status: "concluida", usada: true })).toBe(false)
  expect(impede({ status: "concluida", ativa: false })).toBe(false)
})

test("contagem em andamento impede, mesmo com a urna desativada", () => {
  expect(impede({ status: "em_andamento" })).toBe(true)
  expect(impede({ status: "em_andamento", ativa: false })).toBe(true)
})

test("urna usada e não apurada impede, mesmo desativada", () => {
  expect(impede({ usada: true })).toBe(true)
  expect(impede({ usada: true, ativa: false })).toBe(true)
})

test("sem uso registrado: só sai da conta se for desativada", () => {
  expect(impede({})).toBe(true)
  expect(impede({ ativa: false })).toBe(false)
})
