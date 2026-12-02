import { expect, test } from "playwright/test"

import { situacaoExibidaCampanha } from "../../src/lib/oposicao-constantes"
import { reservaNaoPassou } from "../../src/lib/veiculos-constantes"

const c = (situacao: string, inicio: string | null = "2026-11-01", fim: string | null = "2026-12-01") => ({
  situacao,
  prazo_inicio: inicio,
  prazo_fim: fim,
})

test("campanha aberta com o prazo vencido aparece como Prazo encerrado", () => {
  expect(situacaoExibidaCampanha(c("aberta"), "2026-12-01")).toBe("aberta")
  expect(situacaoExibidaCampanha(c("aberta"), "2026-12-02")).toBe("prazo_encerrado")
  expect(situacaoExibidaCampanha(c("aberta", "2027-01-01", "2027-01-31"), "2026-12-02")).toBe("aberta")
  expect(situacaoExibidaCampanha(c("aberta", null, null), "2026-12-02")).toBe("aberta")
})

test("rascunho e encerrada não mudam com o prazo", () => {
  expect(situacaoExibidaCampanha(c("rascunho"), "2026-12-02")).toBe("rascunho")
  expect(situacaoExibidaCampanha(c("encerrada"), "2026-12-02")).toBe("encerrada")
})

test("reserva ainda vale até o fim do retorno, ou da retirada sem retorno", () => {
  expect(reservaNaoPassou({ data_retirada: "2026-12-01", data_retorno: "2026-12-02" }, "2026-12-02")).toBe(true)
  expect(reservaNaoPassou({ data_retirada: "2026-12-01", data_retorno: "2026-12-01" }, "2026-12-02")).toBe(false)
  expect(reservaNaoPassou({ data_retirada: "2026-12-01", data_retorno: null }, "2026-12-02")).toBe(false)
  expect(reservaNaoPassou({ data_retirada: "2026-12-05", data_retorno: null }, "2026-12-02")).toBe(true)
})
