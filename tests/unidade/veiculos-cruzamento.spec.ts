import { expect, test } from "playwright/test"

import { cruzarUsoEAbastecimentos, kmNoTrajeto, periodoDoUso } from "@/lib/veiculos-cruzamento"

const AGORA = Date.parse("2026-12-01T15:00:00-03:00")

const mov = (id: string, condutor: string, sai: [string, string | null], volta: [string | null, string | null], veiculo = "V1") => ({
  id,
  veiculo_id: veiculo,
  condutor_id: condutor,
  data_retirada: sai[0],
  retirada_em: sai[1],
  data_devolucao: volta[0],
  devolucao_em: volta[1],
})
const ab = (id: string, condutor: string | null, quando: string) => ({ id, usuario_id: condutor, data_hora: quando })

test("abastecimento do condutor dentro da saída cruza, mesmo lançado em outro carro", () => {
  const m = mov("m1", "joao", ["2026-11-10", "2026-11-10T08:00:00-03:00"], ["2026-11-10", "2026-11-10T18:00:00-03:00"])
  const r = cruzarUsoEAbastecimentos(
    [m],
    [
      ab("a1", "joao", "2026-11-10T12:30:00-03:00"), // dentro
      ab("a2", "joao", "2026-11-10T19:00:00-03:00"), // depois da volta
      ab("a3", "maria", "2026-11-10T12:30:00-03:00"), // outro condutor
      ab("a4", null, "2026-11-10T12:30:00-03:00"), // condutor não identificado
    ],
    { ultimas: new Set(), agora: AGORA }
  )
  expect(r.porMovimentacao.get("m1")?.map((a) => a.id)).toEqual(["a1"])
  expect(r.porAbastecimento.get("a1")?.map((x) => x.id)).toEqual(["m1"])
  expect(r.porAbastecimento.has("a2")).toBe(false)
})

test("sem hora registrada vale o dia inteiro da saída à volta", () => {
  const p = periodoDoUso(mov("m", "c", ["2026-11-10", null], ["2026-11-12", null]), { ultimaDoVeiculo: false, agora: AGORA })
  expect(p?.ini).toBe(Date.parse("2026-11-10T00:00:00-03:00"))
  expect(p?.fim).toBe(Date.parse("2026-11-12T23:59:59.999-03:00"))
})

test("em aberto: até agora se é a última do carro; senão só o dia da saída", () => {
  const m = mov("m", "c", ["2026-11-20", "2026-11-20T09:00:00-03:00"], [null, null])
  expect(periodoDoUso(m, { ultimaDoVeiculo: true, agora: AGORA })?.fim).toBe(AGORA)
  expect(periodoDoUso(m, { ultimaDoVeiculo: false, agora: AGORA })?.fim).toBe(Date.parse("2026-11-20T23:59:59.999-03:00"))
})

test("volta antes da saída não cruza nada", () => {
  const m = mov("m", "c", ["2026-11-20", null], ["2026-11-18", null])
  expect(periodoDoUso(m, { ultimaDoVeiculo: false, agora: AGORA })).toBeNull()
})

test("km do abastecimento no trajeto", () => {
  expect(kmNoTrajeto(1050, 1000, 1100)).toBe(true)
  expect(kmNoTrajeto(1200, 1000, 1100)).toBe(false)
  expect(kmNoTrajeto(1200, 1000, null)).toBe(true)
  expect(kmNoTrajeto(null, 1000, 1100)).toBeNull()
})
