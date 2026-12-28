import { expect, test } from "playwright/test"

import {
  estadoDoTermino,
  impedimentosDoEnvio,
  numeroRevisao,
  partesDoTipo,
  podeAbrirVersao,
  resolverAprovador,
  TIPOS_REDIGIDOS,
  valeDesde,
  type RegrasAprovacao,
} from "../../src/lib/documentos-constantes"

const HOJE = "2026-12-28"
const regras = (r: Partial<RegrasAprovacao> = {}): RegrasAprovacao => ({
  coordenadores: new Map([["adm", "carla"], ["fin", "fabio"], ["semcoord", null]]),
  maximoId: "maria",
  alternativoId: "bruno",
  substitutos: [],
  podeDecidir: new Set(["carla", "fabio", "maria", "bruno", "sonia"]),
  ...r,
})
const quem = (r: Parameters<typeof resolverAprovador>[0], g = regras()) => {
  const a = resolverAprovador(r, g, HOJE)
  return a.bloqueio !== undefined ? a.bloqueio : `${a.papel}:${a.decisores.join(",")}`
}

test.describe("quem aprova", () => {
  test("um departamento: o coordenador; mais de um: o cargo máximo", () => {
    expect(quem({ departamentos: ["adm"], autores: ["ana"] })).toBe("coordenador:carla")
    expect(quem({ departamentos: ["adm", "fin"], autores: ["ana"] })).toBe("maximo:maria")
  })
  test("sem coordenador, coordenador autor ou inativo: sobe", () => {
    expect(quem({ departamentos: ["semcoord"], autores: ["ana"] })).toBe("maximo:maria")
    expect(quem({ departamentos: ["adm"], autores: ["carla"] })).toBe("maximo:maria")
    expect(quem({ departamentos: ["adm"], autores: ["ana"] }, regras({ podeDecidir: new Set(["maria"]) }))).toBe("maximo:maria")
  })
  test("autor no último nível: decide o alternativo; sem ele, bloqueia", () => {
    expect(quem({ departamentos: ["adm", "fin"], autores: ["maria"] })).toBe("alternativo:bruno")
    expect(quem({ departamentos: ["adm", "fin"], autores: ["maria"] }, regras({ alternativoId: null }))).toContain("não há aprovador alternativo")
    expect(quem({ departamentos: ["adm", "fin"], autores: ["maria", "bruno"] })).toContain("não há aprovador alternativo")
    expect(quem({ departamentos: ["adm", "fin"], autores: ["ana"] }, regras({ maximoId: null }))).toContain("ainda não indicou")
  })
  test("abrangência que muda na revisão soma a antiga e a nova", () => {
    expect(quem({ departamentos: ["adm"], departamentosVigentes: ["fin"], autores: ["ana"] })).toBe("maximo:maria")
    expect(quem({ departamentos: ["adm"], departamentosVigentes: ["adm"], autores: ["ana"] })).toBe("coordenador:carla")
  })
  test("substituto só no período, e nunca o autor", () => {
    const s = (inicio: string, fim: string) => regras({ substitutos: [{ titularId: "carla", substitutoId: "sonia", inicio, fim }] })
    expect(quem({ departamentos: ["adm"], autores: ["ana"] }, s("2026-12-20", "2026-12-28"))).toBe("coordenador:carla,sonia")
    expect(quem({ departamentos: ["adm"], autores: ["ana"] }, s("2026-12-01", "2026-12-27"))).toBe("coordenador:carla")
    expect(quem({ departamentos: ["adm"], autores: ["sonia"] }, s("2026-12-20", "2027-01-10"))).toBe("coordenador:carla")
  })
})

test("o que impede o envio", () => {
  const p = (texto: string | null, omitida = false) => ({ chave: "x", titulo: "Objetivo", texto, omitida })
  const base = { codigo: "DOC-TESTE-1", departamentos: ["adm"] }
  expect(impedimentosDoEnvio({ ...base, partes: [p("Texto")] })).toEqual([])
  expect(impedimentosDoEnvio({ ...base, partes: [p("Texto"), p(null, true)] })).toEqual([])
  expect(impedimentosDoEnvio({ ...base, partes: [p("[b] [/b]")] })).toHaveLength(1)
  expect(impedimentosDoEnvio({ ...base, partes: [p("Prazo de [PREENCHER: dias] e [preencher: meta]")] })[0]).toContain("2 dados")
  expect(impedimentosDoEnvio({ codigo: " ", departamentos: [], partes: [p("a")] })).toHaveLength(2)
  expect(impedimentosDoEnvio({ ...base, partes: [p(null, true)] })).toHaveLength(1)
})

test("quem abre: restrito vale até para quem tem a área", () => {
  const doc = { restrito: false, situacao: "ativo", visivelPerfil: false, situacaoVersao: "vigente" }
  const ninguem = { temArea: false, autorizado: false, envolvido: false }
  expect(podeAbrirVersao(doc, ninguem)).toBe(false)
  expect(podeAbrirVersao({ ...doc, visivelPerfil: true }, ninguem)).toBe(true)
  expect(podeAbrirVersao({ ...doc, visivelPerfil: true, situacaoVersao: "substituida" }, ninguem)).toBe(false)
  expect(podeAbrirVersao({ ...doc, visivelPerfil: true, situacao: "arquivado" }, ninguem)).toBe(false)
  expect(podeAbrirVersao({ ...doc, restrito: true, visivelPerfil: true }, { ...ninguem, temArea: true })).toBe(false)
  expect(podeAbrirVersao({ ...doc, restrito: true }, { ...ninguem, autorizado: true })).toBe(true)
  expect(podeAbrirVersao({ ...doc, situacaoVersao: "em_aprovacao" }, { ...ninguem, envolvido: true })).toBe(true)
  expect(podeAbrirVersao({ ...doc, situacaoVersao: "substituida" }, { ...ninguem, temArea: true })).toBe(true)
})

test("partes: comuns em todos os tipos, sem chave repetida", () => {
  for (const t of [...TIPOS_REDIGIDOS, "especificacao_treinamento" as const]) {
    const chaves = partesDoTipo(t).map((p) => p.chave)
    expect(new Set(chaves).size).toBe(chaves.length)
    for (const c of ["objetivo", "abrangencia", "responsabilidades", "siglas", "referencias", "registros", "vigencia"]) expect(chaves).toContain(c)
  }
})

test("vale desde a data informada, ou desde que foi antecipada", () => {
  expect(valeDesde("2026-01-10", "2026-03-01T10:00:00Z", HOJE)).toBe("2026-01-10")
  expect(valeDesde("2027-01-10", "2026-12-28T10:00:00Z", HOJE)).toBe("2026-12-28T10:00:00Z")
  expect(valeDesde(null, null, HOJE)).toBeNull()
})

test("revisão e término", () => {
  expect(numeroRevisao(0)).toBe("00")
  expect(estadoDoTermino("2026-12-27", false, HOJE)).toBe("vencida")
  expect(estadoDoTermino("2027-02-26", false, HOJE)).toBe("a_vencer")
  expect(estadoDoTermino("2027-02-27", false, HOJE)).toBeNull()
  expect(estadoDoTermino("2020-01-01", true, HOJE)).toBeNull()
})
