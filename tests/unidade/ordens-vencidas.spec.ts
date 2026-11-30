import { expect, test } from "playwright/test"

import { exigenciaDaOrdem, temExigenciaDaOrdem } from "../../src/lib/ordens-exigencia"
import { marcoDoLembrete } from "../../src/lib/ordens-vencidas"

test("marcos do lembrete: dia do vencimento, 3 dias e a cada 7", () => {
  expect(marcoDoLembrete(-1)).toBeNull()
  expect([0, 1, 2].map(marcoDoLembrete)).toEqual([0, 0, 0])
  expect([3, 9].map(marcoDoLembrete)).toEqual([3, 3])
  expect([10, 16, 17, 24].map(marcoDoLembrete)).toEqual([10, 10, 17, 24])
})

test("exigência da ordem: custeio, contrato e contrato de apoio", () => {
  const apoio = new Set(["c-apoio"])
  expect(exigenciaDaOrdem({ custeio_id: "x" }, apoio)?.chave).toBe("custeio_institucional_autorizacao")
  expect(exigenciaDaOrdem({ tipo: "Contrato", contrato_id: "c1" }, apoio)?.chave).toBe("aquisicoes_contratos_autorizacao")
  expect(exigenciaDaOrdem({ tipo: "Contrato", contrato_id: "c-apoio" }, apoio)).toBeNull()
  expect(exigenciaDaOrdem({ tipo: "Contrato", contrato_id: "c1", processo_compra_id: "p" }, apoio)).toBeNull()
  expect(temExigenciaDaOrdem({}, { tipo: "Contrato", contrato_id: "c1" }, apoio)).toBe(false)
  expect(temExigenciaDaOrdem({ aquisicoes_contratos_autorizacao: true }, { tipo: "Contrato", contrato_id: "c1" }, apoio)).toBe(true)
  expect(temExigenciaDaOrdem({}, { tipo: "Compras" }, apoio)).toBe(true)
})
