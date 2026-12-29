import { expect, test } from "playwright/test"

import { impedimentosDoEnvio, resolverAprovador, resolverAssinante, type RegrasAprovacao } from "../../src/lib/documentos-constantes"
import {
  aplicarEtapa,
  codigoNaCadeia,
  compararRegras,
  comNumero,
  conferirNaCadeia,
  documentoAtingido,
  exigeCiencia,
  faltasDasRegras,
  FORMULARIOS_PADRAO,
  gerarProcedimento,
  gestaoConfirmaNumero,
  identidadeDoProcedimento,
  lerRegras,
  partesPelasRegras,
  prefixoCodigo,
  REGRAS_PADRAO,
  somarPrazo,
  TIPOS_COM_SIGLA,
  type RegrasDocumentos,
} from "../../src/lib/documentos-regras"

// Entidade fictícia.
const deptos = [
  { id: "d1", nome: "Administração" },
  { id: "d2", nome: "Financeiro" },
]
const R = (r: Partial<RegrasDocumentos> = {}): RegrasDocumentos => ({
  ...REGRAS_PADRAO,
  siglasTipo: { politica: "PO", manual: "MA", procedimento: "PR", instrucao: "IT", formulario: "FO", especificacao_treinamento: "ET" },
  siglasDepartamento: { d1: "ADM", d2: "FIN" },
  siglaVarios: "GER",
  aprova: { umDepartamento: "coordenador", cargoMaximo: "Coordenação-Geral", autor: false },
  departamentoFormularios: "d1",
  ...r,
})
const form = (o: Record<string, string | string[]>) => {
  const f = new FormData()
  for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) f.append(k, x)
  return f
}
const codigo = (r: RegrasDocumentos, tipo: "politica" | "procedimento", ids: string[], n: number) => {
  const p = prefixoCodigo(r, tipo, ids)
  return p.erro !== undefined ? p.erro : `${comNumero(r, p.prefixo, n)} ${p.serie}`
}

test.describe("código", () => {
  test("formatos, sequências e mais de um departamento", () => {
    expect(codigo(R(), "procedimento", ["d1"], 4)).toBe("PR-ADM-004 tipo:procedimento|dep:d1")
    expect(codigo(R(), "politica", ["d1", "d2"], 1)).toBe("PO-GER-001 tipo:politica|dep:varios")
    const c = { ...REGRAS_PADRAO.codigo, formato: "tipo-numero" as const, separador: ".", digitos: 2, numeracao: "tipo" as const }
    expect(codigo(R({ codigo: c }), "politica", ["dx"], 7)).toBe("PO.07 tipo:politica")
  })
  test("departamento sem sigla é recusado com explicação", () => {
    expect(codigo(R(), "politica", ["novo"], 1)).toContain("ainda não tem sigla")
  })
  test("procedimento emitido fora continua a numeração", () => {
    expect(identidadeDoProcedimento(R())).toMatchObject({ codigo: "PR-GER-001", revisao: 0, motivo: null })
    expect(identidadeDoProcedimento(R({ primeiraRevisao: 1 })).revisao).toBe(1)
    expect(identidadeDoProcedimento(R({ externo: { codigo: "NOR-7", revisao: 3 } }))).toMatchObject({ codigo: "NOR-7", numero: null, revisao: 4 })
  })
})

test.describe("etapas", () => {
  test("sigla repetida ou inválida é recusada; vazia fica para a conferência", () => {
    expect(aplicarEtapa("departamentos", form({ sigla_d1: "adm", sigla_d2: "ADM" }), R(), deptos).erro).toContain("ADM")
    expect(aplicarEtapa("departamentos", form({ sigla_d1: "ação" }), R(), deptos).erro).toContain("Administração")
    const r = aplicarEtapa("departamentos", form({ sigla_d1: " adm " }), R(), deptos).regras!
    expect(r.siglasDepartamento).toEqual({ d1: "ADM" })
    expect(faltasDasRegras(r, deptos, { maximoId: "a", alternativoId: "b" }).map((f) => f.etapa)).toEqual(["departamentos", "departamentos"])
  })
  test("numeração por departamento exige o departamento no código", () => {
    const f = { formato: "tipo-numero", numeracao: "departamento", digitos: "3", separador: "-" }
    expect(aplicarEtapa("codigo", form(f), R(), deptos).erro).toContain("mesmo código")
    expect(aplicarEtapa("codigo", form({ ...f, numeracao: "tipo" }), R(), deptos).erro).toBeUndefined()
  })
  test("partes desmarcadas saem do tipo; nenhuma é recusado", () => {
    const todas = Object.fromEntries(TIPOS_COM_SIGLA.map((t) => [`partes_${t}`, partesPelasRegras(REGRAS_PADRAO, t).map((p) => p.chave)]))
    const r = aplicarEtapa("partes", form({ ...todas, partes_politica: ["objetivo", "diretrizes"] }), R(), deptos).regras!
    expect(partesPelasRegras(r, "politica").map((p) => p.chave)).toEqual(["objetivo", "diretrizes"])
    expect(r.partesOmitidas.manual).toBeUndefined()
    expect(aplicarEtapa("partes", form({ ...todas, partes_manual: [] }), R(), deptos).erro).toContain("Manual")
  })
  test("alternativo é outra pessoa; configuração completa não tem falta", () => {
    expect(faltasDasRegras(R(), deptos, { maximoId: "a", alternativoId: "a" })).toHaveLength(1)
    expect(faltasDasRegras(R(), deptos, { maximoId: "a", alternativoId: "b" })).toEqual([])
    expect(faltasDasRegras(lerRegras(null), deptos, { maximoId: null, alternativoId: null }).length).toBeGreaterThan(5)
  })
})

test.describe("procedimento gerado", () => {
  const gerar = (r: RegrasDocumentos) => gerarProcedimento(r, { entidade: "Sindicato Modelo", departamentos: deptos })

  test("cada parte travada tem texto e é gravada como foi gerada", () => {
    // O envio compara o texto gravado com o gerado: espaço sobrando pediria nova conferência para sempre.
    const travadas = gerar(R()).filter((p) => p.travada)
    expect(travadas.length).toBeGreaterThan(5)
    for (const p of travadas) {
      expect(p.texto, p.chave).not.toBe("")
      expect(p.texto, p.chave).toBe(p.texto.trim())
    }
  })
  test("sai completo, travado e pronto para enviar; só o complementar é livre", () => {
    const p = gerar(R())
    expect(p.filter((x) => !x.travada).map((x) => x.chave)).toEqual(["complementar"])
    expect(impedimentosDoEnvio({ codigo: "PR-GER-001", departamentos: ["d1"], partes: p })).toEqual([])
    const t = p.map((x) => x.texto).join("\n")
    for (const x of ["PR-ADM-004", "GER: mais de um departamento", "Coordenação-Geral", "90 dias", "24 meses"]) expect(t).toContain(x)
    expect(t).not.toMatch(/colaborador|undefined|null/i)
  })
  test("cada regra aparece no texto", () => {
    const base = gerar(R())
      .map((x) => x.texto)
      .join("\n")
    const muda = (r: Partial<RegrasDocumentos>) =>
      gerar(R(r))
        .map((x) => x.texto)
        .join("\n")
    for (const r of [
      { rodape: "Cópia impressa não é controlada" },
      { elabora: "departamento" as const },
      { primeiraRevisao: 1 as const },
      { assinatura: ["politica" as const] },
      { partesOmitidas: { politica: ["siglas"] } },
      { prazos: { aposMudancaDias: 1, periodicaMeses: 1 } },
      { aprova: { umDepartamento: "maximo" as const, cargoMaximo: "Presidência", autor: true } },
      { codigo: { ...REGRAS_PADRAO.codigo, confirma: "gestao" as const } },
    ])
      expect(muda(r)).not.toBe(base)
  })
  test("formulário padrão preenche todas as partes do tipo", () => {
    for (const f of FORMULARIOS_PADRAO)
      for (const p of partesPelasRegras(REGRAS_PADRAO, "formulario")) expect(f.textos[p.chave], p.chave).toBeTruthy()
  })
})

test.describe("quem a mudança atinge", () => {
  const docs = [
    { tipo: "politica", departamentos: ["d1"] },
    { tipo: "procedimento", departamentos: ["d2"] },
    { tipo: "procedimento", departamentos: ["d1", "d2"] },
  ]
  const quantos = (r: Partial<RegrasDocumentos>) => {
    const m = compararRegras(R(), R(r), deptos)
    return [m.length, docs.filter((d) => documentoAtingido(m, d)).length]
  }
  test("só os afetados", () => {
    expect(quantos({})).toEqual([0, 0])
    expect(quantos({ siglasDepartamento: { d1: "ADM", d2: "FI" } })).toEqual([1, 1])
    expect(quantos({ siglasDepartamento: { d1: "ADM", d2: "FIN", d3: "JUR" } })).toEqual([1, 0])
    expect(quantos({ siglaVarios: "INS" })).toEqual([1, 1])
    expect(quantos({ partesOmitidas: { procedimento: ["registros"] } })).toEqual([1, 2])
    expect(quantos({ rodape: "x" })).toEqual([1, 3])
    expect(quantos({ prazos: { aposMudancaDias: 30, periodicaMeses: 12 } })).toEqual([1, 0])
  })
  test("prazo em meses respeita o fim do mês", () => {
    expect(somarPrazo("2026-08-31", { meses: 6 })).toBe("2027-02-28")
    expect(somarPrazo("2026-12-28", { dias: 90 })).toBe("2027-03-28")
  })
})

test.describe("aprovação pelas regras", () => {
  const g = (x: Partial<RegrasAprovacao> = {}): RegrasAprovacao => ({
    coordenadores: new Map([["d1", "carla"]]),
    maximoId: "maria",
    alternativoId: "bruno",
    substitutos: [{ titularId: "maria", substitutoId: "sonia", inicio: "2026-12-01", fim: "2026-12-31" }],
    podeDecidir: new Set(["carla", "maria", "bruno", "sonia"]),
    ...x,
  })
  const quem = (r: Parameters<typeof resolverAprovador>[0], x = g()) => {
    const a = resolverAprovador(r, x, "2026-12-28")
    return a.bloqueio !== undefined ? a.bloqueio : `${a.papel}:${a.decisores.join(",")}`
  }
  test("norteador nunca fica na coordenação, mesmo com um departamento", () => {
    expect(quem({ departamentos: ["d1"], autores: ["ana"], norteador: true })).toBe("maximo:maria,sonia")
    expect(quem({ departamentos: ["d1"], autores: ["maria"], norteador: true })).toBe("alternativo:bruno")
  })
  test("regra da entidade: cargo máximo em tudo, ou autor aprovando", () => {
    expect(quem({ departamentos: ["d1"], autores: ["ana"] }, g({ umDepartamento: "maximo" }))).toBe("maximo:maria,sonia")
    expect(quem({ departamentos: ["d1"], autores: ["carla"] }, g({ autorAprova: true }))).toBe("coordenador:carla")
  })
  test("assina o cargo máximo ou o substituto", () => {
    expect(resolverAssinante(g(), "2026-12-28")).toEqual({ titularId: "maria", assinantes: ["maria", "sonia"] })
    expect(resolverAssinante(g(), "2027-01-02")?.assinantes).toEqual(["maria"])
    expect(resolverAssinante(g({ maximoId: null }), "2026-12-28")).toBeNull()
  })
})

test("a gestão confirma o número só com a regra em vigor e fora do procedimento norteador", () => {
  const gestao = { configId: "c2", regras: R({ codigo: { ...R().codigo, confirma: "gestao" } }) }
  const autor = { configId: "c2", regras: R({ codigo: { ...R().codigo, confirma: "autor" } }) }
  const rascunho = { configId: "c2", norteador: false }
  expect(gestaoConfirmaNumero(gestao, rascunho)).toBe(true)
  expect(gestaoConfirmaNumero(autor, rascunho)).toBe(false)
  expect(gestaoConfirmaNumero(null, rascunho)).toBe(false)
  expect(gestaoConfirmaNumero(gestao, { ...rascunho, configId: "c1" })).toBe(false)
  expect(gestaoConfirmaNumero(gestao, { ...rascunho, configId: null })).toBe(false)
  expect(gestaoConfirmaNumero(gestao, { ...rascunho, norteador: true })).toBe(false)
})

test.describe("revisão em cadeia", () => {
  const sigla = compararRegras(R(), R({ siglasDepartamento: { d1: "ADM", d2: "FI" } }), deptos)
  const rev = (mudancas = sigla, departamentos = ["d2"]) => ({ mudancas, departamentos, numero: 3 })
  test("só o documento atingido ganha revisão", () => {
    expect(conferirNaCadeia({ tipo: "politica", vigente: rev(), aberta: null })).toEqual({ atingido: true, devolver: false })
    expect(conferirNaCadeia({ tipo: "politica", vigente: rev(sigla, ["d1"]), aberta: null })).toEqual({ atingido: false, devolver: false })
    expect(conferirNaCadeia({ tipo: "politica", vigente: rev([]), aberta: null })).toEqual({ atingido: false, devolver: false })
  })
  test("em aprovação só volta se a mudança atinge o que foi enviado", () => {
    const vigente = rev()
    expect(conferirNaCadeia({ tipo: "politica", vigente, aberta: { ...rev([]), situacao: "em_aprovacao" } })).toEqual({ atingido: true, devolver: false })
    expect(conferirNaCadeia({ tipo: "politica", vigente, aberta: { ...rev(), situacao: "em_aprovacao" } })).toEqual({ atingido: true, devolver: true })
    expect(conferirNaCadeia({ tipo: "politica", vigente: null, aberta: { ...rev(), situacao: "aguardando_assinatura" } }).devolver).toBe(true)
    expect(conferirNaCadeia({ tipo: "politica", vigente: null, aberta: { ...rev(), situacao: "rascunho" } })).toEqual({ atingido: false, devolver: false })
  })
  test("o código muda, o número não; sem número ou sigla, uma pessoa define", () => {
    const antes = codigoNaCadeia(R(), "politica", ["d2"], 3)
    const depois = codigoNaCadeia(R({ siglasDepartamento: { d1: "ADM", d2: "FI" } }), "politica", ["d2"], 3)
    expect(antes).toBeTruthy()
    expect(depois).not.toBe(antes)
    expect(depois!.endsWith(antes!.slice(-3))).toBe(true)
    expect(codigoNaCadeia(R(), "politica", ["d2"], null)).toBeNull()
    expect(codigoNaCadeia(R(), "politica", ["sem-sigla"], 3)).toBeNull()
  })
})

test("a confirmação de leitura é opção da entidade e não atinge documentos", () => {
  expect(lerRegras({}).ciencia).toEqual({ tipos: [], quem: "departamentos", prazoDias: null })
  const r = R({ ciencia: { tipos: ["politica"], quem: "todos", prazoDias: null } })
  expect(exigeCiencia(r, { tipo: "politica", marcado: false })).toBe(true)
  expect(exigeCiencia(r, { tipo: "manual", marcado: false })).toBe(false)
  expect(exigeCiencia(r, { tipo: "manual", marcado: true })).toBe(true)
  const m = compararRegras(R(), r, deptos)
  expect(m).toHaveLength(1)
  expect(documentoAtingido(m, { tipo: "politica", departamentos: ["d1"] })).toBe(false)
  const d = new FormData()
  d.append("ciencia", "politica")
  d.append("ciencia", "invalido")
  d.set("ciencia_quem", "todos")
  d.set("departamento_formularios", "d1")
  expect(aplicarEtapa("assinatura", d, R(), deptos).regras?.ciencia).toEqual({ tipos: ["politica"], quem: "todos", prazoDias: null })
})
