import { expect, test } from "playwright/test"

test("linha do tempo: mudança de permissões vira 'deu' e 'tirou' com os rótulos do catálogo", async () => {
  const { descreverMudancaPermissoes } = await import("../../src/lib/gestao-linha-do-tempo")
  const { ROTULO_PERMISSAO } = await import("../../src/lib/permissoes-catalogo")
  const [a, b, c] = Object.keys(ROTULO_PERMISSAO)

  const m = descreverMudancaPermissoes("UPDATE", { [a]: true, [b]: false, updated_at: "x" }, { [a]: false, [b]: true, updated_at: "y" })
  expect(m.deu).toEqual([b])
  expect(m.tirou).toEqual([a])
  expect(m.texto).toBe(`Deu ${ROTULO_PERMISSAO[b]}; tirou ${ROTULO_PERMISSAO[a]}`)

  // Só mudou campo que não é permissão: nada a contar.
  const nada = descreverMudancaPermissoes("UPDATE", { [a]: true, updated_at: "x" }, { [a]: true, updated_at: "y" })
  expect(nada.deu).toEqual([])
  expect(nada.tirou).toEqual([])

  expect(descreverMudancaPermissoes("INSERT", null, { [c]: true }).texto).toBe(`Deu ${ROTULO_PERMISSAO[c]}`)
  expect(descreverMudancaPermissoes("INSERT", null, { usuario_id: "u" }).texto).toBe("Passou a ter acesso ao painel")
  expect(descreverMudancaPermissoes("DELETE", { [a]: true }, null).texto).toBe("Retirou todas as permissões")

  // Muitas: as quatro primeiras e "e mais N".
  const muitas = Object.fromEntries(Object.keys(ROTULO_PERMISSAO).slice(0, 6).map((k) => [k, true]))
  expect(descreverMudancaPermissoes("INSERT", null, muitas).texto).toMatch(/ e mais 2$/)
})

test("linha do tempo: avisos do e-mail, rótulos das ações e ordem", async () => {
  const { descreverAvisoEmail, rotuloAcaoGestao, ordenarLinhaDoTempo, diaBrasilia, areaLinhaDoTempo } = await import("../../src/lib/gestao-linha-do-tempo")
  expect(descreverAvisoEmail("teto:2026-11:100")).toBe("Aviso: os e-mails atingiram o teto mensal")
  expect(descreverAvisoEmail("teto:2026-11:80")).toMatch(/80%/)
  expect(descreverAvisoEmail("cota:abc:2026-11:100")).toMatch(/atingiu a cota/)
  expect(descreverAvisoEmail("falhas:2026-11-27T22")).toMatch(/falharam/)
  expect(rotuloAcaoGestao("email_conta")).toBe("Cadastrou a conta própria de e-mail")
  expect(rotuloAcaoGestao("chave_cadastrada")).toBe("Cadastrou a chave de IA")
  expect(rotuloAcaoGestao("desconhecida")).toBe("desconhecida")
  expect(areaLinhaDoTempo("email")).toBe("email")
  expect(areaLinhaDoTempo("xyz")).toBeNull()

  const item = (id: string, momento: string) => ({ id, momento, area: "ia" as const, titulo: id, detalhe: null, pessoa: null, automatico: false, link: null })
  const r = ordenarLinhaDoTempo([item("a", "2026-11-01T10:00:00.000Z"), item("b", "2026-11-03T10:00:00.000Z"), item("c", "2026-11-02T10:00:00.000Z")], 2)
  expect(r.map((i) => i.id)).toEqual(["b", "c"])
  // 02h UTC ainda é o dia anterior em Brasília.
  expect(diaBrasilia("2026-11-29T02:00:00.000Z")).toBe("2026-11-28")
})

test("projeção do mês: ritmo linear, dia do teto e nada nos dois primeiros dias", async () => {
  const { projetarMes, fraseProjecao, limitesDoMes } = await import("../../src/lib/gestao-projecao")
  // Novembro tem 30 dias; 16/11 00:00 em Brasília = metade do mês.
  const meio = new Date("2026-11-16T03:00:00.000Z")
  expect(limitesDoMes(meio).inicio.toISOString()).toBe("2026-11-01T03:00:00.000Z")
  expect(limitesDoMes(meio).fim.toISOString()).toBe("2026-12-01T03:00:00.000Z")

  const p = projetarMes(500, 800, meio)!
  expect(p.projecao).toBeCloseTo(1000, 6)
  expect(p.fracaoTeto).toBeCloseTo(1.25, 6)
  // 800 de 500 na metade: 0,8 × 30 dias = dia 24 à meia-noite.
  expect(p.diaDoTeto).toBe("2026-11-25")
  expect(fraseProjecao(p, (n) => String(Math.round(n)))).toBe("No ritmo atual, o mês fecha em cerca de 1000 (125% do teto) e chega ao teto por volta de 25/11.")

  // Ritmo abaixo do teto: sem dia do teto.
  const folga = projetarMes(100, 800, meio)!
  expect(folga.diaDoTeto).toBeNull()
  expect(fraseProjecao(folga, (n) => String(Math.round(n)))).toBe("No ritmo atual, o mês fecha em cerca de 200 (25% do teto).")

  // Já passou do teto: não há dia a prever.
  expect(projetarMes(900, 800, meio)!.diaDoTeto).toBeNull()
  // Sem teto: só a projeção.
  expect(projetarMes(500, null, meio)!.fracaoTeto).toBeNull()
  // Começo do mês ou nada usado: sem projeção.
  expect(projetarMes(50, 800, new Date("2026-11-02T12:00:00.000Z"))).toBeNull()
  expect(projetarMes(0, 800, meio)).toBeNull()
})
