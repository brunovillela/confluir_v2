import { expect, test } from "playwright/test"

import { feriadosNacionais } from "../../src/lib/feriados"
import { abonosDeCostume, calcularCompensacao, JORNADA_PADRAO, rotuloCarga, sugestoesDeEmenda } from "../../src/lib/ponto-emendas"

const nacionais2026 = new Map([...feriadosNacionais(2026)].map((d) => [d, "Feriado"]))

test.describe("emendas de feriado (01/12/2026)", () => {
  test("sugere as pontes de um dia de 2026 pelos feriados nacionais", () => {
    expect(sugestoesDeEmenda("2026-01-01", "2026-12-31", nacionais2026).map((s) => s.data)).toEqual([
      "2026-01-02", // sexta depois de 01/01 (quinta)
      "2026-02-16", // segunda antes do Carnaval (terça)
      "2026-04-20", // segunda antes de Tiradentes (terça)
      "2026-06-05", // sexta depois de Corpus Christi (quinta)
    ])
  })

  test("abono concedido também cria emenda (24/12 quinta abonado → nada; 23/12 quarta abonada → nada)", () => {
    const folgas = new Map(nacionais2026)
    folgas.set("2026-12-24", "Véspera de Natal")
    // 24/12 (qui) abonado + 25/12 (sex) feriado: não sobra dia ilhado.
    expect(sugestoesDeEmenda("2026-12-01", "2026-12-31", folgas)).toEqual([])
    folgas.set("2026-12-31", "Véspera de Ano-Novo")
    expect(sugestoesDeEmenda("2026-12-28", "2027-01-04", new Map([...folgas, ["2027-01-01", "Confraternização"]])).map((s) => s.data)).toEqual([])
  })

  test("compensação: 4 emendas de 8 h no ano, 30 dias de férias, jornada padrão", () => {
    const c = calcularCompensacao({
      de: "2026-01-01",
      ate: "2026-12-31",
      admissao: "2015-03-01",
      demissao: null,
      jornada: [],
      feriados: new Set(feriadosNacionais(2026)),
      abonos: new Set(),
      emendas: new Set(["2026-01-02", "2026-02-16", "2026-04-20", "2026-06-05"]),
      diasFerias: 30,
    })
    expect(c.jornadaPadrao).toBe(true)
    expect(c.diasDeTrabalho).toBe(261) // seg a sex de 2026
    expect(c.feriados).toBe(11) // os que caem em dia de semana (só 15/11 cai no domingo)
    expect(c.emendas).toBe(4)
    expect(c.minutosEmendas).toBe(4 * 480)
    const uteis = 261 - 11 - 4
    expect(c.feriasCorridos).toBe(30)
    expect(c.feriasUteis).toBe(Math.round((30 * uteis) / 365))
    expect(c.diasUteisLiquidos).toBe(uteis - c.feriasUteis)
    expect(c.minutosPorDia).toBe(Math.ceil(1920 / c.diasUteisLiquidos))
  })

  test("admitido no meio do período: só conta do vínculo em diante, férias proporcionais", () => {
    const c = calcularCompensacao({
      de: "2026-01-01",
      ate: "2026-12-31",
      admissao: "2026-07-01",
      demissao: null,
      jornada: [1, 2, 3, 4, 5].map((d) => ({ dia_semana: d, minutos: d === 5 ? 420 : 480 })),
      feriados: new Set(feriadosNacionais(2026)),
      abonos: new Set(),
      emendas: new Set(["2026-06-05", "2026-11-20"]),
      diasFerias: 30,
    })
    expect(c.de).toBe("2026-07-01")
    expect(c.emendas).toBe(0) // 05/06 antes da admissão; 20/11 é feriado
    expect(c.minutosPorDia).toBe(0)
    expect(c.feriasCorridos).toBe(Math.round((30 * 184) / 365))
  })
  test("rótulo da carga horária (o grupo do cálculo linear)", () => {
    expect(rotuloCarga(JORNADA_PADRAO)).toBe("Seg–Sex 8 h")
    expect(rotuloCarga([1, 2, 3, 4].map((d) => ({ dia_semana: d, minutos: 480 })).concat({ dia_semana: 5, minutos: 420 }))).toBe("Seg–Qui 8 h, Sex 7 h")
    expect(rotuloCarga([{ dia_semana: 6, minutos: 240 }, { dia_semana: 1, minutos: 360 }])).toBe("Seg 6 h, Sáb 4 h")
    expect(rotuloCarga([])).toBe("sem carga")
  })
  test("abonos de costume: véspera de Natal, de Ano-Novo e Cinzas em dia de semana", () => {
    // 2026: Carnaval 17/02 (terça) → Cinzas 18/02; 24/12 quinta; 31/12 quinta.
    expect(abonosDeCostume("2026-01-01", "2026-12-31", new Set(feriadosNacionais(2026)), ["2026-02-17"])).toEqual([
      { data: "2026-02-18", motivo: "Quarta-feira de Cinzas" },
      { data: "2026-12-24", motivo: "Véspera de Natal" },
      { data: "2026-12-31", motivo: "Véspera de Ano-Novo" },
    ])
    // 2022: 24/12 e 31/12 caem no sábado — não entram.
    expect(abonosDeCostume("2022-12-01", "2022-12-31", new Set(), []).length).toBe(0)
  })
})
