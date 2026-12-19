import { expect, test } from "playwright/test"

import {
  etapaParaRetomar,
  hrefPendencia,
  pendenciasDaAssembleia,
  incompletoPeloResumo,
  limparOpcoes,
  pendenciasBasicasDaRodada,
  periodoQueCobre,
  sugerirNomeRodada,
  type ResumoRodadaGuiado,
} from "../../src/lib/votacao-guiado"

const completa: ResumoRodadaGuiado = {
  temFonte: true,
  inicio: "2026-12-15",
  termino: "2026-12-20",
  perguntas: [{ opcoes: 3 }],
  aptos: 0,
  assembleias: [{ modalidade: "reuniao", iniciada: true, temAta: true, resultadoLancado: true, apuracaoEncerrada: false }],
}

test("rodada só de reuniões, com tudo, não tem pendência (aptos não são exigidos)", () => {
  expect(pendenciasBasicasDaRodada(completa)).toEqual([])
  expect(etapaParaRetomar([])).toBe("revisao")
})

test("online sem aptos bloqueia, inclusive quando só declarado no assistente", () => {
  const p = pendenciasBasicasDaRodada({ ...completa, assembleias: [], tiposDeclarados: ["online"] })
  expect(p.map((x) => x.chave)).toEqual(["aptos", "assembleias"])
  expect(etapaParaRetomar(p)).toBe("aptos")
})

test("ordem de retomada: período, depois perguntas, depois a lista (opções faltando)", () => {
  expect(etapaParaRetomar(pendenciasBasicasDaRodada({ ...completa, termino: null, perguntas: [] }))).toBe("rodada-periodo")
  expect(etapaParaRetomar(pendenciasBasicasDaRodada({ ...completa, perguntas: [] }))).toBe("pergunta")
  expect(etapaParaRetomar(pendenciasBasicasDaRodada({ ...completa, perguntas: [{ opcoes: 1 }] }))).toBe("pergunta-mais")
})

test("reunião realizada sem resultado ou sem ata só pede atenção", () => {
  const p = pendenciasBasicasDaRodada({
    ...completa,
    assembleias: [{ modalidade: "reuniao", iniciada: true, temAta: false, resultadoLancado: false, apuracaoEncerrada: false }],
  })
  expect(p.map((x) => [x.chave, x.gravidade])).toEqual([
    ["reuniao-resultado", "atencao"],
    ["reuniao-ata", "atencao"],
  ])
  expect(etapaParaRetomar(p)).toBe("revisao")
})

test("resumo da lista: legado nunca é incompleto", () => {
  const base = { inicio: null, termino: null, perguntas: 0, aptos: 0, modalidades: [] }
  expect(incompletoPeloResumo(base)).toBe(true)
  expect(incompletoPeloResumo({ ...base, legado: true })).toBe(false)
})

test("opções: sem vazias nem repetidas", () => {
  expect(limparOpcoes(" Sim \n\nnão\nSIM\n  Não  \nAbstenção")).toEqual(["Sim", "não", "Abstenção"])
})

test("nome sugerido e período que cobre a assembleia", () => {
  expect(sugerirNomeRodada(0)).toBe("1ª rodada")
  expect(sugerirNomeRodada(2)).toBe("3ª rodada")
  const r = { inicio: "2026-12-15", termino: "2026-12-20" }
  expect(periodoQueCobre(r, { inicio: "2026-12-16", termino: "2026-12-16" })).toBeNull()
  expect(periodoQueCobre(r, { inicio: "2026-12-10", termino: null })).toEqual({ inicio: "2026-12-10", termino: "2026-12-20" })
  expect(periodoQueCobre(r, { inicio: "2026-12-19", termino: "2026-12-22" })).toEqual({ inicio: "2026-12-15", termino: "2026-12-22" })
})

test("tipo marcado sem assembleia avisa; Resolver da reunião abre a própria reunião", () => {
  const p = pendenciasBasicasDaRodada({
    ...completa,
    aptos: 10,
    tiposDeclarados: ["online", "reuniao"],
    assembleias: [{ id: "r1", modalidade: "reuniao", iniciada: true, temAta: false, resultadoLancado: true, apuracaoEncerrada: false }],
  })
  expect(p.map((x) => x.chave)).toEqual(["tipos-sem-assembleia", "reuniao-ata"])
  expect(p[0].texto).toContain("Online")
  expect(p[1]).toMatchObject({ etapa: "resultado", assembleiaId: "r1" })
})

// ── Onda 2: pendências completas ────────────────────────────────────────────

const base = { iniciada: false, temAta: true, resultadoLancado: true, apuracaoEncerrada: false }

test("sem período e sem assembleia: o período virá da primeira assembleia", () => {
  const p = pendenciasBasicasDaRodada({ ...completa, inicio: null, termino: null, assembleias: [] })
  expect(p.map((x) => x.chave)).toEqual(["assembleias"])
  const comAssembleia = pendenciasBasicasDaRodada({ ...completa, inicio: null, termino: null })
  expect(comAssembleia.map((x) => x.chave)).toContain("periodo")
})

test("assembleia sem data ou fora do período bloqueia, só quando as datas foram carregadas", () => {
  const p = pendenciasBasicasDaRodada({
    ...completa,
    assembleias: [
      { ...base, id: "a1", nome: "Portaria", modalidade: "reuniao", data_inicio: "2026-12-10", data_termino: "2026-12-10" },
      { ...base, id: "a2", nome: "Turno B", modalidade: "reuniao", data_inicio: null },
      { ...base, id: "a3", modalidade: "reuniao" },
    ],
  })
  const fora = p.find((x) => x.chave === "assembleia-fora-periodo")
  expect(fora).toMatchObject({ gravidade: "bloqueia", texto: 'A assembleia "Portaria" fica fora do período da rodada.', assembleiaIds: ["a1"] })
  expect(p.find((x) => x.chave === "assembleia-sem-data")?.assembleiaIds).toEqual(["a2"])
  // Na página da a1: a dela; a da a2 não; o que bloqueia a rodada toda, sim.
  const naA1 = pendenciasDaAssembleia([...p, { chave: "perguntas", gravidade: "bloqueia", texto: "", etapa: "pergunta" }], "a1")
  expect(naA1.map((x) => x.chave)).toEqual(["assembleia-fora-periodo", "perguntas"])
})

test("urnas: sem urna e sem mesário bloqueiam; sem os dados carregados, nada", () => {
  const urna = { ...base, id: "u1", nome: "Refinaria", modalidade: "urna" as const }
  const p = pendenciasBasicasDaRodada({ ...completa, assembleias: [{ ...urna, urnas: 0 }], mesariosAtivos: 0 })
  expect(p.filter((x) => x.gravidade === "bloqueia").map((x) => x.chave)).toEqual(["sem-urna", "sem-mesario"])
  expect(hrefPendencia(p.find((x) => x.chave === "sem-urna")!, "r1")).toBe("/painel/representacao/votacoes/assembleias/u1?aba=urnas")
  expect(pendenciasBasicasDaRodada({ ...completa, assembleias: [urna] })).toEqual([])
})

test("atenção: edital (só com online), repetidos, sala sem data, fechada e não apurada (fora reunião)", () => {
  const online = { ...base, id: "o1", nome: "Online", modalidade: "online" as const, encerrada: true, salaIncompleta: true }
  const p = pendenciasBasicasDaRodada({
    ...completa,
    aptos: 50,
    temEdital: false,
    aptosRepetidos: 3,
    assembleias: [online, { ...base, id: "r1", modalidade: "reuniao", encerrada: true }],
  })
  expect(p.map((x) => [x.chave, x.gravidade])).toEqual([
    ["edital", "atencao"],
    ["aptos-repetidos", "atencao"],
    ["sala-incompleta", "atencao"],
    ["nao-apurada", "atencao"],
  ])
  expect(hrefPendencia(p[0], "r9")).toBe("/painel/representacao/votacoes/rodadas/r9?aba=divulgacao")
  expect(hrefPendencia(p[3], "r9")).toBe("/painel/representacao/votacoes/assembleias/o1?aba=apuracao")
  // Só reunião: o edital não é cobrado.
  expect(pendenciasBasicasDaRodada({ ...completa, temEdital: false }).map((x) => x.chave)).toEqual([])
})

test("link do guiado leva a etapa e a assembleia", () => {
  expect(hrefPendencia({ chave: "x", gravidade: "atencao", texto: "", etapa: "resultado", assembleiaId: "a1" }, "r1")).toBe(
    "/painel/representacao/votacoes/guiado?rodada=r1&etapa=resultado&assembleia=a1"
  )
})
