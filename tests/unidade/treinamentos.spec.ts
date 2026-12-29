import { expect, test } from "playwright/test"

import { impedimentosDoEnvio, partesDoTipo } from "../../src/lib/documentos-constantes"
import { especificacaoIgual, textosDaEspecificacao, type DadosDoTreinamento } from "../../src/lib/documentos-especificacao"
import { vencidosRenovados } from "../../src/lib/treinamentos"

const registro = (id: string, validoAte: string | null, vencido: boolean, chave = "ana:nr5") => ({ id, chave, validoAte, vencido })

test.describe("reciclagem", () => {
  test("vencido com outro em dia deixa de contar", () => {
    expect([...vencidosRenovados([registro("a", "2025-01-01", true), registro("b", "2027-01-01", false)])]).toEqual(["a"])
  })
  test("dois vencidos: só o mais recente conta como vencido", () => {
    expect([...vencidosRenovados([registro("a", "2025-06-01", true), registro("b", "2024-06-01", true)])]).toEqual(["b"])
  })
  test("cada pessoa e cada treinamento é um caso", () => {
    expect(vencidosRenovados([registro("a", "2025-01-01", true), registro("b", "2027-01-01", false, "bia:nr5"), registro("c", null, false, "ana:nr10")]).size).toBe(0)
  })
})

const treinamento: DadosDoTreinamento = {
  treinamento: "Primeiros socorros",
  carga_horaria: 8,
  vencimento_meses: 12,
  publico_alvo: "Brigadistas",
  objetivos: "Agir em emergências",
  conteudo: "- Avaliação da cena\n- Curativos",
  metodologia: "Presencial",
  avaliacao: "Prova prática",
}

test.describe("especificação de treinamento", () => {
  test("cada texto tem a sua parte no tipo especificação", () => {
    for (const t of textosDaEspecificacao(treinamento)) expect(partesDoTipo("especificacao_treinamento").map((p) => p.chave)).toContain(t.chave)
  })
  test("dado que falta no cadastro impede o envio", () => {
    const textos = textosDaEspecificacao({ ...treinamento, metodologia: " ", carga_horaria: null })
    const partes = textos.map((t) => ({ chave: t.chave, titulo: t.chave, texto: t.texto, omitida: false }))
    const faltas = impedimentosDoEnvio({ codigo: "X", departamentos: ["d"], partes })
    expect(faltas.filter((f) => /identificacao|metodologia/.test(f)).length).toBe(2)
  })
  test("compara com o cadastro", () => {
    const partes = textosDaEspecificacao(treinamento).map((t) => ({ ...t, omitida: false }))
    expect(especificacaoIgual({ titulo: "Primeiros socorros", partes }, treinamento)).toBe(true)
    expect(especificacaoIgual({ titulo: "Primeiros socorros", partes }, { ...treinamento, vencimento_meses: 24 })).toBe(false)
    expect(especificacaoIgual({ titulo: "Outro nome", partes }, treinamento)).toBe(false)
    // Parte que as regras da entidade não usam não acusa diferença.
    expect(especificacaoIgual({ titulo: "Primeiros socorros", partes: partes.slice(1) }, treinamento)).toBe(true)
  })
})
