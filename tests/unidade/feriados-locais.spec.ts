import { expect, test } from "playwright/test"

import { diasDoFeriado, feriadosDaPessoa, rotuloDataFeriado, sedeDaLotacao, valeNaSede, type FeriadoLocal } from "../../src/lib/feriados-locais"
import { montarDias } from "../../src/lib/ponto-afd"

const MACAE = "sede-macae"
const CAMPOS = "sede-campos"
const f = (x: Partial<FeriadoLocal>): FeriadoLocal => ({ id: "x", data: "2026-07-29", nome: "Aniversário", abrangencia: "municipal", recorrente: true, sedeIds: [], ...x })

test.describe("feriados estaduais e municipais", () => {
  test("vale na sede marcada; sem sede, só os de todas (ou da sede única)", () => {
    const municipal = f({ sedeIds: [MACAE] })
    expect(valeNaSede(municipal, MACAE, null)).toBe(true)
    expect(valeNaSede(municipal, CAMPOS, null)).toBe(false)
    expect(valeNaSede(municipal, null, null)).toBe(false)
    expect(valeNaSede(municipal, null, MACAE)).toBe(true)
    expect(valeNaSede(f({ sedeIds: [] }), CAMPOS, null)).toBe(true)
  })

  test("recorrente repete todo ano a partir do primeiro; avulso só no dia", () => {
    expect(diasDoFeriado(f({ data: "2025-07-29" }), "2026-07-01", "2027-07-31")).toEqual(["2026-07-29", "2027-07-29"])
    expect(diasDoFeriado(f({ data: "2027-07-29" }), "2026-07-01", "2026-07-31")).toEqual([])
    expect(diasDoFeriado(f({ data: "2026-03-05", recorrente: false }), "2027-03-01", "2027-03-31")).toEqual([])
    expect(diasDoFeriado(f({ data: "2024-02-29" }), "2026-02-01", "2026-03-31")).toEqual([])
    expect(rotuloDataFeriado(f({}))).toBe("29/07 (todo ano)")
    expect(rotuloDataFeriado(f({ recorrente: false }))).toBe("29/07/2026")
  })

  test("junta nacionais e locais da sede; o AFD marca o dia com o nome", () => {
    const locais = [f({ nome: "Aniversário de Macaé", sedeIds: [MACAE] }), f({ data: "2026-04-23", nome: "São Jorge", abrangencia: "estadual" })]
    const macae = feriadosDaPessoa(locais, MACAE, null, "2026-07-01", "2026-07-31")
    expect([...macae]).toEqual([["2026-07-29", "Aniversário de Macaé"]])
    expect(feriadosDaPessoa(locais, CAMPOS, null, "2026-07-01", "2026-07-31").size).toBe(0)
    const abril = feriadosDaPessoa(locais, CAMPOS, null, "2026-04-01", "2026-04-30")
    expect(abril.get("2026-04-21")).toBe("Feriado nacional")
    expect(abril.get("2026-04-23")).toBe("São Jorge")

    const dias = montarDias(new Map(), { de: "2026-07-28", ate: "2026-07-29" }, undefined, macae)
    expect(dias.map((d) => d.ocorrencia)).toEqual([null, "Feriado (Aniversário de Macaé)"])
    const nacional = montarDias(new Map(), { de: "2026-04-21", ate: "2026-04-21" }, undefined, abril)
    expect(nacional[0].ocorrencia).toBe("Feriado")
  })

  test("sede pela lotação: nome ou cidade, sem acento; ambíguo ou vazio não vale", () => {
    const sedes = [
      { id: MACAE, nome: "Macaé", cidade: "Macaé" },
      { id: CAMPOS, nome: "Campos dos Goytacazes", cidade: "Campos dos Goytacazes" },
    ]
    expect(sedeDaLotacao("Macaé", sedes)).toBe(MACAE)
    expect(sedeDaLotacao("  MACAE ", sedes)).toBe(MACAE)
    expect(sedeDaLotacao("Campos dos Goytacazes", sedes)).toBe(CAMPOS)
    expect(sedeDaLotacao("Sede Macaé", sedes)).toBe(MACAE)
    expect(sedeDaLotacao("Rio de Janeiro", sedes)).toBeNull()
    expect(sedeDaLotacao(null, sedes)).toBeNull()
    expect(sedeDaLotacao("Macaé", [...sedes, { id: "outra", nome: "Macaé II", cidade: "Macaé" }])).toBeNull()
  })
})
