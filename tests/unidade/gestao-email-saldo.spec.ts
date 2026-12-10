import { expect, test } from "playwright/test"

test("saldo do Brevo: lê avulsos e assinatura; plano sem limite fica de fora", async () => {
  const { saldoDoPlano } = await import("../../src/lib/email-saldo")
  expect(
    saldoDoPlano([
      { type: "payAsYouGo", credits: 4986, creditsType: "sendLimit" },
      { type: "subscription", credits: 0, creditsType: "sendLimit", startDate: "2026-11-16", endDate: "2026-12-16" },
    ])
  ).toEqual({ creditos: 4986, avulsos: 4986, assinatura: 0, renovaEm: "2026-12-16" })
  expect(saldoDoPlano([{ type: "enterprise", credits: 0, creditsType: "unlimited" }])).toBeNull()
  expect(saldoDoPlano(undefined)).toBeNull()
})

test("saldo do Brevo: zerado, baixo, folgado e renovação antes de acabar", async () => {
  const { situacaoSaldo, fraseSaldo, textoAvisoSaldo, DIAS_SALDO_BAIXO } = await import("../../src/lib/email-saldo")
  const s = (creditos: number, renovaEm: string | null = null) => ({ creditos, avulsos: creditos, assinatura: 0, renovaEm })
  const hoje = "2026-12-03"

  expect(situacaoSaldo(s(0), 400, hoje).nivel).toBe("zerado")
  expect(situacaoSaldo(s(0), 0, hoje).nivel).toBe("zerado")
  expect(situacaoSaldo(s(4986), 0, hoje)).toEqual({ nivel: null, dias: null, acabaEm: null }) // sem envios: nada a projetar
  expect(situacaoSaldo(s(4986), 400, hoje)).toEqual({ nivel: null, dias: 12, acabaEm: "2026-12-15" })
  expect(situacaoSaldo(s(1200), 400, hoje)).toEqual({ nivel: "baixo", dias: 3, acabaEm: "2026-12-06" })
  expect(situacaoSaldo(s(400 * DIAS_SALDO_BAIXO), 400, hoje).nivel).toBe("baixo")
  expect(situacaoSaldo(s(400 * (DIAS_SALDO_BAIXO + 1)), 400, hoje).nivel).toBeNull()
  // A assinatura renova antes de o saldo acabar: os créditos voltam.
  expect(situacaoSaldo(s(1200, "2026-12-05"), 400, hoje).nivel).toBeNull()
  expect(situacaoSaldo(s(1200, "2026-12-16"), 400, hoje).nivel).toBe("baixo")

  expect(fraseSaldo(s(4986), situacaoSaldo(s(4986), 400, hoje))).toBe("4.986 créditos, uns 12 dias no ritmo atual (até 15/12)")
  expect(fraseSaldo(s(0), situacaoSaldo(s(0), 400, hoje))).toMatch(/^sem créditos/)
  const baixo = s(1200, "2026-12-16")
  expect(textoAvisoSaldo("baixo", baixo, situacaoSaldo(baixo, 400, hoje), 400, true)).toBe(
    "A conta de e-mail da plataforma (Brevo) tem 1.200 créditos, o suficiente para uns 3 dias no ritmo atual (400 e-mails por dia). A assinatura só renova em 16/12. Quando acabam, o Brevo aceita os e-mails e não os entrega. Os créditos precisam ser recarregados no Brevo da plataforma."
  )
  // Menos de um dia de saldo (378 créditos a 889 por dia, 08/12/2026).
  const quase = s(378, "2026-12-16")
  expect(textoAvisoSaldo("baixo", quase, situacaoSaldo(quase, 889, hoje), 889, true)).toMatch(
    /^A conta de e-mail da plataforma \(Brevo\) tem 378 créditos, o suficiente para menos de um dia no ritmo atual \(889 e-mails por dia\)\./
  )
  expect(textoAvisoSaldo("zerado", s(0), situacaoSaldo(s(0), 400, hoje), 400, false)).toMatch(/^A conta de e-mail da entidade no Brevo ficou sem créditos/)
})
