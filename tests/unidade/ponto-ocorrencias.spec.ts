import { expect, test } from "playwright/test"

import { REGRAS_PADRAO } from "../../src/lib/ponto-apuracao"
import { LIMITES_PADRAO, type AutorizacaoHE } from "../../src/lib/ponto-autorizacoes"
import { diaMaisTarde, justificativaDeSaude, normalizarMotivos, MOTIVOS_PADRAO, ocorrenciaNova, ocorrenciasDoMes, pedeTratamento, somarDiasUteis, uniaoOcorrencias } from "../../src/lib/ponto-ocorrencias"
import type { MarcacoesEspelho } from "../../src/lib/ponto-marcacoes-ajuste"

// Jornada 08:00–12:00 / 13:00–17:00 de segunda a sexta (8 h).
const J = ["08:00", "12:00", "13:00", "17:00"]
const jornada = [[], J, J, J, J, J, []]
const espelho = (dias: MarcacoesEspelho["dias"]): MarcacoesEspelho => ({ departamento: null, carga_diaria: "08:00", jornada, dias })
const dia = (data: string, marcacoes: string[], ocorrencia: string | null = null) => ({ data, ocorrencia, marcacoes })
const aut: AutorizacaoHE = {
  id: "a1",
  loteId: "l1",
  funcionarioId: "ana",
  inicio: "2026-12-01",
  fim: "2026-12-31",
  limiteDiarioMin: 120,
  dsrFeriado: false,
  motivo: "Fechamento",
  autorizadoPor: "x",
  papel: "pessoal",
  criadaEm: "2026-11-29",
  canceladaEm: null,
  motivoCancelamento: null,
}
const chaves = (r: ReturnType<typeof ocorrenciasDoMes>) => Object.fromEntries(r.pendentes.map((p) => [p.data, p.itens.map((i) => i.chave)]))

test.describe("ponto: ocorrências que pedem justificativa", () => {
  test("dia normal não pede nada; hora extra sem autorização pede", () => {
    const r = ocorrenciasDoMes(
      espelho([dia("2026-12-01", ["08:00", "12:00", "13:00", "17:00"]), dia("2026-12-02", ["08:00", "12:00", "13:00", "18:00"])]),
      "ana",
      REGRAS_PADRAO,
      [],
      LIMITES_PADRAO
    )
    expect(chaves(r)).toEqual({ "2026-12-02": ["he_sem_autorizacao"] })
    expect(r.pendentes[0].heMin).toBe(60)
  })

  test("a autorização prévia dispensa, salvo condição inaceitável", () => {
    const r = ocorrenciasDoMes(
      espelho([
        dia("2026-12-02", ["08:00", "12:00", "13:00", "18:00"]), // 1 h extra autorizada
        dia("2026-12-03", ["08:00", "12:00", "12:20", "18:00"]), // intervalo de 20 min
      ]),
      "ana",
      REGRAS_PADRAO,
      [aut],
      LIMITES_PADRAO
    )
    expect(r.autorizadas).toEqual([{ data: "2026-12-02", heMin: 60, autorizacaoId: "a1" }])
    expect(chaves(r)).toEqual({ "2026-12-03": ["intervalo"] })
  })

  test("marcação ímpar, jornada a menos, falta e descanso curto", () => {
    const r = ocorrenciasDoMes(
      espelho([
        dia("2026-12-07", ["08:00", "12:00", "13:00"]), // ímpar
        dia("2026-12-08", ["09:00", "12:00", "13:00", "17:00"]), // 1 h a menos
        dia("2026-12-09", []), // falta
        dia("2026-12-10", ["08:00", "12:00", "13:00", "23:00"], null), // termina 23 h
        dia("2026-12-11", ["06:00", "12:00", "13:00", "15:00"]), // 7 h de descanso
        dia("2026-12-12", []), // sábado sem jornada: nada
        dia("2026-12-14", [], "Atestado"), // abonado
      ]),
      "ana",
      REGRAS_PADRAO,
      [],
      LIMITES_PADRAO
    )
    const c = chaves(r)
    expect(c["2026-12-07"]).toContain("incompleta")
    expect(c["2026-12-08"]).toEqual(["jornada_menor"])
    expect(c["2026-12-09"]).toEqual(["falta"])
    expect(c["2026-12-10"]).toEqual(["he_sem_autorizacao", "jornada_maxima", "he_acima_limite"])
    expect(c["2026-12-11"]).toEqual(["interjornada"])
    expect(c["2026-12-12"]).toBeUndefined()
    expect(c["2026-12-14"]).toBeUndefined()
  })

  test("sem o quadro de jornada não apura hora extra nem jornada a menos", () => {
    const r = ocorrenciasDoMes({ ...espelho([dia("2026-12-02", ["08:00", "12:00", "13:00", "19:00"])]), jornada: [] }, "ana", REGRAS_PADRAO, [], LIMITES_PADRAO)
    expect(r.semJornada).toBe(true)
    expect(r.pendentes).toEqual([])
  })

  test("prazo em dias úteis e catálogo de motivos", () => {
    expect(somarDiasUteis("2026-11-27", 3)).toBe("2026-12-02") // sexta + 3 úteis = quarta
    expect(normalizarMotivos(null)).toBe(MOTIVOS_PADRAO)
    const m = normalizarMotivos([{ rotulo: "Plantão" }, { rotulo: "Plantão", anexo: true }])
    expect(m.map((x) => x.chave)).toEqual(["plantao", "plantao_2", "outro"])
    expect(m[1].anexo).toBe(true)
  })
})

test.describe("ponto: tratamento na decisão da justificativa", () => {
  test("corrige com os horários propostos, abona só o dia sem batidas", async () => {
    const { tratamentoDoDia } = await import("../../src/lib/ponto-ocorrencias")
    expect(tratamentoDoDia({ marcacoes: ["08:00", "12:00", "13:00"], ocorrencia: null }, { marcacoes: ["08:00", "12:00", "13:00", "17:00"], abonar: false, motivoRotulo: "x" })).toEqual({
      tratamento: { tipo: "correcao", marcacoes: ["08:00", "12:00", "13:00", "17:00"], ocorrencia: null },
    })
    expect(tratamentoDoDia(null, { marcacoes: ["08:00"], abonar: false, motivoRotulo: "x" })).toHaveProperty("erro")
    expect(tratamentoDoDia({ marcacoes: [], ocorrencia: "Falta" }, { marcacoes: null, abonar: true, motivoRotulo: "Atestado médico" })).toEqual({
      tratamento: { tipo: "abono", marcacoes: [], ocorrencia: "Abonado — Atestado médico" },
    })
    expect(tratamentoDoDia({ marcacoes: ["08:00", "15:00"], ocorrencia: null }, { marcacoes: null, abonar: true, motivoRotulo: "Consulta" })).toHaveProperty("erro")
    expect(tratamentoDoDia({ marcacoes: ["08:00", "17:00"], ocorrencia: null }, { marcacoes: null, abonar: false, motivoRotulo: "x" })).toEqual({ tratamento: null })
  })

  test("dia abonado sai das ocorrências; a jornada vinculada entra quando o espelho não tem quadro", () => {
    const abonado = ocorrenciasDoMes(espelho([dia("2026-12-09", [], "Abonado — Atestado médico")]), "ana", REGRAS_PADRAO, [], LIMITES_PADRAO)
    expect(abonado.pendentes).toEqual([])
    const semQuadro = { ...espelho([dia("2026-12-02", ["08:00", "12:00", "13:00", "18:00"])]), jornada: [] }
    expect(ocorrenciasDoMes(semQuadro, "ana", REGRAS_PADRAO, [], LIMITES_PADRAO).semJornada).toBe(true)
    const comVinculada = ocorrenciasDoMes(semQuadro, "ana", REGRAS_PADRAO, [], LIMITES_PADRAO, jornada)
    expect(comVinculada.pendentes.map((p) => p.itens[0].chave)).toEqual(["he_sem_autorizacao"])
  })
})

test("prazo em dias úteis pula feriados nacionais e locais (30/11/2026)", () => {
  // 24/12 (qui) + 3 úteis: 25/12 é Natal → 26/12 sáb, 27 dom → 28, 29, 30
  expect(somarDiasUteis("2026-12-24", 3)).toBe("2026-12-30")
  // feriado local na segunda 28/12 → 29, 30, 31
  expect(somarDiasUteis("2026-12-24", 3, new Set(["2026-12-28"]))).toBe("2026-12-31")
})

test.describe("fluxo da justificativa (Onda 3, 04/12/2026)", () => {
  const motivos = normalizarMotivos(null)
  test("saúde: na dúvida, é de saúde", () => {
    expect(justificativaDeSaude("atestado", [], motivos)).toBe(true)
    expect(justificativaDeSaude("esqueci_marcar", [], motivos)).toBe(false)
    expect(justificativaDeSaude("motivo_apagado", [], motivos)).toBe(true)
    expect(justificativaDeSaude("esqueci_marcar", [{ motivo: "consulta" }], motivos)).toBe(true)
  })
  test("pede tratamento: horários propostos ou abono num dia sem batidas", () => {
    expect(pedeTratamento({ marcacoesPropostas: ["08:00", "12:00"], motivoAbona: false, diaSemMarcacoes: false })).toBe(true)
    expect(pedeTratamento({ marcacoesPropostas: null, motivoAbona: true, diaSemMarcacoes: true })).toBe(true)
    expect(pedeTratamento({ marcacoesPropostas: null, motivoAbona: true, diaSemMarcacoes: false })).toBe(false)
    expect(pedeTratamento({ marcacoesPropostas: [], motivoAbona: false, diaSemMarcacoes: true })).toBe(false)
  })
  test("diaMaisTarde", () => {
    expect(diaMaisTarde("2026-12-01", "2026-11-30")).toBe("2026-12-01")
    expect(diaMaisTarde("2026-11-30", "2026-12-10")).toBe("2026-12-10")
  })
})

test.describe("dia aprovado com ocorrência nova (Onda 3, 04/12/2026)", () => {
  const inc = { chave: "incompleta" as const, texto: "número ímpar" }
  const menor = (min: number) => ({ chave: "jornada_menor" as const, texto: `${min} min a menos` })
  test("compara pela chave, não pelo texto", () => {
    expect(ocorrenciaNova([inc, menor(30)], [menor(45)])).toBe(false)
    expect(ocorrenciaNova([inc], [inc, menor(30)])).toBe(true)
    expect(ocorrenciaNova([inc], [])).toBe(false)
  })
  test("união sem repetir a chave", () => {
    expect(uniaoOcorrencias([inc], [inc, menor(30)]).map((i) => i.chave)).toEqual(["incompleta", "jornada_menor"])
  })
})
