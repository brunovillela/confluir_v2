import { expect, test } from "playwright/test"

import { cienciaAFazer, cienciaResolvida, hashEspelho, pendenciasDoFechamento, situacaoCiencia, type RespostaCiencia } from "../../src/lib/ponto-ciencia"

const espelho = {
  marcacoes: { dias: [{ data: "2026-10-02", ocorrencia: null, marcacoes: ["08:00", "12:00", "13:00", "17:00"] }, { data: "2026-10-01", ocorrencia: "Feriado", marcacoes: [] }] },
  horas_realizadas_70: "2.50",
  horas_realizadas_100: 0,
  arquivo: null,
}
const resp = (x: Partial<RespostaCiencia>): RespostaCiencia => ({
  id: "c1",
  resposta: "concordo",
  motivo: null,
  hash: hashEspelho(espelho),
  respondidoEm: "2026-11-05T10:00:00Z",
  decisao: null,
  respostaGestao: null,
  decididoEm: null,
  ...x,
})

test.describe("ponto: ciência do espelho", () => {
  test("o código só muda quando muda o que o funcionário viu", () => {
    const h = hashEspelho(espelho)
    expect(hashEspelho({ ...espelho, horas_realizadas_70: 2.5, marcacoes: { dias: [...espelho.marcacoes.dias].reverse() } })).toBe(h)
    expect(hashEspelho({ ...espelho, horas_realizadas_70: 3 })).not.toBe(h)
    const corrigido = { ...espelho, marcacoes: { dias: [{ ...espelho.marcacoes.dias[0], marcacoes: ["08:00", "12:00", "13:00", "18:00"] }, espelho.marcacoes.dias[1]] } }
    expect(hashEspelho(corrigido)).not.toBe(h)
  })

  test("situação pela última resposta e o código atual", () => {
    const h = hashEspelho(espelho)
    expect(situacaoCiencia(null, h)).toBe("pendente")
    expect(situacaoCiencia(resp({}), h)).toBe("concordou")
    expect(situacaoCiencia(resp({}), "outro")).toBe("espelho_mudou")
    expect(situacaoCiencia(resp({ resposta: "contesto", motivo: "faltou o sábado" }), h)).toBe("contestada")
    expect(situacaoCiencia(resp({ resposta: "contesto", decisao: "aceita" }), h)).toBe("aceita")
    expect(situacaoCiencia(resp({ resposta: "contesto", decisao: "mantida" }), h)).toBe("mantida")
    expect(cienciaAFazer("espelho_mudou")).toBe(true)
    expect(cienciaAFazer("contestada")).toBe(false)
    expect(cienciaResolvida("mantida")).toBe(true)
    expect(cienciaResolvida("aceita")).toBe(false)
  })

  test("pendências do fechamento", () => {
    expect(pendenciasDoFechamento({ liberados: 10, comCiencia: 10, semCiencia: 0, contestacoesAbertas: 0, aguardandoCorrecao: 0, justificativasADecidir: 0 })).toEqual([])
    const p = pendenciasDoFechamento({ liberados: 10, comCiencia: 7, semCiencia: 3, contestacoesAbertas: 1, aguardandoCorrecao: 0, justificativasADecidir: 2 })
    expect(p).toEqual([
      "1 contestação(ões) do espelho sem resposta",
      "2 justificativa(s) de dias do ponto sem decisão",
      "3 de 10 funcionário(s) sem ciência do espelho",
    ])
  })
})

test("contestação aceita e corrigida fora do espelho: o Pessoal pede a nova ciência (Onda 3, 04/12/2026)", () => {
  const h = hashEspelho(espelho)
  expect(situacaoCiencia(resp({ resposta: "contesto", decisao: "aceita" }), h)).toBe("aceita")
  const reaberta = situacaoCiencia(resp({ resposta: "contesto", decisao: "aceita", reabertaEm: "2026-12-04T12:00:00Z" }), h)
  expect(reaberta).toBe("espelho_mudou")
  expect(cienciaAFazer(reaberta)).toBe(true)
})
