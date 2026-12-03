import { expect, test } from "playwright/test"

test("vigia de entrega: janela madura, mínimo de envios e fração com retorno", async () => {
  const { entregaParada, janelaDoVigia, periodoDoAviso, textoEntregaParada, MINIMO_ENVIOS } = await import("../../src/lib/email-entrega")
  expect(janelaDoVigia(new Date("2026-12-03T14:07:00Z"))).toEqual({ de: "2026-12-03T12:52:00.000Z", ate: "2026-12-03T13:52:00.000Z" })

  expect(entregaParada(MINIMO_ENVIOS - 1, 0)).toBe(false) // poucos e-mails: sem conclusão
  expect(entregaParada(162, 4)).toBe(true) // 03/12, 10h: 4 de 162 com retorno
  expect(entregaParada(93, 92)).toBe(false)
  expect(entregaParada(20, 10)).toBe(false) // metade com retorno: ainda não
  expect(entregaParada(20, 9)).toBe(true)

  // Um aviso a cada 6 horas, no calendário de Brasília.
  expect(periodoDoAviso(new Date("2026-12-03T13:07:00Z"))).toBe("2026-12-03:1") // 10:07
  expect(periodoDoAviso(new Date("2026-12-03T15:07:00Z"))).toBe("2026-12-03:2") // 12:07
  expect(periodoDoAviso(new Date("2026-12-04T02:30:00Z"))).toBe("2026-12-03:3") // 23:30

  expect(textoEntregaParada(162, 0, "2026-12-03T13:00:00Z", "2026-12-03T14:00:00Z", true)).toMatch(
    /^Dos 162 e-mails aceitos pelo provedor pela conta da plataforma entre 10:00 e 11:00, nenhum teve confirmação de entrega\./
  )
  expect(textoEntregaParada(30, 4, "2026-12-03T13:00:00Z", "2026-12-03T14:00:00Z", false)).toMatch(/só 4 tiveram confirmação/)
})

test("duas etapas: quem conta como administrador", async () => {
  const { ehAdministrador } = await import("../../src/lib/mfa")
  expect(ehAdministrador({ gestao_sistema: true })).toBe(true)
  expect(ehAdministrador({ permissoes: true })).toBe(true)
  expect(ehAdministrador({ configuracoes: true })).toBe(true)
  expect(ehAdministrador({ concede_tudo: true })).toBe(true)
  expect(ehAdministrador({ financeiro_pagamento: true, pessoal: true })).toBe(false)
  expect(ehAdministrador(null)).toBe(false)
})
