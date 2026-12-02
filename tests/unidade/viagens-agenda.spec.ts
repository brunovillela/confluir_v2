import { expect, test } from "playwright/test"

import {
  calendarioDaViagem,
  dobrarLinhaIcs,
  escaparIcs,
  fimDaViagem,
  precisaLembrete,
  viagemPorVir,
  type ItemAgenda,
} from "../../src/lib/viagens-agenda"
import { consultaDoFiltroViagens, lerFiltroViagens, validarItensViagem } from "../../src/lib/viagens-constantes"

const vazio = {
  modal: null,
  origem: null,
  destino: null,
  dataViagem: null,
  cidade: null,
  checkin: null,
  checkout: null,
  localizador: null,
  reservaDescricao: null,
  fornecedorNome: null,
  reservaPartida: null,
  reservaChegada: null,
  reservaChegadaData: null,
  reservaEndereco: null,
}
const ida: ItemAgenda = {
  ...vazio,
  id: "i1",
  tipo: "passagem",
  modal: "rodoviaria",
  origem: "Rio de Janeiro",
  destino: "Macaé",
  dataViagem: "2026-12-10",
  localizador: "AB12",
  reservaPartida: "23:30",
  reservaChegada: "03:10",
  reservaChegadaData: "2026-12-11",
}
const hotel: ItemAgenda = {
  ...vazio,
  id: "i2",
  tipo: "hospedagem",
  cidade: "Macaé",
  checkin: "2026-12-11",
  checkout: "2026-12-13",
  reservaEndereco: "Hotel Central, Rua A, 10",
}
const viagem = (situacao: "atendida" | "em_atendimento", itens: ItemAgenda[]) => ({
  numero: 7,
  motivo: "Plenária, estadual; turno",
  situacao,
  itens,
})

test.describe("agenda da viagem", () => {
  test("fim pela chegada noturna ou pelo check-out", () => {
    expect(fimDaViagem({ itens: [ida] })).toBe("2026-12-11")
    expect(fimDaViagem({ itens: [ida, hotel] })).toBe("2026-12-13")
    expect(fimDaViagem({ itens: [] })).toBeNull()
  })

  test("por vir: só reservada e com fim de hoje em diante", () => {
    expect(viagemPorVir(viagem("atendida", [ida, hotel]), "2026-12-13")).toBe(true)
    expect(viagemPorVir(viagem("atendida", [ida, hotel]), "2026-12-14")).toBe(false)
    expect(viagemPorVir(viagem("em_atendimento", [ida]), "2026-12-01")).toBe(false)
  })

  test("lembrete: começa hoje ou amanhã, reservada e ainda não lembrada", () => {
    const v = { ...viagem("atendida", [ida, hotel]), lembreteEm: null }
    expect(precisaLembrete(v, "2026-12-08")).toBe(false)
    expect(precisaLembrete(v, "2026-12-09")).toBe(true)
    expect(precisaLembrete(v, "2026-12-10")).toBe(true)
    expect(precisaLembrete(v, "2026-12-11")).toBe(false)
    expect(precisaLembrete({ ...v, lembreteEm: "2026-12-09T12:00:00Z" }, "2026-12-09")).toBe(false)
    expect(precisaLembrete({ ...v, situacao: "em_atendimento" }, "2026-12-09")).toBe(false)
  })

  test("escapa e dobra as linhas do iCalendar", () => {
    expect(escaparIcs("a,b;c\\d\ne")).toBe("a\\,b\\;c\\\\d\\ne")
    const longa = `DESCRIPTION:${"á".repeat(60)}`
    const dobrada = dobrarLinhaIcs(longa)
    for (const l of dobrada.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75)
    expect(dobrada.replace(/\r\n /g, "")).toBe(longa)
  })

  test(".ics: horário de Brasília em UTC, chegada no outro dia, hotel com endereço", () => {
    const ics = calendarioDaViagem(viagem("atendida", [ida, hotel]), new Date("2026-12-01T10:00:00Z"))
    expect(ics).toContain("DTSTART:20261211T023000Z")
    expect(ics).toContain("DTEND:20261211T061000Z")
    expect(ics).toContain("SUMMARY:Ônibus Rio de Janeiro → Macaé (AB12)")
    expect(ics).toContain("DTSTART;VALUE=DATE:20261211")
    expect(ics).toContain("DTEND;VALUE=DATE:20261214")
    expect(ics).toContain("LOCATION:Hotel Central\\, Rua A\\, 10")
    expect(ics).toContain("Plenária\\, estadual\\; turno")
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true)
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true)
  })

  test(".ics: passagem sem horário reservado vira evento de dia inteiro", () => {
    const ics = calendarioDaViagem(viagem("atendida", [{ ...ida, reservaPartida: null }]))
    expect(ics).toContain("DTSTART;VALUE=DATE:20261210")
    expect(ics).toContain("DTEND;VALUE=DATE:20261211")
  })
})

test.describe("filtro e edição do pedido", () => {
  test("filtro ida e volta pela URL", () => {
    const f = lerFiltroViagens({ pessoa: "ana", alteracao: "1", ordem: "viagem", pagina: "3" })
    expect(f).toMatchObject({ pessoa: "ana", alteracao: true, ordem: "viagem", pagina: 3 })
    expect(consultaDoFiltroViagens(f).toString()).toBe("pessoa=ana&alteracao=1&ordem=viagem")
    expect(lerFiltroViagens({ pagina: "1" }).pagina).toBeUndefined()
    expect(lerFiltroViagens({ pagina: "x" }).pagina).toBeUndefined()
  })

  test("data já passada só vale se o item já a tinha", () => {
    const id = "0b9c3c1e-1111-4222-8333-444455556666"
    const item = { id, tipo: "hospedagem", cidade: "Macaé", checkin: "2026-11-30", checkout: "2026-12-03" }
    expect(validarItensViagem([item], "2026-12-01")).toEqual({ erro: "Item 1: o check-in já passou." })
    const ok = validarItensViagem([item], "2026-12-01", new Set([`${id}|2026-11-30`]))
    expect("itens" in ok && ok.itens[0].id).toBe(id)
    // Sem id (item novo), a data mantida de outro item não vale.
    expect(validarItensViagem([{ ...item, id: undefined }], "2026-12-01", new Set([`${id}|2026-11-30`]))).toEqual({
      erro: "Item 1: o check-in já passou.",
    })
  })
})
