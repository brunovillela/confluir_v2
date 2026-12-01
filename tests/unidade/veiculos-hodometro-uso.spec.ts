import { expect, test } from "playwright/test"

import { leitura, leiturasDaMovimentacao, maisRecente } from "@/lib/veiculos-hodometro"
import { anomaliasDoUso, type MovimentacaoParaAnomalia } from "@/lib/veiculos-uso-anomalias"
import { comParametro, enderecoDaLista, linkComVoltar, semAncora, voltarSeguro } from "@/lib/voltar-lista"

// ── Hodômetro atual = último registrado ─────────────────────────────────────

test("vale a leitura mais recente, mesmo menor que uma anterior", () => {
  const r = maisRecente([
    leitura("devolucao", 50_000, "2026-11-10T18:00:00-03:00"),
    leitura("abastecimento", 49_900, "2026-11-20T09:00:00-03:00"),
  ])
  expect(r?.km).toBe(49_900)
  expect(r?.fonte).toBe("abastecimento")
})

test("no mesmo dia: a hora mais tarde; sem hora, o km maior", () => {
  const manha = leitura("saida", 10_000, "2026-11-20T08:00:00-03:00")
  const tarde = leitura("devolucao", 10_120, "2026-11-20T17:30:00-03:00")
  expect(maisRecente([tarde, manha])?.km).toBe(10_120)
  const manutencao = leitura("manutencao", 10_050, null, "2026-11-20")
  expect(maisRecente([manutencao, tarde])?.km).toBe(10_120)
  expect(maisRecente([manutencao, manha])?.km).toBe(10_050)
})

test("hora de Brasília decide o dia (instante UTC perto da meia-noite)", () => {
  const l = leitura("checklist", 1000, "2026-11-21T01:30:00Z") // 22h30 do dia 20 em SP
  expect(l?.dia).toBe("2026-11-20")
  expect(l?.hora).toBe("22:30")
})

test("km vazio, zero ou inválido não é leitura", () => {
  expect(leitura("checklist", null, "2026-11-20T10:00:00Z")).toBeNull()
  expect(leitura("checklist", 0, "2026-11-20T10:00:00Z")).toBeNull()
  expect(leitura("checklist", "abc", "2026-11-20T10:00:00Z")).toBeNull()
  expect(maisRecente([])).toBeNull()
})

test("movimentação em aberto só tem a leitura da saída", () => {
  const aberta = leiturasDaMovimentacao({ hodometro_retirada: 500, data_retirada: "2026-11-01", hodometro_devolucao: null })
  expect(aberta.map((l) => l.fonte)).toEqual(["saida"])
  const fechada = leiturasDaMovimentacao({
    hodometro_retirada: 500,
    data_retirada: "2026-11-01",
    hodometro_devolucao: 620,
    data_devolucao: "2026-11-02",
  })
  expect(fechada.map((l) => l.km)).toEqual([500, 620])
})

// ── Anomalias do histórico de uso ───────────────────────────────────────────

const mov = (
  id: string,
  sai: [string, number | null],
  volta: [string | null, number | null],
  horas: [string | null, string | null] = [null, null]
): MovimentacaoParaAnomalia => ({
  id,
  data_retirada: sai[0],
  hodometro_retirada: sai[1],
  data_devolucao: volta[0],
  hodometro_devolucao: volta[1],
  retirada_em: horas[0],
  devolucao_em: horas[1],
})

test("histórico que fecha não tem anomalia", () => {
  const r = anomaliasDoUso([
    mov("c", ["2026-11-10", 1200], ["2026-11-11", 1300]),
    mov("b", ["2026-11-05", 1100], ["2026-11-06", 1200]),
    mov("a", ["2026-11-01", 1000], ["2026-11-02", 1100]),
  ])
  expect(r.size).toBe(0)
})

test("km da volta menor que o da saída", () => {
  const r = anomaliasDoUso([mov("a", ["2026-11-01", 1000], ["2026-11-02", 900])])
  expect(r.get("a")?.map((x) => x.tipo)).toEqual(["km_volta_menor"])
})

test("volta antes da saída: por data e, no mesmo dia, por hora", () => {
  const porData = anomaliasDoUso([mov("a", ["2026-11-05", 1000], ["2026-11-04", 1100])])
  expect(porData.get("a")?.map((x) => x.tipo)).toEqual(["volta_antes_saida"])
  const porHora = anomaliasDoUso([
    mov("a", ["2026-11-05", 1000], ["2026-11-05", 1100], ["2026-11-05T15:00:00-03:00", "2026-11-05T09:00:00-03:00"]),
  ])
  expect(porHora.get("a")?.map((x) => x.tipo)).toEqual(["volta_antes_saida"])
  const semHora = anomaliasDoUso([mov("a", ["2026-11-05", 1000], ["2026-11-05", 1100])])
  expect(semHora.size).toBe(0)
})

test("saída diferente da volta anterior: menor ou maior", () => {
  const r = anomaliasDoUso([
    mov("c", ["2026-11-10", 1500], ["2026-11-11", 1600]), // volta anterior 1300 → 200 a mais
    mov("b", ["2026-11-05", 1150], ["2026-11-06", 1300]), // volta anterior 1200 → 50 a menos
    mov("a", ["2026-11-01", 1000], ["2026-11-02", 1200]),
  ])
  expect(r.get("c")?.map((x) => x.tipo)).toEqual(["saida_maior_volta_anterior"])
  expect(r.get("b")?.map((x) => x.tipo)).toEqual(["saida_menor_volta_anterior"])
  expect(r.has("a")).toBe(false)
  expect(r.get("b")?.[0].texto).toContain("50 km a menos")
})

test("anterior em aberto (legado nunca fechado) é pulada até uma com volta", () => {
  const r = anomaliasDoUso([
    mov("c", ["2026-11-10", 1200], ["2026-11-11", 1300]),
    mov("b", ["2026-11-05", 1150], [null, null]),
    mov("a", ["2026-11-01", 1000], ["2026-11-02", 1200]),
  ])
  expect(r.has("c")).toBe(false)
  expect(r.get("b")?.map((x) => x.tipo)).toEqual(["saida_menor_volta_anterior"])
})

// ── Voltar à lista no ponto clicado ─────────────────────────────────────────

test("endereço da lista guarda filtros e página e larga os avisos", () => {
  const url = enderecoDaLista("/painel/veiculos/x/historico", { condutor: "u1", pagina: "3", salvo: "1", de: "" })
  expect(url).toBe("/painel/veiculos/x/historico?condutor=u1&pagina=3")
  expect(enderecoDaLista("/l", {})).toBe("/l")
})

test("link de editar leva a volta até a linha", () => {
  const link = linkComVoltar("/painel/veiculos/x/historico/m1", "/painel/veiculos/x/historico?pagina=2", "m1")
  const voltar = new URL(link, "http://h").searchParams.get("voltar")
  expect(voltar).toBe("/painel/veiculos/x/historico?pagina=2#reg-m1")
  expect(linkComVoltar("/a?excluir=1", "/l", "m1")).toContain("/a?excluir=1&voltar=")
})

test("volta só para dentro da área esperada", () => {
  const lista = "/painel/veiculos/x/historico"
  expect(voltarSeguro(`${lista}?pagina=2#reg-1`, lista, "P")).toBe(`${lista}?pagina=2#reg-1`)
  expect(voltarSeguro("//mal.com", lista, "P")).toBe("P")
  expect(voltarSeguro("https://mal.com", lista, "P")).toBe("P")
  expect(voltarSeguro(`${lista}xyz`, lista, "P")).toBe("P")
  expect(voltarSeguro(`${lista}/../../financeiro`, lista, "P")).toBe("P")
  expect(voltarSeguro(undefined, lista, "P")).toBe("P")
})

test("aviso entra antes da âncora; excluir larga a âncora", () => {
  expect(comParametro("/l?pagina=2#reg-1", "salvo")).toBe("/l?pagina=2&salvo=1#reg-1")
  expect(comParametro("/l#reg-1", "salvo")).toBe("/l?salvo=1#reg-1")
  expect(comParametro("/l", "excluida")).toBe("/l?excluida=1")
  expect(semAncora("/l?x=1#reg-1")).toBe("/l?x=1")
})

// ── Última leitura até um momento (lançamento retroativo) ───────────────────

test("até o momento: ignora o que veio depois; mesmo dia sem hora conta", async () => {
  const { ultimaAte, momentoKm, descreverLeitura } = await import("@/lib/veiculos-hodometro")
  const leituras = [
    leitura("devolucao", 1000, "2026-11-10T18:00:00-03:00"),
    leitura("abastecimento", 1200, "2026-11-15T09:00:00-03:00"),
    leitura("manutencao", 1100, null, "2026-11-12"),
  ]
  const ate12 = momentoKm("2026-11-12")!
  expect(ate12).toEqual({ dia: "2026-11-12", hora: null })
  expect(ultimaAte(leituras, ate12)?.km).toBe(1100)
  expect(ultimaAte(leituras, momentoKm("2026-11-15T08:00:00-03:00")!)?.km).toBe(1100)
  expect(ultimaAte(leituras, momentoKm("2026-11-15T10:00:00-03:00")!)?.km).toBe(1200)
  expect(ultimaAte(leituras, momentoKm("2026-11-01")!)).toBeNull()
  expect(descreverLeitura(leituras[0]!)).toBe("1.000 km (devolução em 10/11/2026 às 18:00)")
})
