import { expect, test } from "playwright/test"

import { impactoDaReversao, marcaDoImpacto, reversaoDepoisDoPrazo } from "../../src/lib/filiacao-coletiva-reversao"

const item = (resultado: string, condicaoAtual: string | null, filiacao_id: string | null = "f") => ({
  resultado,
  condicaoAtual,
  filiacao_id,
})

test("conta só quem a reversão altera, por condição de agora", () => {
  const r = impactoDaReversao([
    item("criado", "Ativo"),
    item("recarimbado", "Ativo"),
    item("criado", "Filiação aguarda fonte"),
    item("recarimbado", "Em processo de filiação coletiva"),
    item("recarimbado", "Falecido"),
    item("mantido_ativo", "Ativo"),
    item("desistiu", "Desfiliação não informada à fonte"),
    item("ignorado", null, null),
    item("criado", null, null),
  ])
  expect(r).toEqual({ total: 5, ativos: 2, aguardando: 1, emProcesso: 1, outras: 1 })
  expect(reversaoDepoisDoPrazo(r)).toBe(true)
})

test("dentro do prazo não pede a conferência nem avisa a empresa", () => {
  const r = impactoDaReversao([item("criado", "Em processo de filiação coletiva"), item("mantido_ativo", "Ativo")])
  expect(reversaoDepoisDoPrazo(r)).toBe(false)
})

test("a marca muda quando alguém muda de condição", () => {
  const antes = impactoDaReversao([item("criado", "Filiação aguarda fonte"), item("criado", "Ativo")])
  const depois = impactoDaReversao([item("criado", "Ativo"), item("criado", "Ativo")])
  expect(marcaDoImpacto(antes)).not.toBe(marcaDoImpacto(depois))
})
