import { expect, test } from "playwright/test"

import { situacaoExibidaReembolso } from "../../src/lib/juridico-constantes"

const ordem = (situacao: string | null, pago = false) => ({ situacao, pago })

test("reembolso aprovado acompanha a ordem, e a ordem cancelada aparece como tal", () => {
  expect(situacaoExibidaReembolso("aprovado", ordem("Em autorização"))).toBe("aprovado")
  expect(situacaoExibidaReembolso("aprovado", ordem("A pagar"))).toBe("aprovado")
  expect(situacaoExibidaReembolso("aprovado", ordem("Paga", true))).toBe("pago")
  expect(situacaoExibidaReembolso("aprovado", ordem("Cancelada"))).toBe("ordem_cancelada")
})

test("sem ordem ou sem aprovação, a ordem não muda a situação", () => {
  expect(situacaoExibidaReembolso("aprovado", undefined)).toBe("aprovado")
  expect(situacaoExibidaReembolso("reprovado", ordem("Cancelada"))).toBe("reprovado")
  expect(situacaoExibidaReembolso("aguardando", undefined)).toBe("aguardando")
  expect(situacaoExibidaReembolso(null, undefined)).toBe("aguardando")
})
