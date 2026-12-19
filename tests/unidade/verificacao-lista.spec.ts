import { readFileSync } from "node:fs"
import path from "node:path"

import { expect, test } from "playwright/test"

import { tabelasDoc, textoDeDocumento, textoRtf, tipoDeDocumento } from "@/lib/texto-documento"
import {
  type CadastroBase,
  casarLinhas,
  cpfDaLista,
  padronizarPessoa,
  situacaoDaCondicao,
  situacaoDaLinha,
  ehProvavel,
} from "@/lib/verificacao-lista"

/** Verificar filiação por lista (19/12/2026): leitura de documentos e conferência com os cadastros. Dados fictícios. */

const CPF_A = "11144477735"
const CPF_B = "52998224725"

const cad = (c: Partial<CadastroBase> & { id: string }): CadastroBase => ({
  cpf: null,
  nome: null,
  nascimento: null,
  condicao: "Ativo",
  criadoEm: "2026-01-01",
  ...c,
})

const linha = (n: number, p: Parameters<typeof padronizarPessoa>[0]) => padronizarPessoa(p, n)!

test.describe("padronização", () => {
  test("CPF com máscara, sem o zero da planilha ou inválido", () => {
    expect(cpfDaLista("111.444.777-35")).toBe(CPF_A)
    expect(cpfDaLista("123")).toBeNull()
    expect(cpfDaLista("111.444.777-00")).toBeNull()
    const l = linha(1, { nome: "  Fulano   Teste ", cpf: "111.444.777-00", nascimento: "05/03/1980" })
    expect(l.nome).toBe("Fulano Teste")
    expect(l.cpf).toBeNull()
    expect(l.cpfLido).toBe("111.444.777-00")
    expect(l.nascimento).toBe("1980-03-05")
  })

  test("linha sem nome, CPF nem matrícula fica de fora", () => {
    expect(padronizarPessoa({ nome: " ", cpf: "", matricula: "" }, 1)).toBeNull()
  })
})

test.describe("casarLinhas", () => {
  const cadastros = [
    cad({ id: "a", cpf: "111.444.777-35", nome: "João da Silva Teste", condicao: "Ativo" }),
    cad({ id: "a-velho", cpf: CPF_A, nome: "João da Silva Teste", condicao: "Inativo", criadoEm: "2030-01-01" }),
    cad({ id: "b", cpf: CPF_B, nome: "Maria Conceição Ficta", condicao: "Inativo", nascimento: "1975-02-10" }),
    cad({ id: "c1", nome: "Pedro Homônimo", nascimento: "1980-01-01" }),
    cad({ id: "c2", nome: "Pedro Homônimo", nascimento: "1990-01-01" }),
    cad({ id: "d", nome: "Ana Única Ficta", cpf: "39053344705" }),
  ]
  const matriculas = [
    { filiadoId: "b", matricula: "000456" },
    { filiadoId: "a", matricula: "999" },
    { filiadoId: "d", matricula: "999" },
  ]

  test("CPF primeiro, preferindo o cadastro Ativo", () => {
    const [r] = casarLinhas([linha(1, { nome: "Outro Nome", cpf: CPF_A })], cadastros, matriculas)
    expect(r).toMatchObject({ filiadoId: "a", via: "cpf" })
  })

  test("matrícula sem zeros à esquerda, só com nome compatível e pessoa única", () => {
    const [ok, outroNome, ambigua] = casarLinhas(
      [
        linha(1, { nome: "Maria Conceicao Ficta", matricula: "456" }),
        linha(2, { nome: "Carlos Diferente", matricula: "456" }),
        linha(3, { nome: "Ana Única Ficta", matricula: "999" }),
      ],
      cadastros,
      matriculas
    )
    expect(ok).toMatchObject({ filiadoId: "b", via: "matricula" })
    expect(outroNome.filiadoId).toBeNull()
    // Matrícula de duas pessoas não decide; cai no nome único.
    expect(ambigua).toMatchObject({ filiadoId: "d", via: "nome" })
  })

  test("nome com nascimento separa homônimos; sem nascimento, fica sem decisão", () => {
    const [comData, semData, dataOutra] = casarLinhas(
      [
        linha(1, { nome: "PEDRO HOMONIMO", nascimento: "1990-01-01" }),
        linha(2, { nome: "Pedro Homônimo" }),
        linha(3, { nome: "Pedro Homônimo", nascimento: "2000-01-01" }),
      ],
      cadastros,
      matriculas
    )
    expect(comData).toMatchObject({ filiadoId: "c2", via: "nome_nascimento" })
    expect(semData).toMatchObject({ filiadoId: null, via: null, homonimos: 2 })
    expect(situacaoDaLinha(semData, undefined)).toBe("homonimos")
    expect(dataOutra.filiadoId).toBeNull()
    expect(situacaoDaLinha(dataOutra, undefined)).toBe("nao_encontrado")
  })

  test("achado só pelo nome é provável; CPF diferente do cadastro é marcado", () => {
    const [soNome, cpfOutro] = casarLinhas(
      [linha(1, { nome: "Ana Única Ficta" }), linha(2, { nome: "Ana Única Ficta", cpf: "15350946056" })],
      cadastros,
      []
    )
    expect(soNome).toMatchObject({ filiadoId: "d", via: "nome" })
    expect(ehProvavel(soNome)).toBe(true)
    expect(cpfOutro).toMatchObject({ filiadoId: "d", cpfDivergente: true })
    expect(cpfOutro.repeteLinha).toBe(1)
  })

  test("CPF fora do padrão casa se for igual ao do cadastro", () => {
    const [r] = casarLinhas([linha(1, { nome: "Fulano", cpf: "444.555.666-04" })], [cad({ id: "x", cpf: "44455566604", nome: "Outro" })], [])
    expect(r).toMatchObject({ filiadoId: "x", via: "cpf", cpf: null, cpfLido: "444.555.666-04" })
  })

  test("não encontrado e repetição na lista", () => {
    const r = casarLinhas([linha(1, { cpf: CPF_B }), linha(2, { nome: "Ninguém Assim" }), linha(3, { cpf: CPF_B })], cadastros, [])
    expect(r.map((l) => l.filiadoId)).toEqual(["b", null, "b"])
    expect(r[2].repeteLinha).toBe(1)
  })
})

test.describe("situação", () => {
  test("pela condição do cadastro", () => {
    expect(situacaoDaCondicao("Ativo")).toBe("filiado")
    expect(situacaoDaCondicao("Filiação aguarda fonte")).toBe("em_filiacao")
    expect(situacaoDaCondicao("Aguarda ficha assinada")).toBe("em_filiacao")
    expect(situacaoDaCondicao("Em processo de filiação coletiva")).toBe("em_filiacao")
    expect(situacaoDaCondicao("Desfiliação aguarda fonte")).toBe("em_desfiliacao")
    expect(situacaoDaCondicao("Inativo")).toBe("sem_filiacao")
    expect(situacaoDaCondicao("Falecido")).toBe("sem_filiacao")
    expect(situacaoDaCondicao(null)).toBe("sem_filiacao")
  })

  test("cadastro que sumiu depois conta como não encontrado", () => {
    const [l] = casarLinhas([linha(1, { cpf: CPF_B })], [cad({ id: "b", cpf: CPF_B })], [])
    expect(situacaoDaLinha(l, undefined)).toBe("nao_encontrado")
    expect(situacaoDaLinha(l, "Ativo")).toBe("filiado")
  })
})

test.describe("documentos de editor", () => {
  const pasta = path.join(__dirname, "fixtures", "listas")
  const esperado = [
    "Nome ; CPF ; Matrícula",
    "João da Silva Teste ; 111.444.777-35 ; 00123",
    "Maria Conceição Ficta ; 529.982.247-25 ; 456",
  ]
  for (const ext of ["docx", "doc", "odt", "rtf"]) {
    test(`.${ext}: tabela vira uma linha por pessoa`, () => {
      const nome = `lista.${ext}`
      const tipo = tipoDeDocumento(nome)
      expect(tipo).toBe(ext)
      const texto = textoDeDocumento(new Uint8Array(readFileSync(path.join(pasta, nome))), tipo!)
      for (const l of esperado) expect(texto).toContain(l)
      expect(texto).toContain("Lista de presença — Assembleia fictícia")
    })
  }

  test(".doc: célula vazia não parte a linha", () => {
    const texto = textoDeDocumento(new Uint8Array(readFileSync(path.join(pasta, "celula-vazia.doc"))), "doc")
    expect(texto.split("\n")).toEqual([
      "Nome ; CPF ; Matrícula",
      "Ana Teste ; ; 123",
      "Bia Teste ; 529.982.247-25",
      "Caio Teste ; 111.444.777-35 ; 9",
    ])
  })

  test(".doc sem colunas que fechem volta à regra simples", () => {
    expect(tabelasDoc("Antes\rA\u0007B\u0007\u0007C\u0007D\u0007\u0007\rDepois")).toBe("Antes\rA ; B\nC ; D\n\rDepois")
  })

  test("RTF: \\u com caractere alternativo e grupos de destino", () => {
    const rtf = "{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}{\\*\\generator Teste;}\\pard Jos\\u233\\'e9 Teste\\cell 123\\cell\\row\n\\par Fim}"
    expect(textoRtf(rtf)).toBe("José Teste ; 123\nFim")
  })

  test("tipo pelo nome ou pelo tipo do navegador", () => {
    expect(tipoDeDocumento("x.DOCX")).toBe("docx")
    expect(tipoDeDocumento("semnome", "application/msword")).toBe("doc")
    expect(tipoDeDocumento("planilha.xlsx")).toBeNull()
  })
})
