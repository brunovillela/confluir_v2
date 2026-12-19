import { expect, test } from "playwright/test"

import { apurarMes, ocorrenciaAbona, REGRAS_PADRAO } from "../../src/lib/ponto-apuracao"
import { comAfastamentos, ocorrenciaDoAfastamento } from "../../src/lib/ponto-afastamentos"
import type { MarcacoesEspelho } from "../../src/lib/ponto-marcacoes-ajuste"

// Semana de 8 h (08–12, 13–17), seg a sex.
const jornada = [[], ["08:00", "12:00", "13:00", "17:00"], ["08:00", "12:00", "13:00", "17:00"], ["08:00", "12:00", "13:00", "17:00"], ["08:00", "12:00", "13:00", "17:00"], ["08:00", "12:00", "13:00", "17:00"], []]
const cheio = ["08:00", "12:00", "13:00", "17:00"]

const espelho = (dias: MarcacoesEspelho["dias"]): MarcacoesEspelho => ({ departamento: null, carga_diaria: null, jornada, dias })
const apurar = (m: MarcacoesEspelho) =>
  apurarMes({ nome: null, cpf: null, periodoInicio: null, periodoFim: null, departamento: null, jornada, dias: m.dias, totalRelatorio: null }, REGRAS_PADRAO)

test.describe("ponto: ausências cadastradas nos dias", () => {
  test("o texto da ausência vira o que a apuração entende", () => {
    expect(ocorrenciaDoAfastamento("Afastamento médico")).toBe("Atestado — Afastamento médico")
    expect(ocorrenciaDoAfastamento("Falta justificada")).toBe("Abono — Falta justificada")
    expect(ocorrenciaDoAfastamento("Trabalho externo")).toBe("Abono — Trabalho externo")
    expect(ocorrenciaDoAfastamento("Férias")).toBe("Férias")
    // Compensação desconta do banco de propósito: vira "Banco de horas" (19/12/2026), que não casa com "COMPE".
    expect(ocorrenciaDoAfastamento("Compensação de banco de horas")).toBe("Banco de horas")
    expect(ocorrenciaDoAfastamento("Atestado — Afastamento médico")).toBe("Atestado — Afastamento médico")
  })

  test("atestado e falta justificada lançados depois abonam o dia; não viram horas a menos", () => {
    // Seg 02/11 cheia; ter 03/11 sem batida (atestado); qua 04/11 sem batida (falta justificada).
    const lido = espelho([
      { data: "2026-11-02", ocorrencia: null, marcacoes: cheio },
      { data: "2026-11-03", ocorrencia: null, marcacoes: [] },
      { data: "2026-11-04", ocorrencia: null, marcacoes: [] },
    ])
    const antes = apurar(lido)
    expect(antes.realizadasFaixa1Min).toBeLessThan(0)
    const m = comAfastamentos(lido, new Map([["2026-11-03", "Afastamento médico"], ["2026-11-04", "Falta justificada"]]))
    expect(m.dias.map((d) => d.ocorrencia)).toEqual([null, "Atestado — Afastamento médico", "Abono — Falta justificada"])
    const depois = apurar(m)
    expect(depois.realizadasFaixa1Min).toBe(0)
  })

  test("meio período: atestado vale no dia com batidas; férias não", () => {
    const lido = espelho([
      { data: "2026-11-05", ocorrencia: null, marcacoes: ["08:00", "12:00"] },
      { data: "2026-11-06", ocorrencia: null, marcacoes: cheio },
    ])
    const m = comAfastamentos(lido, new Map([["2026-11-05", "Afastamento médico"], ["2026-11-06", "Férias"]]))
    expect(m.dias[0].ocorrencia).toBe("Atestado — Afastamento médico")
    expect(m.dias[1].ocorrencia).toBeNull()
    // Manhã trabalhada + atestado à tarde: nada a menos.
    expect(apurar(m).dias[0].saldoMin).toBe(0)
  })

  test("ajuste à mão e ocorrência que já está no dia valem sobre o cadastro", () => {
    const lido = espelho([
      { data: "2026-11-09", ocorrencia: null, marcacoes: [], ajustado: true },
      { data: "2026-11-10", ocorrencia: "Folga", marcacoes: [] },
      { data: "2026-11-11", ocorrencia: "Afastamento médico", marcacoes: [] },
    ])
    const m = comAfastamentos(lido, new Map([["2026-11-09", "Falta justificada"], ["2026-11-10", "Afastamento médico"], ["2026-11-11", "Afastamento médico"]]))
    expect(m.dias.map((d) => d.ocorrencia)).toEqual([null, "Folga", "Atestado — Afastamento médico"])
  })
})

test.describe("ponto: compensação do banco de horas desconta (19/12/2026)", () => {
  // A lista da entidade tem a abreviação do Secullum "COMPE" (de "Compensado").
  const abonam = [...REGRAS_PADRAO.ocorrenciasAbonam, "COMPE", "Fer", "ATESTAD"].map((a) => a.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase())

  test("o texto cru casava com COMPE e abonava; o novo não abona", () => {
    expect(ocorrenciaAbona("Compensação de banco de horas", abonam)).toBe(true)
    expect(ocorrenciaAbona(ocorrenciaDoAfastamento("Compensação de banco de horas"), abonam)).toBe(false)
  })

  test("dia inteiro compensado sem batidas fica com a jornada a menos (desconta)", () => {
    const lido = espelho([{ data: "2026-11-03", ocorrencia: null, marcacoes: [] }])
    const m = comAfastamentos(lido, new Map([["2026-11-03", "Compensação de banco de horas"]]))
    expect(m.dias[0].ocorrencia).toBe("Banco de horas")
    const ap = apurarMes(
      { nome: null, cpf: null, periodoInicio: null, periodoFim: null, departamento: null, jornada, dias: m.dias, totalRelatorio: null },
      { ...REGRAS_PADRAO, ocorrenciasAbonam: [...REGRAS_PADRAO.ocorrenciasAbonam, "COMPE"] }
    )
    expect(ap.dias[0].abonado).toBe(false)
    expect(ap.dias[0].saldoMin).toBe(-480)
  })
})
