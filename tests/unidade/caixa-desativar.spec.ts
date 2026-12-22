import { expect, test } from "playwright/test"

import { faltaParaDesativar, podeAcertarEDesativar } from "../../src/lib/caixa-desativar"

const limpa = { saldo: 0, prestacaoPendente: false, aportesPendentes: 0, aReconhecer: 0 }
const sem = (l: string[]) => l.map((s) => s.replace(/\u00a0/g, " "))

test("conta sem dinheiro nem pendência pode ser desativada", () => {
  expect(faltaParaDesativar(limpa)).toEqual([])
  expect(faltaParaDesativar({ ...limpa, saldo: -0 })).toEqual([])
  expect(podeAcertarEDesativar(limpa)).toBe(false)
})

test("saldo trava, inclusive negativo, e admite o acerto com motivo", () => {
  expect(sem(faltaParaDesativar({ ...limpa, saldo: 500 }))).toEqual(["o responsável prestar contas do saldo de R$ 500,00"])
  expect(faltaParaDesativar({ ...limpa, saldo: -10 })).toHaveLength(1)
  expect(podeAcertarEDesativar({ ...limpa, saldo: 500 })).toBe(true)
})

test("prestação aguardando: só decidindo, sem atalho", () => {
  const e = { ...limpa, saldo: 500, prestacaoPendente: true }
  expect(faltaParaDesativar(e)).toEqual(["decidir a prestação de contas que está aguardando"])
  expect(podeAcertarEDesativar(e)).toBe(false)
})

test("aporte e despesa pendentes travam mesmo com saldo zero", () => {
  expect(faltaParaDesativar({ ...limpa, aportesPendentes: 1, aReconhecer: 2 })).toEqual([
    "o responsável confirmar ou recusar o aporte pendente",
    "o responsável avaliar as 2 despesas a reconhecer",
  ])
})
