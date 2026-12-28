import { expect, test } from "playwright/test"

import { situacaoPelasTarefas } from "../../src/lib/nucleo-constantes"

const t = (total: number, concluidas = 0, emAndamento = 0) => ({ total, concluidas, emAndamento })

test("a situação da demanda segue as tarefas", () => {
  expect(situacaoPelasTarefas(t(0))).toBe("A fazer")
  expect(situacaoPelasTarefas(t(3))).toBe("A fazer")
  expect(situacaoPelasTarefas(t(3, 0, 1))).toBe("Fazendo")
  expect(situacaoPelasTarefas(t(3, 1))).toBe("Fazendo")
  expect(situacaoPelasTarefas(t(3, 2, 1))).toBe("Fazendo")
  expect(situacaoPelasTarefas(t(3, 3))).toBe("Feito")
})

test("demanda do portal: só fica Feito com a solicitação concluída", () => {
  expect(situacaoPelasTarefas(t(0), "aberta")).toBeNull()
  expect(situacaoPelasTarefas(t(2), "aberta")).toBe("A fazer")
  expect(situacaoPelasTarefas(t(2, 2), "aberta")).toBe("Fazendo")
  expect(situacaoPelasTarefas(t(2), "respondida")).toBe("Fazendo")
  expect(situacaoPelasTarefas(t(2, 1), "concluida")).toBe("Feito")
})
