import { expect, test } from "playwright/test"

import {
  avisoSaldoCompensacao,
  rotuloSituacaoCompensacao,
  informadaDepois,
  minutosDoIntervalo,
  semOcorrenciasCompensadas,
  textoPeriodoCompensacao,
  validarPedidoCompensacao,
} from "../../src/lib/ponto-compensacao"

const HOJE = "2026-12-19"
const inteiro = (data: string) => ({ data, diaInteiro: true, horaInicio: null, horaFim: null })
const parte = (data: string, horaInicio: string | null, horaFim: string | null) => ({ data, diaInteiro: false, horaInicio, horaFim })

test.describe("compensação do banco de horas: regras", () => {
  test("valida o dia e o intervalo", () => {
    expect(validarPedidoCompensacao(inteiro("2026-12-22"), HOJE)).toBeNull()
    expect(validarPedidoCompensacao(inteiro("2026-12-10"), HOJE)).toBeNull() // lançamento posterior é aceito
    expect(validarPedidoCompensacao(inteiro(""), HOJE)?.campo).toBe("data")
    expect(validarPedidoCompensacao(inteiro("2028-01-10"), HOJE)?.campo).toBe("data")
    expect(validarPedidoCompensacao(parte("2026-12-22", "15:00", "18:00"), HOJE)).toBeNull()
    expect(validarPedidoCompensacao(parte("2026-12-22", null, "18:00"), HOJE)?.campo).toBe("hora_inicio")
    expect(validarPedidoCompensacao(parte("2026-12-22", "15:00", ""), HOJE)?.campo).toBe("hora_fim")
    expect(validarPedidoCompensacao(parte("2026-12-22", "15:00", "14:00"), HOJE)?.campo).toBe("hora_fim")
  })

  test("informado depois: dia passado, ou o próprio dia depois do início", () => {
    expect(informadaDepois(inteiro("2026-12-18"), "2026-12-19 07:00")).toBe(true)
    expect(informadaDepois(inteiro("2026-12-20"), "2026-12-19 23:00")).toBe(false)
    expect(informadaDepois(inteiro("2026-12-19"), "2026-12-19 06:00")).toBe(true)
    expect(informadaDepois(parte("2026-12-19", "15:00", "18:00"), "2026-12-19 14:59")).toBe(false)
    expect(informadaDepois(parte("2026-12-19", "15:00", "18:00"), "2026-12-19 15:00")).toBe(true)
  })

  test("cancelada com decisão foi desfeita pelo Pessoal; sem decisão, cancelada pela pessoa", () => {
    expect(rotuloSituacaoCompensacao({ situacao: "cancelada", decididoEm: "2026-12-19T10:00:00Z" })).toBe("Desfeita pelo Pessoal")
    expect(rotuloSituacaoCompensacao({ situacao: "cancelada", decididoEm: null })).toBe("Cancelada")
    expect(rotuloSituacaoCompensacao({ situacao: "autorizada", decididoEm: "2026-12-19T10:00:00Z" })).toBe("Autorizada")
  })

  test("texto e duração do período", () => {
    expect(textoPeriodoCompensacao(inteiro("2026-12-22"))).toBe("dia inteiro")
    expect(textoPeriodoCompensacao(parte("2026-12-22", "15:00:00", "18:30:00"))).toBe("das 15:00 às 18:30")
    expect(minutosDoIntervalo(parte("2026-12-22", "15:00:00", "18:30:00"))).toBe(210)
    expect(minutosDoIntervalo(inteiro("2026-12-22"))).toBe(0)
  })

  test("saldo: só adverte, sem saldo positivo ou sem saldo conhecido", () => {
    expect(avisoSaldoCompensacao({ remessa: "Novembro 2026", saldo70: 3, saldo100: 0 })).toBeNull()
    expect(avisoSaldoCompensacao({ remessa: "Novembro 2026", saldo70: -2, saldo100: 1 })).toContain("Novembro 2026")
    expect(avisoSaldoCompensacao({ remessa: null, saldo70: 0, saldo100: 0 })).toContain("fica negativo")
    expect(avisoSaldoCompensacao(null)).toContain("ainda não tem o saldo do seu banco de horas")
    expect(avisoSaldoCompensacao(null, "da pessoa")).toContain("do banco de horas desta pessoa.")
  })

  test("dia inteiro cobre jornada a menos e falta, não o resto", () => {
    const itens = [{ chave: "jornada_menor", min: 300 }, { chave: "incompleta" }, { chave: "falta" }, { chave: "he_sem_autorizacao" }]
    expect(semOcorrenciasCompensadas(itens, inteiro("2026-12-22")).map((i) => i.chave)).toEqual(["incompleta", "he_sem_autorizacao"])
    expect(semOcorrenciasCompensadas(itens, null)).toHaveLength(4)
  })

  test("parte do dia cobre só a jornada a menos até o intervalo (com folga); a falta continua", () => {
    const comp = parte("2026-12-22", "15:00", "17:00") // 120 min + 15 de folga
    expect(semOcorrenciasCompensadas([{ chave: "jornada_menor", min: 130 }], comp)).toHaveLength(0)
    expect(semOcorrenciasCompensadas([{ chave: "jornada_menor", min: 136 }], comp)).toHaveLength(1)
    expect(semOcorrenciasCompensadas([{ chave: "falta" }], comp)).toHaveLength(1)
    expect(semOcorrenciasCompensadas([{ chave: "jornada_menor" }], comp)).toHaveLength(1) // sem os minutos: não presume
  })
})
