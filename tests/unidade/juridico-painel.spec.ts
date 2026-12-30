import { expect, test } from "playwright/test"

import {
  alertasDeAumento,
  lerPeriodo,
  mesesEntre,
  montarPainel,
  painelVazio,
  somarMeses,
  type DadosPainel,
  type Rescisao,
} from "@/lib/juridico-painel"

const HOJE = "2026-12-30"
const resc = (id: string, data: string, extra: Partial<Rescisao> = {}): Rescisao => ({
  id, data, semDemissao: false, empregadorId: "A", motivo: "Despedida sem justa causa", filiado: false, resultado: null, foraDoPrazo: null, ...extra,
})
const vazios: DadosPainel = { rescisoes: [], verbas: [], irregularidades: [], processos: [], encaminhamentos: [], saidas: [] }
const periodo = { de: "2026-01", ate: "2026-12" }

test("meses: soma, virada de ano e intervalo", () => {
  expect(somarMeses("2026-01", -1)).toBe("2025-12")
  expect(somarMeses("2025-11", 14)).toBe("2027-01")
  expect(mesesEntre("2025-11", "2026-02")).toEqual(["2025-11", "2025-12", "2026-01", "2026-02"])
})

test("período: padrão de 12 meses, sem futuro, sem inversão e no máximo 36 meses", () => {
  expect(lerPeriodo({}, HOJE)).toEqual({ de: "2026-01", ate: "2026-12" })
  expect(lerPeriodo({ ate: "2099-01" }, HOJE)).toEqual({ de: "2026-01", ate: "2026-12" })
  expect(lerPeriodo({ de: "2025-09", ate: "2025-07" }, HOJE)).toEqual({ de: "2024-08", ate: "2025-07" })
  expect(lerPeriodo({ de: "2010-01", ate: "2025-07" }, HOJE)).toEqual({ de: "2022-08", ate: "2025-07" })
  expect(lerPeriodo({ de: "2025-13", ate: "x" }, HOJE)).toEqual({ de: "2026-01", ate: "2026-12" })
})

test("rescisões: conta por motivo, mês e empregador, só do período", () => {
  const p = montarPainel(
    {
      ...vazios,
      rescisoes: [
        resc("1", "2026-01-01"),
        resc("2", "2026-12-31", { motivo: "A pedido do empregado", filiado: true, empregadorId: "B" }),
        resc("3", "2026-03-10", { motivo: null, semDemissao: true, empregadorId: null }),
        resc("4", "2025-12-31"),
        resc("5", "2027-01-01"),
      ],
    },
    periodo
  )
  expect(p.total).toMatchObject({ rescisoes: 3, semJustaCausa: 1, aPedido: 1, filiados: 1, semDemissao: 1 })
  expect(p.meses).toHaveLength(12)
  expect(p.meses[0]).toMatchObject({ mes: "2026-01", semJustaCausa: 1 })
  expect(p.meses[2].outros).toBe(1)
  expect(p.porEmpregador.map((l) => l.empregadorId).sort()).toEqual(["A", "B", null].sort())
  expect(p.porEmpregador.reduce((s, l) => s + l.resumo.rescisoes, 0)).toBe(3)
})

test("irregularidades e verbas seguem a rescisão; duas na mesma contam um caso", () => {
  const p = montarPainel(
    {
      ...vazios,
      rescisoes: [resc("1", "2026-05-01", { foraDoPrazo: true }), resc("2", "2026-05-02", { foraDoPrazo: false }), resc("fora", "2024-05-02")],
      verbas: [
        { homologacaoId: "1", valor_termo: 1000, valor_devido: 1250.5 },
        { homologacaoId: "1", valor_termo: 500, valor_devido: 400 },
        { homologacaoId: "1", valor_termo: 500, valor_devido: null },
        { homologacaoId: "fora", valor_termo: 0, valor_devido: 9999 },
      ],
      irregularidades: [
        { homologacaoId: "1", tipo: "verba_a_menor", situacao: "resolvida", valorRecuperado: 200.1 },
        { homologacaoId: "1", tipo: "pagamento_atrasado", situacao: "aberta", valorRecuperado: null },
        { homologacaoId: "2", tipo: "verba_a_menor", situacao: "aberta", valorRecuperado: null },
        { homologacaoId: "fora", tipo: "outra", situacao: "aberta", valorRecuperado: 50 },
      ],
    },
    periodo
  )
  expect(p.total).toMatchObject({
    comIrregularidade: 2, irregularidades: 3, irregularidadesAbertas: 2, faltouPagar: 250.5, recuperado: 200.1, comPrazo: 2, foraDoPrazo: 1,
  })
  expect(p.porIrregularidade).toEqual([
    { chave: "verba_a_menor", total: 2 },
    { chave: "pagamento_atrasado", total: 1 },
  ])
})

test("processos: valor só com data no período; alcance só dos coletivos", () => {
  const base = { empregadorId: "A", coletivo: true, finalizado: false, alcancados: 100, valorObtido: null, dataResultado: null }
  const { total } = montarPainel(
    {
      ...vazios,
      processos: [
        { ...base, valorObtido: 1000, dataResultado: "2026-06-01" },
        { ...base, valorObtido: 500, dataResultado: "2024-06-01", finalizado: true },
        { ...base, coletivo: false, alcancados: 7, valorObtido: 300 },
      ],
    },
    periodo
  )
  expect(total).toMatchObject({ processos: 3, processosAbertos: 2, coletivos: 2, alcancados: 200, valorObtido: 1000, valorSemData: 1 })
})

test("filtro por empregador tira os outros de todas as contas", () => {
  const dados: DadosPainel = {
    rescisoes: [resc("1", "2026-05-01"), resc("2", "2026-05-01", { empregadorId: "B" })],
    verbas: [{ homologacaoId: "2", valor_termo: 0, valor_devido: 10 }],
    irregularidades: [{ homologacaoId: "2", tipo: "outra", situacao: "aberta", valorRecuperado: null }],
    processos: [{ empregadorId: "B", coletivo: true, finalizado: false, alcancados: 5, valorObtido: null, dataResultado: null }],
    encaminhamentos: [{ empregadorId: "B", area: "Trabalhista", data: "2026-05-01" }],
    saidas: [{ empregadorId: "B", data: "2026-05-01" }],
  }
  const p = montarPainel(dados, periodo, "A")
  expect(p.total).toMatchObject({ rescisoes: 1, irregularidades: 0, faltouPagar: 0, processos: 0, encaminhamentos: 0, saidas: 0 })
  expect(p.porEmpregador).toHaveLength(1)
  expect(painelVazio(montarPainel(dados, periodo, "C").total)).toBe(true)
})

test.describe("alerta de aumento", () => {
  // Base de set/25 a ago/26; os três últimos meses encerrados são set a nov/26.
  const base = (porMes: number, meses = 12) =>
    Array.from({ length: meses }, (_, i) => Array.from({ length: porMes }, (_, k) => resc(`b${i}-${k}`, `${somarMeses("2025-09", i)}-10`))).flat()
  const recentes = (n: number) => Array.from({ length: n }, (_, i) => resc(`r${i}`, "2026-10-05"))

  test("dispara com 1,5 vez a média e ao menos 5 casos", () => {
    expect(alertasDeAumento([...base(2), ...recentes(9)], "2026-12", HOJE)).toEqual([
      { empregadorId: "A", recentes: 9, media: 6, de: "2026-09", ate: "2026-11" },
    ])
    expect(alertasDeAumento([...base(2), ...recentes(8)], "2026-12", HOJE)).toEqual([])
    const outro = base(1).map((r) => ({ ...r, empregadorId: "B" }))
    expect(alertasDeAumento([...outro, ...recentes(4)], "2026-12", HOJE)).toEqual([])
    expect(alertasDeAumento([...outro, ...recentes(5)], "2026-12", HOJE)[0]).toMatchObject({ empregadorId: "A", media: 0 })
  })

  test("não dispara quando a entidade quase não registrou na base, nem pelo mês em curso", () => {
    expect(alertasDeAumento([...base(1, 5), ...recentes(20)], "2026-12", HOJE)).toEqual([])
    const emCurso = Array.from({ length: 20 }, (_, i) => resc(`d${i}`, "2026-12-05"))
    expect(alertasDeAumento([...base(2), ...emCurso], "2026-12", HOJE)).toEqual([])
  })
})
