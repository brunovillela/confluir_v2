import { expect, test } from "playwright/test"

import { assembleiaEditavel, conferirResultadoReuniao } from "../../src/lib/assembleias-constantes"

const pergunta = (votos: number[], texto = "Aprova a proposta?") => ({
  id: "p",
  pergunta: texto,
  opcoes: votos.map((v) => ({ votos: v })),
})

test("reunião: soma igual aos presentes passa sem aviso", () => {
  const r = conferirResultadoReuniao({ presentes: 30, perguntas: [pergunta([20, 10])] })
  expect(r.erros).toEqual([])
  expect(r.avisos).toEqual([])
})

test("reunião: soma acima dos presentes é erro", () => {
  const r = conferirResultadoReuniao({ presentes: 25, perguntas: [pergunta([20, 10])] })
  expect(r.erros).toHaveLength(1)
  expect(r.erros[0]).toContain("passa dos presentes")
})

test("reunião: soma abaixo dos presentes só avisa quem não votou", () => {
  const r = conferirResultadoReuniao({ presentes: 32, perguntas: [pergunta([20, 10])] })
  expect(r.erros).toEqual([])
  expect(r.avisos[0]).toContain("2 presentes não votaram")
})

test("reunião: sem presentes informados é erro", () => {
  expect(conferirResultadoReuniao({ presentes: null, perguntas: [pergunta([1])] }).erros).toHaveLength(1)
})

test("reunião: voto negativo ou não inteiro é erro", () => {
  expect(conferirResultadoReuniao({ presentes: 10, perguntas: [pergunta([-1, 2])] }).erros).toHaveLength(1)
  expect(conferirResultadoReuniao({ presentes: 10, perguntas: [pergunta([Number.NaN])] }).erros).toHaveLength(1)
})

test("edição: online e urna travam ao começar; reunião só ao encerrar a apuração", () => {
  expect(assembleiaEditavel({ modalidade: "online", situacao: "antes", apuracaoEncerrada: false })).toBe(true)
  expect(assembleiaEditavel({ modalidade: "online", situacao: "aberta", apuracaoEncerrada: false })).toBe(false)
  expect(assembleiaEditavel({ modalidade: "urna", situacao: "encerrada", apuracaoEncerrada: false })).toBe(false)
  expect(assembleiaEditavel({ modalidade: "reuniao", situacao: "encerrada", apuracaoEncerrada: false })).toBe(true)
  expect(assembleiaEditavel({ modalidade: "reuniao", situacao: "encerrada", apuracaoEncerrada: true })).toBe(false)
})
