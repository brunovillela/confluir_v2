import { expect, test } from "playwright/test"

import { proximaCobrancaLocacao } from "@/lib/locacao-periodo"

const contrato = { vigencia_inicio: "2026-01-01", vigencia_termino: "2026-12-31", valor_mensal: 3000 }
const ordem = (de: string, ate: string, extra: Record<string, unknown> = {}) => ({
  descricao: `Locação de veículos — contrato 123 (${de.split("-").reverse().join("/")} a ${ate.split("-").reverse().join("/")})`,
  situacao: "Paga",
  ...extra,
})

test("sem cobrança: começa no início da vigência, um mês, valor cheio", () => {
  const s = proximaCobrancaLocacao(contrato, [])!
  expect([s.de, s.ate, s.valor, s.proporcional]).toEqual(["2026-01-01", "2026-01-31", 3000, null])
})

test("depois da última: o mês seguinte e o vencimento à mesma distância", () => {
  const s = proximaCobrancaLocacao(contrato, [
    ordem("2026-10-01", "2026-10-31", { vencimento: "2026-11-10" }),
    ordem("2026-09-01", "2026-09-30", { vencimento: "2026-10-10" }),
  ])!
  expect([s.de, s.ate, s.valor, s.vencimento]).toEqual(["2026-11-01", "2026-11-30", 3000, "2026-12-10"])
})

test("ciclo que não começa no dia 1 segue o mesmo dia do mês", () => {
  const s = proximaCobrancaLocacao({ ...contrato, vigencia_inicio: "2026-03-10" }, [ordem("2026-03-10", "2026-04-09")])!
  expect([s.de, s.ate]).toEqual(["2026-04-10", "2026-05-09"])
})

test("lacuna antiga não puxa a sugestão para trás", () => {
  const s = proximaCobrancaLocacao(contrato, [
    ordem("2026-03-01", "2026-03-31"),
    ordem("2026-05-16", "2026-06-15"),
  ])!
  expect([s.de, s.ate]).toEqual(["2026-06-16", "2026-07-15"])
  const curto = proximaCobrancaLocacao(contrato, [ordem("2026-01-01", "2026-01-31"), ordem("2026-02-16", "2026-02-28")])!
  expect([curto.de, curto.ate]).toEqual(["2026-03-01", "2026-03-31"])
})

test("período mais curto que o mês: valor proporcional", () => {
  const s = proximaCobrancaLocacao({ ...contrato, vigencia_termino: "2026-02-15" }, [ordem("2026-01-01", "2026-01-31")])!
  expect([s.de, s.ate]).toEqual(["2026-02-01", "2026-02-15"])
  expect(s.proporcional).toEqual({ dias: 15, diasCiclo: 28 })
  expect(s.valor).toBe(Math.round((3000 * 15 / 28) * 100) / 100)
})

test("fim da vigência corta o período e o valor", () => {
  const s = proximaCobrancaLocacao({ ...contrato, vigencia_termino: "2026-12-10" }, [ordem("2026-01-01", "2026-11-30")])!
  expect([s.de, s.ate, s.proporcional?.dias]).toEqual(["2026-12-01", "2026-12-10", 10])
})

test("tudo cobrado até o término: sem sugestão", () => {
  expect(proximaCobrancaLocacao(contrato, [ordem("2026-01-01", "2026-12-31")])).toBeNull()
})

test("cancelada, estornada e TAG não contam como locação cobrada", () => {
  const s = proximaCobrancaLocacao(contrato, [
    ordem("2026-01-01", "2026-01-31"),
    ordem("2026-03-01", "2026-03-31", { situacao: "Cancelada" }),
    ordem("2026-02-01", "2026-02-28", { situacao: "Cancelada" }),
    ordem("2026-02-01", "2026-02-28", { situacao: "Estornado" }),
    ordem("2026-02-01", "2026-02-28", { categoria: "tag" }),
  ])!
  expect(s.de).toBe("2026-02-01")
})

test("legado sem período não faz sugerir o começo do contrato", () => {
  const s = proximaCobrancaLocacao(contrato, [
    { descricao: "Aluguel janeiro (Bubble)", situacao: "Paga" },
    ordem("2026-06-01", "2026-06-30"),
  ])!
  expect(s.de).toBe("2026-07-01")
})
