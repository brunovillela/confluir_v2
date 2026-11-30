import { expect, test } from "playwright/test"

import { ajustesManuais, classificarHe, contarPor, percentualNaoAutorizada, somarHe, HE_ZERO } from "../../src/lib/ponto-operacao"
import type { ResultadoOcorrencias } from "../../src/lib/ponto-ocorrencias"

test.describe("ponto: gestão contínua", () => {
  test("hora extra em três grupos", () => {
    const res: ResultadoOcorrencias = {
      semJornada: false,
      autorizadas: [{ data: "2026-10-01", heMin: 60, autorizacaoId: "a1" }],
      pendentes: [
        { data: "2026-10-02", itens: [], heMin: 150, autorizacaoId: "a1" }, // acima do limite, mas autorizada antes
        { data: "2026-10-03", itens: [], heMin: 30, autorizacaoId: null }, // justificativa aprovada
        { data: "2026-10-06", itens: [], heMin: 45, autorizacaoId: null }, // sem nada
        { data: "2026-10-07", itens: [], heMin: 0, autorizacaoId: null }, // falta: não é hora extra
      ],
    }
    const g = classificarHe(res, new Set(["2026-10-03", "2026-10-07"]))
    expect(g).toEqual({ antesMin: 210, depoisMin: 30, naoMin: 45 })
    expect(percentualNaoAutorizada(g)).toBe(16)
    expect(percentualNaoAutorizada(HE_ZERO)).toBeNull()
    expect(somarHe(g, g).naoMin).toBe(90)
  })

  test("ajustes à mão e contagem por motivo", () => {
    const aj = (tipo?: "ajuste" | "desfeito" | "conferido") => ({ data: "2026-10-01", antes: null, depois: null, motivo: null, por: null, porNome: null, em: "", tipo })
    expect(ajustesManuais([aj(), aj("conferido"), aj("desfeito")])).toHaveLength(2)
    expect(contarPor(["esqueci", "chefia", "esqueci", null], (x) => x)).toEqual([
      { chave: "esqueci", total: 2 },
      { chave: "chefia", total: 1 },
    ])
  })
})
