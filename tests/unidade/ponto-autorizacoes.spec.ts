import { expect, test } from "playwright/test"

import {
  autorizacaoNoDia,
  avaliarHoraExtra,
  LIMITES_PADRAO,
  lerLimiteMinutos,
  situacaoAutorizacao,
  validarAutorizacao,
  type AutorizacaoHE,
  type DiaParaAvaliar,
} from "../../src/lib/ponto-autorizacoes"

const aut = (p: Partial<AutorizacaoHE> = {}): AutorizacaoHE => ({
  id: "a1",
  loteId: "l1",
  funcionarioId: "ana",
  inicio: "2026-12-01",
  fim: "2026-12-05",
  limiteDiarioMin: 90,
  dsrFeriado: false,
  motivo: "Assembleia",
  autorizadoPor: "coord",
  papel: "coordenador",
  criadaEm: "2026-11-29T10:00:00Z",
  canceladaEm: null,
  motivoCancelamento: null,
  ...p,
})
// Jornada de 8 h com 1 h de intervalo e 13 h de descanso desde a véspera.
const dia = (p: Partial<DiaParaAvaliar> = {}): DiaParaAvaliar => ({
  data: "2026-12-02",
  trabalhadoMin: 480 + 60,
  previstoMin: 480,
  intervaloMin: 60,
  descansoAntesMin: 13 * 60,
  domingoOuFeriado: false,
  ...p,
})

test.describe("ponto: autorização prévia de hora extra", () => {
  test("situação e o dia coberto (o cancelamento tira a cobertura)", () => {
    expect(situacaoAutorizacao(aut(), "2026-11-30")).toBe("futura")
    expect(situacaoAutorizacao(aut(), "2026-12-03")).toBe("vigente")
    expect(situacaoAutorizacao(aut(), "2026-12-06")).toBe("encerrada")
    expect(situacaoAutorizacao(aut({ canceladaEm: "2026-12-02T00:00:00Z" }), "2026-12-03")).toBe("cancelada")
    expect(autorizacaoNoDia([aut()], "ana", "2026-12-05", LIMITES_PADRAO)?.id).toBe("a1")
    expect(autorizacaoNoDia([aut()], "ana", "2026-12-06", LIMITES_PADRAO)).toBeNull()
    expect(autorizacaoNoDia([aut()], "bia", "2026-12-02", LIMITES_PADRAO)).toBeNull()
    expect(autorizacaoNoDia([aut({ canceladaEm: "x" })], "ana", "2026-12-02", LIMITES_PADRAO)).toBeNull()
    // Duas autorizações no dia: vale o maior limite.
    const duas = [aut(), aut({ id: "a2", limiteDiarioMin: null, dsrFeriado: true })]
    expect(autorizacaoNoDia(duas, "ana", "2026-12-02", LIMITES_PADRAO)).toMatchObject({ id: "a2", limiteDiarioMin: 120, dsrFeriado: true })
  })

  test("hora extra autorizada dispensa a justificativa; sem autorização, pede", () => {
    const coberta = avaliarHoraExtra(dia(), aut(), LIMITES_PADRAO)
    expect(coberta).toMatchObject({ heMin: 60, coberta: true, exigeJustificativa: false, inaceitaveis: [] })
    expect(avaliarHoraExtra(dia(), null, LIMITES_PADRAO)).toMatchObject({ heMin: 60, coberta: false, exigeJustificativa: true })
    expect(avaliarHoraExtra(dia({ trabalhadoMin: 480 }), null, LIMITES_PADRAO)).toMatchObject({ heMin: 0, exigeJustificativa: false })
  })

  test("condições inaceitáveis pedem justificativa mesmo autorizadas", () => {
    const chaves = (d: Partial<DiaParaAvaliar>, a = aut()) => avaliarHoraExtra(dia(d), a, LIMITES_PADRAO).inaceitaveis.map((i) => i.chave)
    expect(chaves({ intervaloMin: 30 })).toEqual(["intervalo"])
    expect(chaves({ descansoAntesMin: 9 * 60 })).toEqual(["interjornada"])
    expect(chaves({ trabalhadoMin: 480 + 150 })).toEqual(["jornada_maxima", "he_acima_limite"])
    expect(chaves({ domingoOuFeriado: true, previstoMin: 0, trabalhadoMin: 240, intervaloMin: null })).toEqual(["he_acima_limite", "dsr_feriado"])
    expect(chaves({ trabalhadoMin: 480 + 100 })).toEqual(["alem_autorizado"])
    const r = avaliarHoraExtra(dia({ intervaloMin: 20 }), aut(), LIMITES_PADRAO)
    expect(r).toMatchObject({ coberta: true, exigeJustificativa: true })
  })

  test("validação do pedido e leitura do limite", () => {
    const base = { funcionarios: ["ana"], inicio: "2026-12-01", fim: "2026-12-05", limiteDiarioMin: 90, dsrFeriado: false, motivo: "Evento" }
    expect(validarAutorizacao(base, LIMITES_PADRAO, "2026-11-29")).toBeNull()
    expect(validarAutorizacao({ ...base, funcionarios: [] }, LIMITES_PADRAO, "2026-11-29")?.campo).toBe("funcionario")
    expect(validarAutorizacao({ ...base, fim: "2026-11-30" }, LIMITES_PADRAO, "2026-11-29")?.campo).toBe("fim")
    expect(validarAutorizacao({ ...base, limiteDiarioMin: 180 }, LIMITES_PADRAO, "2026-11-29")?.campo).toBe("limite")
    expect(validarAutorizacao({ ...base, motivo: " " }, LIMITES_PADRAO, "2026-11-29")?.campo).toBe("motivo")
    expect(validarAutorizacao({ ...base, inicio: "2026-08-01" }, LIMITES_PADRAO, "2026-11-29")?.campo).toBe("inicio")
    expect(lerLimiteMinutos("2")).toBe(120)
    expect(lerLimiteMinutos("1:30")).toBe(90)
    expect(lerLimiteMinutos("")).toBeNull()
    expect(lerLimiteMinutos("abc")).toBeNaN()
  })
})
