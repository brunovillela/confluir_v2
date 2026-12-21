import { expect, test } from "playwright/test"

import { custeioVisivelPara, veTodosOsCusteios } from "../../src/lib/custeio-constantes"

// Dois níveis de acesso ao custeio (21/12/2026). A permissão do módulo é
// conferida antes (requirePermissao); aqui é só o recorte.
test.describe("custeio: ver todos × só os que cadastrou", () => {
  test("quem lança sem 'ver todos' vê só os próprios", () => {
    const p = { custeio_institucional_edicao: true }
    expect(veTodosOsCusteios(p)).toBe(false)
    expect(custeioVisivelPara(p, "u1", "u1")).toBe(true)
    expect(custeioVisivelPara(p, "u1", "u2")).toBe(false)
    expect(custeioVisivelPara(p, "u1", null)).toBe(false)
  })

  test("'ver os lançamentos de todos' vê qualquer custeio", () => {
    const p = { custeio_institucional_edicao: true, custeio_institucional_todos: true }
    expect(custeioVisivelPara(p, "u1", "u2")).toBe(true)
    expect(custeioVisivelPara(p, "u1", null)).toBe(true)
  })

  test("quem autoriza vê todos (senão não acharia o que espera por ele)", () => {
    expect(veTodosOsCusteios({ custeio_institucional_autorizacao: true })).toBe(true)
  })

  test("só consultar não dá 'ver todos'", () => {
    expect(veTodosOsCusteios({ custeio_institucional: true })).toBe(false)
    expect(veTodosOsCusteios(null)).toBe(false)
  })
})
