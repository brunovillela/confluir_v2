import { expect, test } from "playwright/test"

import { filiadoDaCat, normalizarNome } from "@/lib/cat-filiado"

// CPFs fictícios com dígito verificador válido (gerados para teste).
const CPF_A = "52998224725"
const CPF_B = "11144477735"

const ana = { id: "a", cpf: CPF_A, nome: "Ana Maria Exemplo", nascimento: "1980-05-02" }
const anaSemCpf = { id: "a2", cpf: null, nome: "ANA MARIA EXEMPLO", nascimento: "1980-05-02" }
const bia = { id: "b", cpf: null, nome: "Beatriz Fictícia", nascimento: "1975-01-10" }

test.describe("ligação CAT → filiado", () => {
  test("nome normalizado ignora acento, caixa e pontuação", () => {
    expect(normalizarNome("  José  d'Ávila-Souza ")).toBe("JOSE D AVILA SOUZA")
  })

  test("CPF igual a um único cadastro liga pelo CPF", () => {
    expect(filiadoDaCat({ cpf: "529.982.247-25", nome: "Outro Nome", nascimento: null }, [ana, bia])).toEqual({
      filiadoId: "a",
      criterio: "cpf",
    })
  })

  test("sem CPF, nome completo e nascimento iguais a um único cadastro", () => {
    expect(filiadoDaCat({ cpf: null, nome: "Beatriz Ficticia", nascimento: "1975-01-10T00:00:00" }, [ana, bia])).toEqual({
      filiadoId: "b",
      criterio: "nome_nascimento",
    })
  })

  test("dois candidatos com o mesmo nome e nascimento: não liga", () => {
    expect(filiadoDaCat({ cpf: null, nome: "Ana Maria Exemplo", nascimento: "1980-05-02" }, [ana, anaSemCpf])).toBeNull()
  })

  test("só o nome igual (nascimento diferente ou vazio): não liga", () => {
    expect(filiadoDaCat({ cpf: null, nome: "Beatriz Fictícia", nascimento: "1975-01-11" }, [bia])).toBeNull()
    expect(filiadoDaCat({ cpf: null, nome: "Beatriz Fictícia", nascimento: null }, [bia])).toBeNull()
  })

  test("nome e nascimento iguais, mas CPFs válidos diferentes: são pessoas distintas", () => {
    expect(filiadoDaCat({ cpf: CPF_B, nome: "Ana Maria Exemplo", nascimento: "1980-05-02" }, [ana])).toBeNull()
  })

  test("CPF da CAT sem cadastro cai para nome + nascimento", () => {
    expect(filiadoDaCat({ cpf: CPF_B, nome: "Beatriz Fictícia", nascimento: "1975-01-10" }, [bia])).toEqual({
      filiadoId: "b",
      criterio: "nome_nascimento",
    })
  })
})
