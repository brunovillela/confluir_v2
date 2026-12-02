import { expect, test } from "playwright/test"

import { apurarMes, regraNegativas, REGRAS_PADRAO, type LeituraCartao, type RegraNegativas } from "../../src/lib/ponto-apuracao"

// Jornada 08:00–12:00 / 13:00–17:00 de segunda a sexta (8 h). Março/2026: 02 é segunda, 07 sábado.
const J = ["08:00", "12:00", "13:00", "17:00"]
const leitura = (dias: LeituraCartao["dias"]): LeituraCartao => ({
  nome: null,
  cpf: null,
  periodoInicio: "2026-03-01",
  periodoFim: "2026-03-31",
  departamento: null,
  jornada: [[], J, J, J, J, J, []],
  dias,
  totalRelatorio: null,
})
const dia = (data: string, marcacoes: string[]) => ({ data, ocorrencia: null, marcacoes })

/** +2 h em dia útil, +3 h no sábado e −8 h (uma falta). */
const mes = leitura([
  dia("2026-03-02", ["08:00", "12:00", "13:00", "19:00"]),
  dia("2026-03-03", []),
  dia("2026-03-07", ["08:00", "11:00"]),
])
const apurar = (negativas: RegraNegativas, l = mes) => {
  const a = apurarMes(l, { ...REGRAS_PADRAO, negativas })
  return { f1: a.realizadasFaixa1Min / 60, f2: a.realizadasFaixa2Min / 60 }
}

test.describe("horas negativas: as três regras (02/12/2026)", () => {
  test("só da faixa 1: a faixa 1 fica negativa e a 2 à parte", () => {
    expect(apurar("faixa1")).toEqual({ f1: -6, f2: 3 })
  })

  test("faixa 1 até zerar e o resto da 2: a faixa 2 pode ficar negativa", () => {
    expect(apurar("faixa1_depois_faixa2")).toEqual({ f1: 0, f2: -3 })
  })

  test("faixa 1, depois a 2 até zerar, o resto negativo na 1", () => {
    expect(apurar("faixa2_ate_zerar")).toEqual({ f1: -3, f2: 0 })
  })

  test("faixa 2 maior que a falta: só consome o necessário", () => {
    const l = leitura([dia("2026-03-03", ["08:00", "12:00", "13:00", "15:00"]), dia("2026-03-07", ["08:00", "13:00"])])
    expect(apurar("faixa2_ate_zerar", l)).toEqual({ f1: 0, f2: 3 })
  })

  test("sem negativa no mês, nada muda", () => {
    const l = leitura([dia("2026-03-02", ["08:00", "12:00", "13:00", "19:00"]), dia("2026-03-07", ["08:00", "11:00"])])
    expect(apurar("faixa2_ate_zerar", l)).toEqual({ f1: 2, f2: 3 })
  })

  test("valor desconhecido vira a regra padrão", () => {
    expect(regraNegativas("faixa2_ate_zerar")).toBe("faixa2_ate_zerar")
    expect(regraNegativas("outra")).toBe("faixa1")
    expect(regraNegativas(null)).toBe("faixa1")
  })
})
