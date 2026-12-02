import { expect, test } from "playwright/test"

import {
  cabeNaFaixa,
  janelaConflitante,
  paresSobrepostos,
  type Janela,
} from "@/lib/espacos-constantes"

const j = (
  dia: number,
  inicio: string,
  termino: string,
  modo: Janela["modo"] = "livre",
  rotulo: string | null = null
): Janela & { id: string } => ({
  id: `${dia}-${inicio}-${termino}-${modo}`,
  dia_semana: dia,
  hora_inicio: `${inicio}:00`,
  hora_termino: `${termino}:00`,
  modo,
  slot_minutos: modo === "slots" ? 60 : null,
  rotulo,
})

// O Teatro em produção (31/10/2026): dia inteiro e os três turnos por cima.
const teatroSegunda = [
  j(1, "08:00", "21:30", "livre", "Dia inteiro"),
  j(1, "08:00", "12:59"),
  j(1, "13:00", "17:59"),
  j(1, "18:00", "21:30"),
]

test.describe("janelas de horário livre não se sobrepõem", () => {
  test("o caso do Teatro: o dia inteiro cruza os três turnos, os turnos não se cruzam", () => {
    const pares = paresSobrepostos(teatroSegunda)
    expect(pares).toHaveLength(3)
    expect(pares.every(([a]) => a.rotulo === "Dia inteiro")).toBe(true)
  })

  test("faixa livre nova que cruza outra é recusada e diz qual", () => {
    const c = janelaConflitante(j(1, "12:00", "14:00"), teatroSegunda)
    expect(c?.rotulo).toBe("Dia inteiro")
  })

  test("encostar não é cruzar", () => {
    const existentes = [j(2, "08:00", "13:00")]
    expect(janelaConflitante(j(2, "13:00", "18:00"), existentes)).toBeUndefined()
  })

  test("outro dia não conflita", () => {
    expect(janelaConflitante(j(3, "08:00", "21:30"), teatroSegunda)).toBeUndefined()
  })

  test("slots × livre também é recusado; slots × slots continua permitido", () => {
    expect(janelaConflitante(j(1, "09:00", "11:00", "slots"), teatroSegunda)).toBeDefined()
    const slots = [j(4, "08:00", "18:00", "slots")]
    expect(janelaConflitante(j(4, "13:00", "18:00", "slots"), slots)).toBeUndefined()
    expect(paresSobrepostos([...slots, j(4, "13:00", "18:00", "slots")])).toHaveLength(0)
  })
})

// O pedido público precisa caber numa faixa (02/12/2026).
test.describe("cabeNaFaixa", () => {
  // 07/12/2026 é segunda-feira.
  const ms = (h: string, dia = "2026-12-07") => new Date(`${dia}T${h}:00-03:00`).getTime()
  const turnos = [j(1, "08:00", "12:59"), j(1, "13:00", "17:59"), j(1, "18:00", "21:30")]

  test("dentro de uma faixa, e cruzando faixas que emendam", () => {
    expect(cabeNaFaixa(ms("09:00"), ms("11:00"), turnos)).toBe(true)
    expect(cabeNaFaixa(ms("08:00"), ms("21:30"), turnos)).toBe(true)
  })

  test("fora da faixa, em outro dia ou passando do dia é recusado", () => {
    expect(cabeNaFaixa(ms("07:00"), ms("09:00"), turnos)).toBe(false)
    expect(cabeNaFaixa(ms("20:00"), ms("22:00"), turnos)).toBe(false)
    expect(cabeNaFaixa(ms("09:00", "2026-12-08"), ms("10:00", "2026-12-08"), turnos)).toBe(false)
    expect(cabeNaFaixa(ms("09:00"), ms("10:00", "2026-12-08"), turnos)).toBe(false)
    expect(cabeNaFaixa(ms("09:00"), ms("10:00"), [])).toBe(false)
  })

  test("buraco entre faixas não vale; à noite o dia é o de São Paulo", () => {
    const comBuraco = [j(1, "08:00", "12:00"), j(1, "14:00", "23:59")]
    expect(cabeNaFaixa(ms("11:00"), ms("15:00"), comBuraco)).toBe(false)
    expect(cabeNaFaixa(ms("22:00"), ms("00:00", "2026-12-08"), comBuraco)).toBe(true)
  })

  test("blocos fixos: cabe nos blocos inteiros, não na sobra", () => {
    const slots = [j(1, "08:00", "10:30", "slots")]
    expect(cabeNaFaixa(ms("08:00"), ms("10:00"), slots)).toBe(true)
    expect(cabeNaFaixa(ms("09:00"), ms("10:30"), slots)).toBe(false)
  })
})
