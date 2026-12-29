import { expect, test } from "playwright/test"

import {
  desfechoValido,
  filtroEncaminhamentoValido,
  primeiroNome,
  situacaoExibida,
  textoAutorizacao,
  tipoPessoaValido,
  type DadosAutorizacao,
} from "../../src/lib/juridico-encaminhamento"

const base: DadosAutorizacao = {
  entidade: "Sindicato Exemplo",
  pessoa: "Maria Silva",
  tipo: "filiado",
  titular: null,
  parentesco: null,
  escritorio: "Souza Advogados",
  empregador: "Empresa X",
  area: "Trabalhista",
  assunto: "Horas extras",
  relato: "Trabalhei aos domingos.",
}

test("o texto traz por inteiro o que vai na carta", () => {
  const t = textoAutorizacao(base)
  for (const p of ["Maria Silva", "Souza Advogados", "Empresa X", "Horas extras (Trabalhista)", "Trabalhei aos domingos.", "sou filiado(a)", "retirar esta autorização"]) {
    expect(t).toContain(p)
  }
})

test("a filiação só é citada quando a pessoa é filiada ou dependente", () => {
  expect(textoAutorizacao({ ...base, tipo: "nao_filiado" })).not.toContain("filiad")
  const filha = { ...base, tipo: "dependente" as const, titular: "José Silva", parentesco: "filha" }
  expect(textoAutorizacao(filha)).toContain("dependente (filha) de José Silva")
  expect(textoAutorizacao({ ...filha, titular: "Outro Titular" })).not.toBe(textoAutorizacao(filha))
})

test("mudar escritório, empregador, assunto ou relato muda o texto autorizado", () => {
  const t = textoAutorizacao(base)
  for (const m of [{ escritorio: "Outro" }, { empregador: null }, { assunto: "Outro" }, { relato: null }, { area: null }, { pessoa: "Ana" }]) {
    expect(textoAutorizacao({ ...base, ...m })).not.toBe(t)
  }
})

test("a situação exibida diz o que falta fazer", () => {
  const s = (situacao: "aberto" | "encaminhado" | "em_atendimento" | "concluido", autorizado_em: string | null, cobrar_retorno_em: string | null) =>
    situacaoExibida({ situacao, autorizado_em, cobrar_retorno_em }, "2026-12-29").rotulo
  expect(s("aberto", null, null)).toBe("Falta autorização")
  expect(s("aberto", "2026-12-28", null)).toBe("Pronto para enviar")
  expect(s("encaminhado", "2026-12-28", "2026-12-30")).toBe("Encaminhado")
  expect(s("em_atendimento", "2026-12-28", "2026-12-29")).toBe("Cobrar retorno")
  expect(s("em_atendimento", "2026-12-28", null)).toBe("Em atendimento")
  expect(s("concluido", "2026-12-28", null)).toBe("Concluído")
})

test("valores fora das listas são recusados", () => {
  expect(tipoPessoaValido("diretor")).toBe(false)
  expect(desfechoValido("")).toBe(false)
  expect(filtroEncaminhamentoValido("aberto")).toBe(false)
  expect(filtroEncaminhamentoValido("sem_retorno")).toBe(true)
  expect(primeiroNome("  Maria da Silva ")).toBe("Maria")
})
