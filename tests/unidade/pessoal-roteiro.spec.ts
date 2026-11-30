import { expect, test } from "playwright/test"

import {
  aplicarMarcas,
  avisoExperiencia,
  chaveItemEntidade,
  itensManuais,
  lerMarcas,
  prazosExperiencia,
  resumoRoteiro,
  type ItemRoteiro,
} from "../../src/lib/pessoal-roteiro"

const item = (x: Partial<ItemRoteiro>): ItemRoteiro => ({ chave: "x", grupo: "G", titulo: "T", detalhe: null, modo: "auto", conferido: "falta", href: null, ...x })

test.describe("roteiro de admissão e desligamento", () => {
  test("prazos da experiência: 45 + 45 a partir da admissão", () => {
    expect(prazosExperiencia("2026-12-01", 45, 45)).toEqual({ fim1: "2027-01-14", fim2: "2027-02-28" })
    expect(prazosExperiencia("2026-12-01", 90, null)).toEqual({ fim1: "2027-02-28", fim2: null })
    expect(prazosExperiencia("2026-12-01", null, null)).toBeNull()
    expect(prazosExperiencia(null, 45, 45)).toBeNull()
  })

  test("aviso da experiência: a partir de 10 dias antes e até a decisão", () => {
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-01-03")).toBeNull()
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-01-04")).toEqual({ fim: "2027-01-14", etapa: "primeiro", dias: 10 })
    // passou do fim sem decisão: continua pedindo a decisão do 1º período
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-01-30")).toEqual({ fim: "2027-01-14", etapa: "primeiro", dias: -16 })
    // 1º decidido (prorrogado): o aviso passa à prorrogação, só perto do fim dela
    const prim = new Set(["primeiro"] as const)
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-01-30", 10, prim)).toBeNull()
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-02-20", 10, prim)?.etapa).toBe("prorrogacao")
    expect(avisoExperiencia("2026-12-01", 45, 45, "2027-03-20", 10, new Set(["primeiro", "prorrogacao"] as const))).toBeNull()
  })

  test("a marca vence a conferência; não se aplica fica fora da conta", () => {
    const itens = [item({ chave: "a", conferido: "ok" }), item({ chave: "b" }), item({ chave: "c", conferido: "na" }), item({ chave: "d" })]
    const m = aplicarMarcas(itens, { b: { situacao: "dispensado", por: null, em: "2026-11-30", obs: "não aderiu" } })
    expect(m.map((i) => i.estado)).toEqual(["ok", "dispensado", "na", "falta"])
    expect(resumoRoteiro(m)).toEqual({ total: 3, resolvidos: 2, faltam: 1, podeConcluir: false })
    const tudo = aplicarMarcas(itens, { b: { situacao: "feito", por: null, em: "", obs: null }, d: { situacao: "feito", por: null, em: "", obs: null } })
    expect(resumoRoteiro(tudo).podeConcluir).toBe(true)
  })

  test("itens da entidade: chave pelo texto, sem repetir", () => {
    expect(chaveItemEntidade("Cadastro no Sindicato dos Empregados")).toBe("entidade:cadastro_no_sindicato_dos_empregados")
    const its = itensManuais("desligamento", ["Devolver cartão de estacionamento", " devolver cartão de estacionamento ", ""])
    expect(its.filter((i) => i.grupo === "Da entidade")).toHaveLength(1)
    expect(its.every((i) => i.modo === "manual")).toBe(true)
  })

  test("marcas: ignora o que não tem formato", () => {
    expect(lerMarcas({ a: { situacao: "feito", por: "u1", em: "x", obs: " ok " }, b: { situacao: "talvez" }, c: 3 })).toEqual({
      a: { situacao: "feito", por: "u1", em: "x", obs: "ok" },
    })
    expect(lerMarcas(null)).toEqual({})
  })
})
