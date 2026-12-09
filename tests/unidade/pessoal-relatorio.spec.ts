import { expect, test } from "playwright/test"

import {
  colunasDoPedido,
  COLUNAS_PADRAO,
  csvFuncionarios,
  filtrarFuncionarios,
  formatarTempoDeCasa,
  SEM_VALOR,
  tempoDeCasaMeses,
  valorDaColuna,
  type LinhaRelatorioFuncionario,
} from "../../src/lib/pessoal-relatorio"

const HOJE = "2026-12-09"

function pessoa(p: Partial<LinhaRelatorioFuncionario>): LinhaRelatorioFuncionario {
  return {
    usuarioId: p.nome ?? "x",
    nome: null,
    nomeGuerra: null,
    cpf: null,
    nascimento: null,
    sexo: null,
    estadoCivil: null,
    escolaridade: null,
    whatsapp: null,
    email: null,
    emailCorporativo: null,
    matricula: null,
    cargo: null,
    cbo: null,
    lotacao: null,
    regime: null,
    contrato: null,
    admissao: null,
    demissao: null,
    motivoDesligamento: null,
    jornada: null,
    funcoes: [],
    departamentos: [],
    nivel: null,
    salarioBase: null,
    anuenio: null,
    dependentes: 0,
    ...p,
  }
}

const base = [
  pessoa({ nome: "Ana Souza", cpf: "12345678901", nascimento: "1990-12-20", lotacao: "Macaé", admissao: "2020-03-10", dependentes: 2, departamentos: ["Financeiro"] }),
  pessoa({ nome: "Bruno Lima", nascimento: "1985-12-01", lotacao: "Campos dos Goytacazes", admissao: "2015-01-05" }),
  pessoa({ nome: "Carla Dias", nascimento: "2000-05-15", lotacao: "Macaé", admissao: "2024-02-01", demissao: "2026-06-30", motivoDesligamento: "Pedido de demissão" }),
  pessoa({ nome: "Davi Rocha", admissao: "2026-11-20", demissao: "2026-12-31" }),
]

test.describe("relatório de funcionários (09/12/2026)", () => {
  test("situação: ativos por padrão (inclui quem desliga no futuro), desligados e todos", () => {
    expect(filtrarFuncionarios(base, {}, HOJE).map((l) => l.nome)).toEqual(["Ana Souza", "Bruno Lima", "Davi Rocha"])
    expect(filtrarFuncionarios(base, { situacao: "desligados" }, HOJE).map((l) => l.nome)).toEqual(["Carla Dias"])
    expect(filtrarFuncionarios(base, { situacao: "todos" }, HOJE)).toHaveLength(4)
  })

  test("aniversariantes do mês, em ordem de dia", () => {
    const r = filtrarFuncionarios(base, { aniversarioMes: "12", ordem: "aniversario" }, HOJE)
    expect(r.map((l) => l.nome)).toEqual(["Bruno Lima", "Ana Souza"])
    expect(valorDaColuna(r[1], "aniversario", HOJE)).toBe("20/12")
    expect(valorDaColuna(r[1], "idade", HOJE)).toBe("35")
  })

  test("lotação, departamento, dependentes e 'não informado'", () => {
    expect(filtrarFuncionarios(base, { lotacao: "Macaé", situacao: "todos" }, HOJE)).toHaveLength(2)
    expect(filtrarFuncionarios(base, { lotacao: SEM_VALOR }, HOJE).map((l) => l.nome)).toEqual(["Davi Rocha"])
    expect(filtrarFuncionarios(base, { departamento: "Financeiro" }, HOJE).map((l) => l.nome)).toEqual(["Ana Souza"])
    expect(filtrarFuncionarios(base, { dependentes: "com" }, HOJE)).toHaveLength(1)
  })

  test("busca por nome sem acento e por parte do CPF", () => {
    expect(filtrarFuncionarios(base, { busca: "souza" }, HOJE)).toHaveLength(1)
    expect(filtrarFuncionarios(base, { busca: "456.789" }, HOJE).map((l) => l.nome)).toEqual(["Ana Souza"])
  })

  test("tempo de casa: até hoje, ou até o desligamento de quem já saiu", () => {
    expect(formatarTempoDeCasa(tempoDeCasaMeses(base[0], HOJE))).toBe("6 anos e 8 meses")
    expect(formatarTempoDeCasa(tempoDeCasaMeses(base[2], HOJE))).toBe("2 anos e 4 meses")
    expect(formatarTempoDeCasa(tempoDeCasaMeses(base[3], HOJE))).toBe("menos de 1 mês")
    expect(valorDaColuna(base[3], "situacao", HOJE)).toBe("Desliga em 31/12/2026")
  })

  test("ordem por admissão; vazios no fim nos dois sentidos", () => {
    const comVazio = [...base, pessoa({ nome: "Eva Sem Data" })]
    expect(filtrarFuncionarios(comVazio, { ordem: "admissao" }, HOJE).map((l) => l.nome)).toEqual([
      "Bruno Lima",
      "Ana Souza",
      "Davi Rocha",
      "Eva Sem Data",
    ])
    expect(filtrarFuncionarios(comVazio, { ordem: "admissao", dir: "desc" }, HOJE).at(-1)?.nome).toBe("Eva Sem Data")
  })

  test("colunas inválidas caem nas padrão; CSV com ; BOM e CPF formatado", () => {
    expect(colunasDoPedido("xyz")).toEqual(COLUNAS_PADRAO)
    expect(colunasDoPedido("cpf,nome")).toEqual(["nome", "cpf"])
    const csv = csvFuncionarios([base[0]], ["nome", "cpf", "dependentes"], HOJE)
    expect(csv).toBe("﻿Nome;CPF;Dependentes\r\nAna Souza;123.456.789-01;2")
  })
})
