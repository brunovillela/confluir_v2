import { expect, test } from "playwright/test"

import { abreviaFeriado, apurarMes, REGRAS_PADRAO, type LeituraCartao } from "../../src/lib/ponto-apuracao"
import { leituraComAfastamentos } from "../../src/lib/ponto-afastamentos"

// Semana de 8 h (08–12, 13–17), seg a sex. 2026-05-01 é sexta (Dia do Trabalho); 2026-04-23 é quinta.
const j8 = ["08:00", "12:00", "13:00", "17:00"]
const jornada = [[], j8, j8, j8, j8, j8, []]
const leitura = (dias: LeituraCartao["dias"]): LeituraCartao => ({
  nome: null,
  cpf: null,
  periodoInicio: null,
  periodoFim: null,
  departamento: null,
  jornada,
  dias,
  totalRelatorio: null,
})

test.describe("ponto: feriado pelo calendário da pessoa (04/12/2026, itens 19 e 11)", () => {
  test("\"Fer\" cortado pelo Secullum, com batidas, em dia de feriado: vai inteiro para a faixa 2", () => {
    const l = leitura([{ data: "2026-05-01", ocorrencia: "Fer", marcacoes: ["08:00", "12:00", "13:00", "17:00"] }])
    const antes = apurarMes(l, REGRAS_PADRAO)
    expect([antes.realizadasFaixa1Min, antes.realizadasFaixa2Min]).toEqual([480, 0])
    const depois = apurarMes(l, REGRAS_PADRAO, new Map([["2026-05-01", "Dia do Trabalho"]]))
    expect([depois.realizadasFaixa1Min, depois.realizadasFaixa2Min]).toEqual([0, 480])
    expect(depois.dias[0].tipo).toBe("feriado")
  })

  test("dia sem ocorrência segue o espelho, mesmo no feriado do calendário (decisão: vale o Secullum)", () => {
    const l = leitura([{ data: "2026-04-23", ocorrencia: null, marcacoes: [] }])
    expect(apurarMes(l, REGRAS_PADRAO, new Set(["2026-04-23"]))).toEqual(apurarMes(l, REGRAS_PADRAO))
  })

  test("\"Fer\" fora do calendário não vira feriado (pode ser Férias)", () => {
    const l = leitura([{ data: "2026-05-04", ocorrencia: "Fer", marcacoes: ["08:00", "12:00"] }])
    expect(apurarMes(l, REGRAS_PADRAO, new Set(["2026-05-01"])).dias[0].tipo).toBe("util")
    expect(abreviaFeriado("Fer")).toBe(true)
    expect(abreviaFeriado("FERI")).toBe(true)
    expect(abreviaFeriado("Férias")).toBe(false)
    expect(abreviaFeriado("Fe")).toBe(false)
  })

  test("sem calendário, nada muda; dia fora do calendário segue a regra de sempre", () => {
    const l = leitura([{ data: "2026-04-22", ocorrencia: null, marcacoes: ["08:00", "12:00", "13:00", "18:00"] }])
    expect(apurarMes(l, REGRAS_PADRAO, new Set(["2026-04-23"]))).toEqual(apurarMes(l, REGRAS_PADRAO))
  })

  test("importação do PDF: a ausência cadastrada abona o dia, como no recálculo", () => {
    const l = leitura([
      { data: "2026-10-13", ocorrencia: null, marcacoes: [] },
      { data: "2026-10-14", ocorrencia: null, marcacoes: j8 },
    ])
    const afast = new Map([["2026-10-13", "Afastamento médico"]])
    const com = leituraComAfastamentos(l, afast)
    expect(com.dias[0].ocorrencia).toBe("Atestado — Afastamento médico")
    expect(apurarMes(com, REGRAS_PADRAO).negativosMin).toBe(0)
    expect(apurarMes(l, REGRAS_PADRAO).negativosMin).toBe(480)
    // Sem ausência, devolve a mesma leitura.
    expect(leituraComAfastamentos(l, undefined)).toBe(l)
  })
})
