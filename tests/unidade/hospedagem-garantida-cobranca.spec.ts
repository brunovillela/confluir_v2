import { expect, test } from "playwright/test"

import {
  cobrancaDoMes,
  cobrancaValida,
  limitesDoMes,
  noitesDaEstadia,
  somarDias,
  type ConfigGarantida,
} from "../../src/lib/hospedagem-garantida-constantes"

const cfg: ConfigGarantida = {
  quartosPadrao: 2,
  // Domingo sem quarto; sábado com 3.
  quartosPorDiaSemana: [0, null, null, null, null, null, 3],
  vagasPorQuarto: 2,
  regra: "lotacao",
  travaUltimoQuarto: true,
  travaDiasAntes: 3,
  travaHora: "12:00",
  maxNoites: 7,
  horarioCheckin: "14:00",
  cancelamentoHoras: 24,
  esperaPrazoHoras: 12,
}
const tarifas = [
  { pessoas: 1, valor: 100 },
  { pessoas: 2, valor: 150 },
]
// 05/12/2026 é sábado; 06/12, domingo; 07/12, segunda.
const noites = ["2026-12-05", "2026-12-06", "2026-12-07"]
const alocacoes = [
  { noite: "2026-12-05", quarto: 1, cancelado: false, presente: true },
  { noite: "2026-12-05", quarto: 1, cancelado: false, presente: false },
  { noite: "2026-12-05", quarto: 2, cancelado: false, presente: false },
  { noite: "2026-12-07", quarto: 1, cancelado: true, presente: false },
]

test.describe("cobrança do mês da demanda garantida", () => {
  test("limites do mês", () => {
    expect(limitesDoMes("2026-02")).toEqual({ inicio: "2026-02-01", fim: "2026-02-28" })
    expect(limitesDoMes("2026-12")).toEqual({ inicio: "2026-12-01", fim: "2026-12-31" })
    expect(limitesDoMes("2026-13")).toBeNull()
    expect(limitesDoMes("x")).toBeNull()
    const l = limitesDoMes("2026-11")!
    expect(noitesDaEstadia(l.inicio, somarDias(l.fim, 1))).toHaveLength(30)
  })

  test("regra desconhecida vira dedicados", () => {
    expect(cobrancaValida(null)).toBe("dedicados")
    expect(cobrancaValida("usados")).toBe("usados")
  })

  test("dedicados: todos os quartos da noite pela tarifa do quarto cheio", () => {
    const c = cobrancaDoMes({ regra: "dedicados", noites, cfg, alocacoes, tarifas })
    // sábado 3 quartos, domingo nenhum, segunda 2 (padrão)
    expect(c.linhas.map((l) => [l.noite, l.quartos, l.valor])).toEqual([
      ["2026-12-05", 3, 450],
      ["2026-12-07", 2, 300],
    ])
    expect(c.total).toBe(750)
    expect(c.quartosNoite).toBe(5)
    expect(c.semTarifa).toEqual([])
  })

  test("reservados: quarto com reserva, pela quantidade de hóspedes; cancelada não conta", () => {
    const c = cobrancaDoMes({ regra: "reservados", noites, cfg, alocacoes, tarifas })
    expect(c.linhas).toEqual([{ noite: "2026-12-05", quartos: 2, hospedes: 3, valor: 250 }])
    expect(c.total).toBe(250)
  })

  test("usados: só quem teve presença", () => {
    const c = cobrancaDoMes({ regra: "usados", noites, cfg, alocacoes, tarifas })
    expect(c.linhas).toEqual([{ noite: "2026-12-05", quartos: 1, hospedes: 1, valor: 100 }])
  })

  test("ocupação sem tarifa é apontada e não soma", () => {
    const c = cobrancaDoMes({
      regra: "dedicados",
      noites,
      cfg: { ...cfg, vagasPorQuarto: 4 },
      alocacoes,
      tarifas,
    })
    expect(c.semTarifa).toEqual([4])
    expect(c.total).toBe(0)
  })
})
