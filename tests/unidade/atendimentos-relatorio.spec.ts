import { expect, test } from "playwright/test"

import {
  SEM_ATENDENTE,
  categoriaDoTipo,
  diaDeSP,
  diasEntre,
  inicioDaSemana,
  montarFaixas,
  relatorioPorAtendente,
  resolverPeriodo,
  semanasParaMedia,
  type AtendimentoBase,
} from "@/lib/atendimentos-relatorio"

/** Relatório por atendente em Filiados › Atendimentos (nomes fictícios). */

test.describe("categoriaDoTipo", () => {
  test("as duas grafias de autoatendimento viram uma só", () => {
    expect(categoriaDoTipo("Atendimento")).toBe("atendimento")
    expect(categoriaDoTipo("Auto atendimento")).toBe("autoatendimento")
    expect(categoriaDoTipo("Autoatendimento")).toBe("autoatendimento")
    expect(categoriaDoTipo("AUTO-ATENDIMENTO")).toBe("autoatendimento")
  })
  test("o registro de saúde e outros tipos ficam de fora", () => {
    expect(categoriaDoTipo("Atendimento de saúde")).toBeNull()
    expect(categoriaDoTipo("Atualização cadastral")).toBeNull()
    expect(categoriaDoTipo(null)).toBeNull()
  })
})

test.describe("datas", () => {
  test("semana começa na segunda", () => {
    expect(inicioDaSemana("2026-12-04")).toBe("2026-11-30") // sexta → segunda
    expect(inicioDaSemana("2026-11-30")).toBe("2026-11-30")
    expect(inicioDaSemana("2026-12-06")).toBe("2026-11-30") // domingo fica na semana anterior
  })
  test("dia em Brasília", () => {
    expect(diaDeSP("2026-12-05T01:30:00Z")).toBe("2026-12-04")
    expect(diaDeSP("2026-12-04")).toBe("2026-12-04")
  })
  test("dias contando as duas pontas", () => {
    expect(diasEntre("2026-12-01", "2026-12-01")).toBe(1)
    expect(diasEntre("2026-11-30", "2026-12-06")).toBe(7)
  })
})

test.describe("resolverPeriodo", () => {
  const hoje = "2026-12-04"
  test("padrão: 12 semanas fechadas a partir da segunda", () => {
    const p = resolverPeriodo({}, hoje, null)
    expect(p).toEqual({ chave: "12s", de: "2026-09-14", ate: hoje })
    expect(inicioDaSemana(p.de)).toBe(p.de)
  })
  test("outro período corta o futuro e inverte datas trocadas", () => {
    expect(resolverPeriodo({ periodo: "outro", de: "2026-12-31", ate: "2026-11-01" }, hoje, null)).toEqual({
      chave: "outro",
      de: "2026-11-01",
      ate: hoje,
    })
    expect(resolverPeriodo({ periodo: "outro", de: "2026-11-01", ate: "2027-01-10" }, hoje, null).ate).toBe(hoje)
  })
  test("datas trocadas no futuro não passam de hoje", () => {
    expect(resolverPeriodo({ periodo: "outro", de: "2027-02-01", ate: "2027-01-01" }, hoje, null)).toEqual({ chave: "outro", de: hoje, ate: hoje })
  })
  test("todo o histórico começa no primeiro registro", () => {
    expect(resolverPeriodo({ periodo: "tudo" }, hoje, "2025-03-10").de).toBe("2025-03-10")
  })
})

test.describe("montarFaixas", () => {
  test("até 16 semanas: por semana", () => {
    const r = montarFaixas("2026-11-16", "2026-12-04")
    expect(r.granularidade).toBe("semana")
    expect(r.faixas.map((f) => f.inicio)).toEqual(["2026-11-16", "2026-11-23", "2026-11-30"])
  })
  test("acima: por mês", () => {
    const r = montarFaixas("2026-01-01", "2026-12-04")
    expect(r.granularidade).toBe("mes")
    expect(r.faixas).toHaveLength(12)
    expect(r.faixas[1]).toEqual({ inicio: "2026-02-01", fim: "2026-02-28", rotulo: "fev/26" })
  })
})

test.describe("relatorioPorAtendente", () => {
  const at = (dia: string, atendenteId: string | null, filiadoId: string, categoria: AtendimentoBase["categoria"] = "atendimento"): AtendimentoBase => ({
    dia,
    categoria,
    atendenteId,
    atendenteNome: atendenteId === "u1" ? "Ana Teste" : atendenteId === "u2" ? "Beto Exemplo" : null,
    filiadoId,
  })
  // Duas semanas: 23/11 a 06/12.
  const de = "2026-11-23"
  const ate = "2026-12-06"
  const dados = [
    at("2026-11-23", "u1", "f1"),
    at("2026-11-23", "u1", "f2"),
    at("2026-11-25", "u1", "f1", "autoatendimento"),
    at("2026-12-01", "u1", "f3"),
    at("2026-12-02", "u2", "f4"),
    at("2026-11-24", null, "f5"),
    at("2026-11-20", "u1", "f9"), // fora do período
  ]
  const rel = relatorioPorAtendente(dados, [{ dia: "2026-12-03", atendenteId: "u2", atendenteNome: "Beto Exemplo" }], de, ate)

  test("conta por atendente, com média por semana do período", () => {
    const ana = rel.linhas[0]
    expect(ana.nome).toBe("Ana Teste")
    expect(ana.total).toBe(4)
    expect(ana.porCategoria).toEqual({ atendimento: 3, autoatendimento: 1 })
    expect(ana.filiados).toBe(3)
    expect(ana.mediaSemana).toBe(2)
    expect(ana.diasComAtendimento).toBe(3)
    expect(ana.melhorSemana).toEqual({ inicio: "2026-11-23", total: 3 })
    expect(ana.ultimo).toBe("2026-12-01")
    expect(ana.porFaixa).toEqual([3, 1])
  })
  test("respostas do portal ficam em coluna própria", () => {
    const beto = rel.linhas.find((l) => l.chave === "u2")!
    expect(beto.total).toBe(1)
    expect(beto.respostasPortal).toBe(1)
    expect(rel.total.respostasPortal).toBe(1)
  })
  test("sem atendente vai por último e entra no total", () => {
    expect(rel.linhas.at(-1)!.chave).toBe(SEM_ATENDENTE)
    expect(rel.total.total).toBe(6)
    expect(rel.total.porFaixa).toEqual([4, 2])
    expect(rel.semanas).toBe(2)
  })
  test("período curto não infla a média (piso de 1 semana)", () => {
    const curto = relatorioPorAtendente([at("2026-12-01", "u1", "f1"), at("2026-12-01", "u1", "f2"), at("2026-12-02", "u1", "f3")], [], "2026-12-01", "2026-12-02")
    expect(curto.linhas[0].mediaSemana).toBe(3)
    expect(semanasParaMedia("2026-12-01", "2026-12-02")).toBe(1)
  })
})
