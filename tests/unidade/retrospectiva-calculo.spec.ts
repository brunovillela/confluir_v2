import { readFileSync } from "node:fs"

import { expect, test } from "playwright/test"

import {
  abaixoDoPiso,
  calcularRetrospectiva,
  escolherPerfil,
  filtrarDoAno,
  inicioDaSemana,
  marcoDaSemana,
  type Acao,
} from "../../src/lib/retrospectiva/calculo"
import { FONTES, METRICAS, PERFIS, REGRAS, type FonteId } from "../../src/lib/retrospectiva/config"
import { PERFIL_TEXTO, PRIMEIRA_ACAO, ROTULO_ENTIDADE, ROTULO_METRICA, ROTULO_MODULO } from "../../src/lib/retrospectiva/textos"

/** n ações da pessoa, espalhadas por `meses` meses (dia 10 de cada). */
function acoes(usuarioId: string, fonte: FonteId, n: number, meses = 4): Acao[] {
  return Array.from({ length: n }, (_, i) => ({
    usuarioId,
    fonte,
    dia: `2026-${String((i % meses) + 1).padStart(2, "0")}-10`,
    filiadoId: `f${i}`,
  }))
}

test("semana começa na segunda-feira", () => {
  expect(inicioDaSemana("2026-12-19")).toBe("2026-12-14") // sábado
  expect(inicioDaSemana("2026-12-14")).toBe("2026-12-14") // segunda
  expect(inicioDaSemana("2026-12-20")).toBe("2026-12-14") // domingo
  expect(inicioDaSemana("2026-01-01")).toBe("2025-12-29")
})

test("ações fora do ano ou depois do dia do cálculo não contam", () => {
  const lista: Acao[] = [
    { usuarioId: "a", dia: "2025-12-31", fonte: "oficios" },
    { usuarioId: "a", dia: "2026-06-01", fonte: "oficios" },
    { usuarioId: "a", dia: "2026-12-23", fonte: "oficios" },
    { usuarioId: "a", dia: "2026-06-01T10:00", fonte: "oficios" },
  ]
  expect(filtrarDoAno(lista, 2026, "2026-12-19").map((a) => a.dia)).toEqual(["2026-06-01"])
})

test("piso: ações e meses mínimos, sem contar diárias e viagens", () => {
  expect(abaixoDoPiso(acoes("a", "compras", REGRAS.piso.acoes, REGRAS.piso.meses))).toBe(false)
  expect(abaixoDoPiso(acoes("a", "compras", REGRAS.piso.acoes - 1, REGRAS.piso.meses))).toBe(true)
  expect(abaixoDoPiso(acoes("a", "compras", REGRAS.piso.acoes, REGRAS.piso.meses - 1))).toBe(true)
  expect(abaixoDoPiso(acoes("a", "diarias", 100, 12))).toBe(true)
})

test("perfil sai da proporção, não do volume", () => {
  // A entidade é quase toda Engrenagem; quem faz um terço de atendimento se destaca nele.
  const entidade = new Map([["engrenagem", 0.8], ["atendimento", 0.1], ["estrada", 0.1]] as const)
  expect(escolherPerfil(new Map([["engrenagem", 0.67], ["atendimento", 0.33]] as const), entidade)).toBe("linha_de_frente")
  // Igual à entidade: nada se destaca → Curinga.
  expect(escolherPerfil(new Map(entidade), entidade)).toBe("curinga")
})

test("o mesmo perfil com 10 ou 1.000 ações na mesma proporção", () => {
  const publico = [{ id: "a", nome: "A" }, { id: "b", nome: "B" }, { id: "c", nome: "C" }]
  const base = [...acoes("c", "compras", 300, 12), ...acoes("c", "saidas_veiculo", 300, 12)]
  const pouco = [...acoes("a", "oficios", 40, 6), ...acoes("a", "compras", 10, 6)]
  const muito = [...acoes("b", "oficios", 400, 6), ...acoes("b", "compras", 100, 6)]
  const r = calcularRetrospectiva({ ano: 2026, ate: "2026-12-31", acoes: [...base, ...pouco, ...muito], publico, marcos: [] })
  expect(r.get("a")!.perfil).toBe("voz_da_base")
  expect(r.get("b")!.perfil).toBe(r.get("a")!.perfil)
})

test("abaixo do piso: os próprios números e o perfil pela proporção, sem curiosidades nem marco", () => {
  const r = calcularRetrospectiva({
    ano: 2026,
    ate: "2026-12-31",
    acoes: [...acoes("a", "diarias", 8, 2), ...acoes("a", "viagens", 1, 1), ...acoes("b", "compras", 60, 6)],
    publico: [
      { id: "a", nome: "A" },
      { id: "b", nome: "B" },
    ],
    marcos: [{ titulo: "Greve", inicio: "2026-01-01", fim: "2026-12-31" }],
  }).get("a")!
  expect(r.abaixoDoPiso).toBe(true)
  expect(r.metricas.map((m) => m.id).sort()).toEqual(["diarias", "viagens"])
  expect(r.perfil).toBe("pe_na_estrada")
  expect(r.curiosidades).toEqual({ mesMaisIntenso: null, primeiraAcao: null, moduloMaisUsado: null })
  expect(r.marco).toBeNull()
  expect(r.entidade.every((e) => e.valor > 0)).toBe(true)
})

test("quem não tem nenhum registro no ano não recebe retrospectiva", () => {
  const r = calcularRetrospectiva({
    ano: 2026,
    ate: "2026-12-31",
    acoes: [...acoes("a", "compras", 1, 1), { usuarioId: "z", dia: "2025-12-31", fonte: "compras" }],
    publico: [
      { id: "a", nome: "A" },
      { id: "z", nome: "Z" },
    ],
    marcos: [],
  })
  expect([...r.keys()]).toEqual(["a"])
})

test("tempo de casa: anos completados no ano; admitido no ano = primeiro ano", () => {
  const publico = [
    { id: "a", nome: "A", admissao: "1998-08-10" },
    { id: "b", nome: "B", admissao: "2026-06-05" },
    { id: "c", nome: "C", admissao: null },
    { id: "d", nome: "D", admissao: "2027-01-02" },
  ]
  const lista = publico.flatMap((p) => acoes(p.id, "compras", 1, 1))
  const r = calcularRetrospectiva({ ano: 2026, ate: "2026-12-19", acoes: lista, publico, marcos: [] })
  expect(r.get("a")!.casa).toEqual({ anos: 28 })
  expect(r.get("b")!.casa).toEqual({ anos: 0 })
  expect(r.get("c")!.casa).toBeNull()
  expect(r.get("d")!.casa).toBeNull()
})

test("números da entidade contam todos os autores; trabalhadores são distintos", () => {
  const lista: Acao[] = [
    { usuarioId: null, dia: "2026-03-01", fonte: "atendimentos", filiadoId: "x" },
    { usuarioId: "diretor", dia: "2026-03-02", fonte: "atendimentos", filiadoId: "x" },
    { usuarioId: "a", dia: "2026-03-03", fonte: "atendimentos", filiadoId: "y" },
  ]
  const r = calcularRetrospectiva({ ano: 2026, ate: "2026-12-31", acoes: lista, publico: [{ id: "a", nome: "A" }], marcos: [] })
  expect(r.get("a")!.entidade.find((e) => e.id === "trabalhadores_atendidos")!.valor).toBe(2)
})

test("votos: total da entidade à parte, só no card 2 e fora quando zerado", () => {
  const base = { ano: 2026, ate: "2026-12-31", acoes: acoes("a", "compras", 5, 2), publico: [{ id: "a", nome: "A" }], marcos: [] }
  const com = calcularRetrospectiva({ ...base, agregados: { votos: 5639 } }).get("a")!
  expect(com.entidade.find((e) => e.id === "votos")?.valor).toBe(5639)
  expect(com.metricas.some((m) => (m.id as string) === "votos")).toBe(false)
  const sem = calcularRetrospectiva(base).get("a")!
  expect(sem.entidade.some((e) => e.id === "votos")).toBe(false)
  expect(sem.entidade.every((e) => e.valor > 0)).toBe(true)
})

test("card 5: marco da semana mais intensa; sem coincidência, omitido", () => {
  expect(marcoDaSemana("2026-03-09", [{ titulo: "Greve", inicio: "2026-03-14", fim: "2026-03-20" }])?.titulo).toBe("Greve")
  expect(marcoDaSemana("2026-03-09", [{ titulo: "Depois", inicio: "2026-03-16", fim: "2026-03-20" }])).toBeNull()
  const lista = [...acoes("a", "compras", 40, 4), ...Array.from({ length: 20 }, () => ({ usuarioId: "a", dia: "2026-07-08", fonte: "compras" as const }))]
  const publico = [{ id: "a", nome: "A" }]
  const com = calcularRetrospectiva({ ano: 2026, ate: "2026-12-31", acoes: lista, publico, marcos: [{ titulo: "Campanha salarial", inicio: "2026-07-01", fim: "2026-07-10" }] })
  expect(com.get("a")!.marco).toEqual({ titulo: "Campanha salarial", inicio: "2026-07-01", fim: "2026-07-10", semana: "2026-07-06" })
  const sem = calcularRetrospectiva({ ano: 2026, ate: "2026-12-31", acoes: lista, publico, marcos: [{ titulo: "Congresso", inicio: "2026-10-01", fim: "2026-10-03" }] })
  expect(sem.get("a")!.marco).toBeNull()
})

test("o resumo não guarda horário nem dado de outra pessoa", () => {
  const lista = [...acoes("a", "atendimentos", 40, 5), ...acoes("b", "compras", 40, 5)]
  const r = calcularRetrospectiva({ ano: 2026, ate: "2026-12-31", acoes: lista, publico: [{ id: "a", nome: "A" }, { id: "b", nome: "B" }], marcos: [] })
  const json = JSON.stringify(r.get("a"))
  expect(json).not.toMatch(/T\d{2}:\d{2}/)
  expect(json).not.toContain('"b"')
  expect(json).not.toMatch(/filiadoId|usuarioId/)
})

test("nenhuma fonte é sensível, de autoatendimento ou usa horário de uso", () => {
  const proibidas = /contracheque|aso|saude|cat$|oposicao|ponto|uso_painel|ferias|faltas|reembolsos_act|atestado/
  for (const [id, f] of Object.entries(FONTES)) {
    expect(f.tabela, id).not.toMatch(proibidas)
  }
  const fonte = readFileSync("src/lib/retrospectiva/calculo.ts", "utf8")
  expect(fonte).not.toMatch(/getHours|getUTCHours|toLocaleTimeString/)
})

test("todo perfil, métrica, módulo e fonte tem texto", () => {
  for (const p of PERFIS) expect(PERFIL_TEXTO[p].nome.length).toBeGreaterThan(0)
  for (const m of Object.keys(METRICAS)) expect(ROTULO_METRICA[m as keyof typeof ROTULO_METRICA]).toBeTruthy()
  for (const f of Object.values(FONTES)) expect(ROTULO_MODULO[f.modulo]).toBeTruthy()
  for (const f of Object.keys(FONTES)) expect(PRIMEIRA_ACAO[f as FonteId]).toBeTruthy()
  expect(Object.keys(ROTULO_ENTIDADE).length).toBeGreaterThan(0)
})
