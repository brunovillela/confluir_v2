import { expect, test } from "playwright/test"

import {
  categoriasDasColunas,
  colunasDoPedido,
  consultaCanonicaRelatorio,
  COLUNAS_PADRAO,
  csvFuncionarios,
  rotuloDaOrdem,
  valorPlanilha,
  pendenciasDeCadastro,
  valorDoParametro,
  descreverRecorte,
  MES_ATUAL,
  planosPorTitular,
  rotuloColuna,
  filtrarFuncionarios,
  formatarTempoDeCasa,
  pedidoDeColunas,
  situacaoAso,
  categoriasDasColunas as categoriasNovas,
  moverColuna,
  colunasNaOrdemDaLista,
  resumoFuncionarios,
  SEM_VALOR,
  tempoDeCasaMeses,
  valorCsv,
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
    // Na ordem pedida; repetida e inválida saem.
    expect(colunasDoPedido("cpf,nome,cpf,xx")).toEqual(["cpf", "nome"])
    const csv = csvFuncionarios([base[0]], ["nome", "cpf", "dependentes"], HOJE)
    expect(csv).toBe("﻿Nome;CPF;Dependentes\r\nAna Souza;123.456.789-01;2")
  })

  test("CSV: salário como número, matrícula com zero preservada, fórmula neutralizada", () => {
    const p = pessoa({ nome: "=HYPERLINK(\"x\")", matricula: "0123", salarioBase: 4200, whatsapp: null, nomeGuerra: "-Zé", email: "@a" })
    expect(valorCsv(p, "salarioBase", HOJE)).toBe("4200,00")
    expect(valorCsv(p, "matricula", HOJE)).toBe('="0123"')
    expect(valorCsv(pessoa({ matricula: "123" }), "matricula", HOJE)).toBe("123")
    expect(valorCsv(p, "nome", HOJE)).toBe("'=HYPERLINK(\"x\")")
    expect(valorCsv(p, "nomeGuerra", HOJE)).toBe("'-Zé")
    expect(valorCsv(p, "email", HOJE)).toBe("'@a")
    expect(valorCsv(pessoa({ salarioBase: null }), "salarioBase", HOJE)).toBe("")
    const csv = csvFuncionarios([p], ["matricula", "salarioBase"], HOJE)
    expect(csv).toBe('﻿Matrícula;Salário-base do nível\r\n"=""0123""";4200,00')
  })

  test("ordem por matrícula: natural e vazio no fim nos dois sentidos", () => {
    const l = [pessoa({ nome: "A", matricula: "10" }), pessoa({ nome: "B", matricula: null }), pessoa({ nome: "C", matricula: "9" }), pessoa({ nome: "D", matricula: "A12" })]
    const asc = filtrarFuncionarios(l, { ordem: "matricula" }, HOJE).map((x) => x.nome)
    const desc = filtrarFuncionarios(l, { ordem: "matricula", dir: "desc" }, HOJE).map((x) => x.nome)
    expect(asc).toEqual(["C", "A", "D", "B"])
    expect(desc).toEqual(["D", "A", "C", "B"])
  })

  test("colunas do formulário e categorias registradas", () => {
    expect(pedidoDeColunas(["nome", "cpf"], "cargo")).toBe("nome,cpf")
    expect(pedidoDeColunas("nome", undefined)).toBe("nome")
    expect(pedidoDeColunas([], "cargo,nome")).toBe("cargo,nome")
    expect(categoriasDasColunas(["nome", "whatsapp"])).toEqual(["identificacao"])
    expect(categoriasDasColunas(["nome", "cpf", "cargo", "salarioBase"])).toEqual(["identificacao", "cpf", "trabalhista", "financeiro"])
  })

  test("resumo: médias, salário só de quem tem nível, grupos com 'Não informado' e faixas", () => {
    const l = [
      pessoa({ nome: "A", nascimento: "1990-01-01", admissao: "2016-12-09", lotacao: "Sede", departamentos: ["Jurídico", "RH"], salarioBase: 4000, dependentes: 2 }),
      pessoa({ nome: "B", nascimento: "1980-06-15", admissao: "2025-06-09", lotacao: "Sede", salarioBase: 3000 }),
      pessoa({ nome: "C", admissao: "2026-10-01", lotacao: null, departamentos: ["RH"] }),
    ]
    const r = resumoFuncionarios(l, HOJE)
    expect(r.total).toBe(3)
    expect(r.comIdade).toBe(2)
    expect(r.idadeMedia).toBe((36 + 46) / 2)
    expect(r.salario).toEqual({ soma: 7000, media: 3500, com: 2 })
    expect(r.comDependentes).toBe(1)
    expect(r.porLotacao.map((f) => [f.nome, f.quantidade])).toEqual([["Sede", 2], ["Não informado", 1]])
    expect(r.porLotacao[1].filtro).toEqual({ lotacao: SEM_VALOR })
    // Departamento: cada um conta, como no filtro que a barra aplica.
    expect(r.porDepartamento.map((f) => [f.nome, f.quantidade])).toEqual([["RH", 2], ["Jurídico", 1], ["Não informado", 1]])
    expect(r.departamentoRepete).toBe(true)
    expect(filtrarFuncionarios(l, r.porDepartamento[0].filtro!, HOJE)).toHaveLength(2)
    expect(r.porTempoCasa[2].filtro).toEqual({ tempoCasaMin: "10", tempoCasaMax: "19" })
    expect(r.porFaixaEtaria.map((f) => f.nome)).toEqual(["35 a 44 anos", "45 a 54 anos", "Não informado"])
    expect(r.porFaixaEtaria[0].filtro).toEqual({ idadeMin: "35", idadeMax: "44" })
    expect(r.porTempoCasa.map((f) => [f.nome, f.quantidade])).toEqual([["Menos de 1 ano", 1], ["1 a 4 anos", 1], ["10 a 19 anos", 1]])
  })

  test("resumo: além de 8 valores, o resto vira 'Outros' (sem filtro)", () => {
    const l = Array.from({ length: 11 }, (_, i) => pessoa({ nome: "P" + i, cargo: "Cargo " + String(i).padStart(2, "0") }))
    const r = resumoFuncionarios(l, HOJE)
    expect(r.porCargo).toHaveLength(9)
    expect(r.porCargo[8]).toMatchObject({ nome: "Outros (3)", quantidade: 3, outros: true })
    expect(r.porCargo[8].filtro).toBeUndefined()
    expect(resumoFuncionarios(l.slice(0, 9), HOJE).porCargo).toHaveLength(9)
  })

  test("modelo salvo: consulta canônica sem padrões, sem busca, colunas na ordem escolhida", () => {
    expect(consultaCanonicaRelatorio({})).toBe("")
    expect(consultaCanonicaRelatorio({ situacao: "ativos", ordem: "nome", dir: "asc", lotacao: "todos", colunas: COLUNAS_PADRAO.join(",") })).toBe("")
    expect(consultaCanonicaRelatorio({ busca: "Ana 123.456", lotacao: "Sede" })).toBe("lotacao=Sede")
    expect(consultaCanonicaRelatorio({ colunas: "cpf,nome,xx", situacao: "todos", dir: "desc", ordem: "admissao" })).toBe(
      "colunas=cpf%2Cnome&dir=desc&ordem=admissao"
    )
    // Os mesmos filtros em outra ordem dão o mesmo texto; a ordem das colunas conta.
    expect(consultaCanonicaRelatorio({ ordem: "admissao", dir: "desc", colunas: "nome,cpf" })).toBe(
      consultaCanonicaRelatorio({ colunas: "nome,cpf", dir: "desc", ordem: "admissao" })
    )
    expect(consultaCanonicaRelatorio({ colunas: "nome,cpf" })).not.toBe(consultaCanonicaRelatorio({ colunas: "cpf,nome" }))
    // As padrão em outra ordem são uma escolha.
    expect(consultaCanonicaRelatorio({ colunas: [...COLUNAS_PADRAO].reverse().join(",") })).not.toBe("")
    expect(consultaCanonicaRelatorio({ situacao: "desligados", departamento: SEM_VALOR })).toBe("departamento=__sem&situacao=desligados")
  })

  test("dependentes: menores de 14/21, nomes com parentesco e idade, filtro", () => {
    const l = pessoa({
      nome: "Ana",
      dependentes: 3,
      dependentesLista: [
        { nome: "Bia", parentesco: "Filho ou enteado", nascimento: "2018-05-01" },
        { nome: "Caio", parentesco: "Filho ou enteado", nascimento: "2006-01-10" },
        { nome: "Davi", parentesco: "Cônjuge", nascimento: null },
      ],
    })
    expect(valorDaColuna(l, "dependentesMenores14", HOJE)).toBe("1")
    expect(valorDaColuna(l, "dependentesMenores21", HOJE)).toBe("2")
    expect(valorDaColuna(l, "dependentesNomes", HOJE)).toBe("Bia (Filho ou enteado, 8 anos); Caio (Filho ou enteado, 20 anos); Davi (Cônjuge)")
    const sem = pessoa({ nome: "Edu", dependentes: 1, dependentesLista: [{ nome: "Fá", parentesco: "Cônjuge", nascimento: "1990-01-01" }] })
    expect(filtrarFuncionarios([l, sem], { dependentes: "menores14" }, HOJE).map((x) => x.nome)).toEqual(["Ana"])
    // Nomes com ";" vão entre aspas no CSV.
    expect(csvFuncionarios([l], ["dependentesNomes"], HOJE).split("\r\n")[1].startsWith('"Bia')).toBe(true)
  })

  test("férias: colunas, filtro por situação, ordem pelo prazo e quadro do resumo", () => {
    const venc = pessoa({ nome: "A", ferias: { chave: "vencendo", detalhe: "vence em 30 dias", saldo: 20, prazo: "2027-01-08", proximoInicio: null, proximoAutorizado: false } })
    const marc = pessoa({ nome: "B", ferias: { chave: "marcadas", detalhe: "a partir de 05/01/2027", saldo: 10, prazo: "2027-06-30", proximoInicio: "2027-01-05", proximoAutorizado: false } })
    const saiu = pessoa({ nome: "C", demissao: "2026-01-01", ferias: null })
    expect(valorDaColuna(venc, "feriasSituacao", HOJE)).toBe("Prazo vencendo · vence em 30 dias")
    expect(valorDaColuna(venc, "feriasSaldo", HOJE)).toBe("20")
    expect(valorDaColuna(venc, "feriasPrazo", HOJE)).toBe("08/01/2027")
    expect(valorDaColuna(marc, "feriasProximas", HOJE)).toBe("05/01/2027 (aguardando)")
    expect(valorDaColuna(saiu, "feriasSituacao", HOJE)).toBe("")
    expect(filtrarFuncionarios([venc, marc], { feriasSituacao: "marcadas" }, HOJE).map((x) => x.nome)).toEqual(["B"])
    expect(filtrarFuncionarios([marc, venc, saiu], { situacao: "todos", ordem: "feriasPrazo" }, HOJE).map((x) => x.nome)).toEqual(["A", "B", "C"])
    const r = resumoFuncionarios([venc, marc, saiu], HOJE)
    expect(r.porFerias.map((f) => [f.nome, f.quantidade])).toEqual([["Prazo vencendo", 1], ["Férias marcadas", 1]])
    expect(r.porFerias[0].filtro).toEqual({ feriasSituacao: "vencendo" })
    expect(categoriasDasColunas(["nome", "feriasSaldo"])).toEqual(["identificacao", "trabalhista"])
  })

  test("plano de saúde: colunas, CSV numérico, filtros e total no resumo", () => {
    const com = pessoa({
      nome: "A",
      plano: { planos: ["Coletivo — Enfermaria"], vidas: 3, mensalidade: 1200.5, entidade: 900, desconto: 300.5, alertas: ["Caio: perde o direito em 03/2027"] },
    })
    const sem = pessoa({ nome: "B", plano: null })
    expect(valorDaColuna(com, "planoNome", HOJE)).toBe("Coletivo — Enfermaria")
    expect(valorDaColuna(com, "planoVidas", HOJE)).toBe("3")
    expect(valorDaColuna(com, "planoDesconto", HOJE)).toBe(valorDaColuna(pessoa({ salarioBase: 300.5 }), "salarioBase", HOJE))
    expect(valorCsv(com, "planoMensalidade", HOJE)).toBe("1200,50")
    expect(valorCsv(sem, "planoMensalidade", HOJE)).toBe("")
    expect(filtrarFuncionarios([com, sem], { plano: "com" }, HOJE).map((x) => x.nome)).toEqual(["A"])
    expect(filtrarFuncionarios([com, sem], { plano: "sem" }, HOJE).map((x) => x.nome)).toEqual(["B"])
    expect(filtrarFuncionarios([com, sem], { plano: "alerta" }, HOJE).map((x) => x.nome)).toEqual(["A"])
    expect(resumoFuncionarios([com, sem], HOJE).plano).toEqual({ titulares: 1, vidas: 3, mensalidade: 1200.5, entidade: 900, desconto: 300.5 })
    expect(resumoFuncionarios([sem], HOJE).plano).toBeNull()
    expect(categoriasDasColunas(["nome", "planoNome"])).toEqual(["identificacao", "financeiro"])
  })

  test("rodada A: tempo de casa, mês corrente, totais só de ativos e mês do plano", () => {
    const antigo = pessoa({ nome: "A", admissao: "2010-01-05", salarioBase: 5000 })
    const novo = pessoa({ nome: "B", admissao: "2024-03-01", nascimento: "1990-12-20", salarioBase: 3000 })
    const saiu = pessoa({ nome: "C", admissao: "2000-01-01", demissao: "2015-06-30", salarioBase: 9000 })
    const todos = [antigo, novo, saiu]
    // Tempo de casa conta até o desligamento: C tem 15 anos, não 26.
    expect(filtrarFuncionarios(todos, { situacao: "todos", tempoCasaMin: "10", tempoCasaMax: "19" }, HOJE).map((x) => x.nome)).toEqual(["A", "C"])
    expect(filtrarFuncionarios(todos, { tempoCasaMax: "4" }, HOJE).map((x) => x.nome)).toEqual(["B"])
    expect(filtrarFuncionarios(todos, { aniversarioMes: MES_ATUAL }, HOJE).map((x) => x.nome)).toEqual(["B"])
    expect(filtrarFuncionarios(todos, { aniversarioMes: MES_ATUAL }, "2027-03-01")).toHaveLength(0)
    const r = resumoFuncionarios(todos, HOJE)
    expect(r.ativos).toBe(2)
    expect(r.salario).toEqual({ soma: 8000, media: 4000, com: 2 })
    expect(resumoFuncionarios([saiu], HOJE).salario).toBeNull()
    expect(rotuloColuna("planoMensalidade", "2026-12")).toBe("Mensalidade (12/2026)")
    expect(rotuloColuna("planoEntidade", "2026-12")).toBe("Parte da entidade (12/2026)")
    expect(rotuloColuna("planoNome", "2026-12")).toBe("Plano de saúde")
    expect(csvFuncionarios([], ["nome", "planoDesconto"], HOJE, "2026-12")).toBe("\uFEFFNome;Desconto do funcionário (12/2026)")
  })

  test("plano por titular: soma contratos, conta vidas e não repete alerta", () => {
    const benef = (tipo: string, nome: string, produtoId = "p1") => ({ tipo, nome, produtoId }) as never
    const linha = (b: never, alertas: string[]) => ({ beneficiario: b, idade: null, faixa: null, mensalidade: null, entidade: null, funcionario: null, regra: null, alertas })
    const grupo = (linhas: ReturnType<typeof linha>[], v: number, alertas: string[]) =>
      ({ titular: { id: "u1", nome: "Ana", cargo: null, departamento: null }, linhas, mensalidade: v, entidade: v * 0.7, funcionario: v * 0.3, coparticipacao: 0, descontoCopart: 0, entidadeCopart: 0, desconto: v * 0.3, alertas }) as never
    const semNasc = "Sem data de nascimento."
    const m = planosPorTitular(
      [
        { contrato: { nome: "Coletivo" }, grupos: [grupo([linha(benef("titular", "Ana"), [semNasc]), linha(benef("agregado", "Caio"), ["Sem regra."])], 500, [semNasc, "Sem regra.", "Dependentes no plano sem o titular."])] },
        { contrato: { nome: "Odonto" }, grupos: [grupo([linha(benef("titular", "Ana", "p2"), [])], 40.1, [])] },
      ],
      new Map([["p1", "Enfermaria"], ["p2", "Básico"]])
    )
    expect(m.get("u1")).toEqual({
      planos: ["Coletivo — Enfermaria", "Odonto — Básico"],
      vidas: 3,
      mensalidade: 540.1,
      entidade: 378.07,
      desconto: 162.03,
      alertas: [semNasc, "Caio: Sem regra.", "Dependentes no plano sem o titular."],
    })
  })

  test("recorte por extenso para o papel", () => {
    expect(descreverRecorte({}, HOJE)).toEqual(["Ativos"])
    expect(
      descreverRecorte(
        {
          situacao: "todos",
          busca: " Ana ",
          lotacao: "Sede",
          departamento: SEM_VALOR,
          plano: "alerta",
          feriasSituacao: "vencido",
          aniversarioMes: MES_ATUAL,
          idadeMin: "30",
          tempoCasaMax: "4",
          admissaoDe: "2020-01-01",
          ordem: "admissao",
          dir: "desc",
          colunas: "nome,cpf",
        },
        HOJE
      )
    ).toEqual([
      "Ativos e desligados",
      'Busca: "Ana"',
      "Lotação: Sede",
      "Departamento: nenhum",
      "Com alerta no plano de saúde",
      "Férias: Período vencido",
      "Aniversário em dezembro",
      "Idade: 30 anos ou mais",
      "Tempo de casa: até 4 anos",
      "Admissão: a partir de 01/01/2020",
      "Ordem: Admissão, decrescente",
    ])
    expect(descreverRecorte({ lotacao: "todos", idadeMin: "25", idadeMax: "34", ordem: "nome" }, HOJE)).toEqual(["Ativos", "Idade: 25 a 34 anos"])
    expect(descreverRecorte({ tempoCasaMin: "1" }, HOJE)).toEqual(["Ativos", "Tempo de casa: 1 ano ou mais"])
  })

  test("rodada C: vários valores no mesmo filtro, filtros novos e pendências de cadastro", () => {
    const a = pessoa({ nome: "A", lotacao: "Sede", funcoes: ["Cipa"], estadoCivil: "Casado(a)", escolaridade: "Superior", nivel: "1-A", salarioBase: 3000 })
    const b = pessoa({ nome: "B", lotacao: "Regional", funcoes: [], estadoCivil: null, salarioBase: 5000 })
    const c = pessoa({ nome: "C", lotacao: null, demissao: "2026-03-10", salarioBase: null })
    const todos = [a, b, c]
    const nomes = (f: Parameters<typeof filtrarFuncionarios>[1]) => filtrarFuncionarios(todos, f, HOJE).map((x) => x.nome)
    expect(valorDoParametro(["Sede", "Regional", "todos", ""])).toBe("Sede|Regional")
    expect(valorDoParametro("Sede")).toBe("Sede")
    expect(valorDoParametro([])).toBeUndefined()
    expect(nomes({ lotacao: "Sede|Regional" })).toEqual(["A", "B"])
    expect(nomes({ situacao: "todos", lotacao: "Sede|" + SEM_VALOR })).toEqual(["A", "C"])
    expect(nomes({ funcao: "Cipa" })).toEqual(["A"])
    expect(nomes({ funcao: SEM_VALOR })).toEqual(["B"])
    expect(nomes({ estadoCivil: SEM_VALOR })).toEqual(["B"])
    expect(nomes({ nivel: "1-A" })).toEqual(["A"])
    expect(nomes({ salarioMin: "4.000,00" })).toEqual(["B"])
    expect(nomes({ salarioMax: "R$ 3000" })).toEqual(["A"])
    // Período de desligamento já inclui quem saiu, mesmo com "ativos" no seletor.
    expect(nomes({ situacao: "ativos", demissaoDe: "2026-01-01", demissaoAte: "2026-12-31" })).toEqual(["C"])
    expect(nomes({ ordem: "salarioBase", dir: "desc" })).toEqual(["B", "A"])
    expect(consultaCanonicaRelatorio({ lotacao: "Sede|Regional" })).toBe(consultaCanonicaRelatorio({ lotacao: "Regional|Sede" }))
    expect(descreverRecorte({ lotacao: "Sede|" + SEM_VALOR, demissaoDe: "2026-01-01" }, HOJE)).toEqual([
      "Ativos e desligados",
      "Lotação: Sede ou não informada",
      "Desligamento: a partir de 01/01/2026",
    ])
    const completo = pessoa({
      nome: "D", cpf: "1", nascimento: "1990-01-01", sexo: "F", estadoCivil: "x", escolaridade: "x", whatsapp: "1", matricula: "1",
      cargo: "x", lotacao: "x", admissao: "2020-01-01", contrato: "CLT", jornada: "x", departamentos: ["x"], nivel: "x",
    })
    expect(pendenciasDeCadastro(completo)).toEqual([])
    expect(pendenciasDeCadastro({ ...completo, estadoCivil: null, departamentos: [], dependentesLista: [{ nome: "E", parentesco: null, nascimento: null }] })).toEqual([
      "estado civil",
      "departamento",
      "nascimento de 1 dependente",
    ])
    expect(filtrarFuncionarios([completo, b], { pendencias: "com", ordem: "pendencias", dir: "desc" }, HOJE).map((x) => x.nome)).toEqual(["B"])
    expect(valorDaColuna({ ...completo, cpf: null, jornada: null }, "pendencias", HOJE)).toBe("CPF, jornada")
  })

  test("planilha Excel: números, datas e matrícula com zero", () => {
    const l = pessoa({
      nome: "=Ana",
      matricula: "0123",
      nascimento: "1990-05-20",
      admissao: "2020-01-02",
      salarioBase: 4200.5,
      plano: { planos: ["X"], vidas: 2, mensalidade: 500, entidade: 350, desconto: 150, alertas: [] },
    })
    expect(valorPlanilha(l, "nome", HOJE)).toBe("=Ana")
    expect(valorPlanilha(l, "matricula", HOJE)).toBe("0123")
    expect(valorPlanilha(l, "nascimento", HOJE)).toEqual({ data: "1990-05-20" })
    expect(valorPlanilha(l, "idade", HOJE)).toBe(36)
    expect(valorPlanilha(l, "salarioBase", HOJE)).toBe(4200.5)
    expect(valorPlanilha(l, "planoDesconto", HOJE)).toBe(150)
    expect(valorPlanilha(l, "demissao", HOJE)).toBeNull()
    expect(valorPlanilha(l, "cpf", HOJE)).toBeNull()
    expect(valorPlanilha(l, "tempoCasa", HOJE)).toBe("6 anos e 11 meses")
  })

  test("ordem por qualquer coluna (título clicável): número, data, texto natural e vazio no fim", () => {
    const a = pessoa({ nome: "A", nascimento: "1990-01-01", admissao: "2010-01-01", whatsapp: "11999990000", feriasSituacao: undefined, dependentes: 2 } as never)
    const b = pessoa({ nome: "B", nascimento: "1980-06-15", admissao: "2024-01-01", whatsapp: null, dependentes: 0 })
    const c = pessoa({ nome: "C", nascimento: null, admissao: "2018-01-01", whatsapp: "11888880000", dependentes: 10 })
    const l = [a, b, c]
    const ordem = (o: string, dir?: string) => filtrarFuncionarios(l, { ordem: o, dir }, HOJE).map((x) => x.nome)
    // Idade: a mais nova primeiro; sem nascimento no fim nos dois sentidos.
    expect(ordem("idade")).toEqual(["A", "B", "C"])
    expect(ordem("idade", "desc")).toEqual(["B", "A", "C"])
    // Nascimento (a data): o mais antigo primeiro.
    expect(ordem("nascimento")).toEqual(["B", "A", "C"])
    // Tempo de casa em meses (não o texto "8 anos e…").
    expect(ordem("tempoCasa")).toEqual(["B", "C", "A"])
    // Número de verdade: 10 depois de 2.
    expect(ordem("dependentes")).toEqual(["B", "A", "C"])
    expect(ordem("whatsapp", "desc")).toEqual(["A", "C", "B"])
    // Coluna que não existe: por nome.
    expect(ordem("xyz")).toEqual(["A", "B", "C"])
    expect(ordem("nome", "desc")).toEqual(["C", "B", "A"])
    expect(rotuloDaOrdem("whatsapp")).toBe("WhatsApp")
    expect(rotuloDaOrdem("idade")).toBe("Idade")
    expect(descreverRecorte({ ordem: "tempoCasa", dir: "desc" }, HOJE)).toEqual(["Ativos", "Ordem: Tempo de casa, decrescente"])
  })

  test("busca livre em mais campos: lotação, departamento, e-mail, WhatsApp e várias palavras", () => {
    const ana = pessoa({ nome: "Ana Lúcia", lotacao: "Sede", departamentos: ["Jurídico"], email: "ana@x.org", whatsapp: "(11) 99876-5432", cpf: "123.456.789-00" })
    const bia = pessoa({ nome: "Bia Ramos", lotacao: "Macaé", funcoes: ["Motorista"], emailCorporativo: "bia@sind.org", nivel: "Nível II" })
    const l = [ana, bia]
    const busca = (b: string) => filtrarFuncionarios(l, { busca: b }, HOJE).map((x) => x.nome)
    expect(busca("macae")).toEqual(["Bia Ramos"])
    expect(busca("juridico")).toEqual(["Ana Lúcia"])
    expect(busca("motorista")).toEqual(["Bia Ramos"])
    expect(busca("SIND.ORG")).toEqual(["Bia Ramos"])
    expect(busca("ana sede")).toEqual(["Ana Lúcia"])
    expect(busca("ana macae")).toEqual([])
    expect(busca("(11) 99876-5432")).toEqual(["Ana Lúcia"])
    expect(busca("98765")).toEqual(["Ana Lúcia"])
    expect(busca("456.789")).toEqual(["Ana Lúcia"])
    expect(busca("nivel ii")).toEqual(["Bia Ramos"])
  })

  test("ordem das colunas: mover, voltar ao padrão e formulário com recém-marcadas no fim", () => {
    expect(moverColuna(["nome", "cargo", "cpf"], 2, -1)).toEqual(["nome", "cpf", "cargo"])
    expect(moverColuna(["nome", "cargo", "cpf"], 0, 1)).toEqual(["cargo", "nome", "cpf"])
    expect(moverColuna(["nome", "cargo"], 0, -1)).toEqual(["nome", "cargo"])
    expect(moverColuna(["nome", "cargo"], 1, 1)).toEqual(["nome", "cargo"])
    expect(colunasNaOrdemDaLista(["cargo", "cpf", "nome"])).toEqual(["nome", "cpf", "cargo"])
    // Caixas chegam na ordem da lista; vale a ordem escolhida e a nova (whatsapp) vai para o fim; a desmarcada (lotacao) sai.
    expect(pedidoDeColunas(["nome", "whatsapp", "cargo"], undefined, "cargo,lotacao,nome")).toBe("cargo,nome,whatsapp")
    expect(pedidoDeColunas([], "cargo", "nome,cargo")).toBe("cargo")
  })

  test("ASO, endereço, treinamentos e conta bancária: colunas, filtros e categorias", () => {
    const ana = pessoa({
      nome: "Ana",
      aso: { data: "2025-12-01", tipo: "Periódico", vencimento: "2026-12-31" },
      endereco: { logradouro: "Rua A", numero: "10", complemento: null, bairro: "Centro", cidade: "Macaé", estado: "RJ", cep: "27900-000" },
      treinamentos: [{ nome: "NR-05", termino: "2026-03-10" }, { nome: "Compras", termino: null }],
      contaBancaria: { banco: "Banco do Brasil" },
    })
    const bia = pessoa({ nome: "Bia", aso: { data: "2024-01-01", tipo: "Periódico", vencimento: "2026-01-01" } })
    const caio = pessoa({ nome: "Caio" })
    const duda = pessoa({ nome: "Duda", aso: { data: "2026-06-01", tipo: "Admissional", vencimento: "2028-06-01" } })
    const saiu = pessoa({ nome: "Eva", demissao: "2025-01-01" })
    expect(situacaoAso(ana, HOJE)).toEqual({ chave: "vence", texto: "Vence em 22 dias" })
    expect(situacaoAso(bia, HOJE)?.chave).toBe("vencido")
    expect(situacaoAso(caio, HOJE)).toEqual({ chave: "sem", texto: "Sem ASO" })
    expect(situacaoAso(duda, HOJE)?.chave).toBe("emDia")
    expect(situacaoAso(saiu, HOJE)).toBeNull()
    expect(valorDaColuna(ana, "asoUltimo", HOJE)).toBe("01/12/2025 · Periódico")
    expect(valorDaColuna(ana, "cidade", HOJE)).toBe("Macaé/RJ")
    expect(valorDaColuna(ana, "endereco", HOJE)).toBe("Rua A, 10 — Centro — Macaé/RJ — CEP 27900-000")
    expect(valorDaColuna(ana, "treinamentos", HOJE)).toBe("NR-05 (10/03/2026); Compras")
    expect(valorDaColuna(ana, "contaBancaria", HOJE)).toBe("Sim · Banco do Brasil")
    expect(valorDaColuna(caio, "contaBancaria", HOJE)).toBe("Não")
    expect(valorPlanilha(ana, "asoVencimento", HOJE)).toEqual({ data: "2026-12-31" })
    const l = [ana, bia, caio, duda, saiu]
    const nomes = (f: Record<string, string>) => filtrarFuncionarios(l, f, HOJE).map((x) => x.nome)
    expect(nomes({ aso: "atencao" })).toEqual(["Ana", "Bia", "Caio"])
    expect(nomes({ aso: "sem" })).toEqual(["Caio"])
    expect(nomes({ cidade: "Macaé" })).toEqual(["Ana"])
    expect(nomes({ cidade: SEM_VALOR })).toEqual(["Bia", "Caio", "Duda"])
    expect(nomes({ busca: "centro" })).toEqual(["Ana"])
    // Sem ASO primeiro, depois vencido, vencendo e em dia.
    expect(nomes({ ordem: "asoSituacao" })).toEqual(["Caio", "Bia", "Ana", "Duda"])
    expect(categoriasNovas(["nome", "asoSituacao"])).toEqual(["identificacao", "saude"])
    expect(categoriasNovas(["nome", "contaBancaria"])).toEqual(["identificacao", "financeiro"])
    expect(descreverRecorte({ aso: "atencao", cidade: "Macaé" }, HOJE)).toEqual([
      "Ativos",
      "Cidade: Macaé",
      "ASO: precisa de atenção (vencido, vencendo ou sem ASO)",
    ])
  })

  test("contato de emergência: coluna, filtro com/sem e recorte", () => {
    const ana = pessoa({ nome: "Ana", contatosEmergencia: [{ nome: "João Lima", vinculo: "Cônjuge ou companheiro(a)", telefone: "22999990000" }] })
    const bia = pessoa({ nome: "Bia" })
    expect(valorDaColuna(ana, "contatoEmergencia", HOJE)).toBe("João Lima (Cônjuge ou companheiro(a)) (22) 99999-0000")
    expect(valorDaColuna(bia, "contatoEmergencia", HOJE)).toBe("")
    const nomes = (f: Record<string, string>) => filtrarFuncionarios([ana, bia], f, HOJE).map((x) => x.nome)
    expect(nomes({ emergencia: "com" })).toEqual(["Ana"])
    expect(nomes({ emergencia: "sem" })).toEqual(["Bia"])
    expect(descreverRecorte({ emergencia: "sem" }, HOJE)).toEqual(["Ativos", "Sem contato de emergência"])
  })
})
