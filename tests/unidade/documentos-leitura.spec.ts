import { expect, test } from "playwright/test"

import { lembrarAtraso, leituraAtrasada, prazoDaLeitura, textoDoAviso, type DocumentoDoAviso } from "../../src/lib/documentos-leitura"
import { aplicarEtapa, compararRegras, lerRegras, REGRAS_PADRAO } from "../../src/lib/documentos-regras"

const doc = (d: Partial<DocumentoDoAviso> = {}): DocumentoDoAviso => ({ titulo: "Uso dos veículos", codigo: "POL-GER-001", restrito: false, prazo: null, ...d })

test("o prazo conta do aviso e inclui o próprio dia", () => {
  expect(prazoDaLeitura("2026-12-29", 7)).toBe("2027-01-05")
  expect(prazoDaLeitura("2026-12-29", null)).toBeNull()
  expect(leituraAtrasada("2026-12-29", "2026-12-29")).toBe(false)
  expect(leituraAtrasada("2026-12-28", "2026-12-29")).toBe(true)
  expect(leituraAtrasada(null, "2026-12-29")).toBe(false)
})

test("o lembrete sai uma vez por semana, contando também a cobrança", () => {
  const prazo = "2026-12-20"
  expect(lembrarAtraso({ prazo, ultimo: null }, "2026-12-21")).toBe(true)
  expect(lembrarAtraso({ prazo, ultimo: "2026-12-21" }, "2026-12-27")).toBe(false)
  expect(lembrarAtraso({ prazo, ultimo: "2026-12-21" }, "2026-12-28")).toBe(true)
  expect(lembrarAtraso({ prazo: null, ultimo: null }, "2026-12-28")).toBe(false)
})

test("o documento restrito vai sem o nome, e a lista longa é resumida", () => {
  const t = textoDoAviso("pedido", [doc({ restrito: true, prazo: "2027-01-05" })])
  expect(t).not.toContain("veículos")
  expect(t).not.toContain("POL")
  expect(t).toContain("ler até 05/01/2027")
  const muitos = textoDoAviso("pedido", Array.from({ length: 8 }, () => doc()))
  expect(muitos).toContain("8 documentos novos")
  expect(muitos).toContain("e mais 3")
})

test("regra gravada antes do prazo continua valendo, sem prazo", () => {
  expect(lerRegras({ ciencia: { tipos: ["politica"], quem: "todos" } }).ciencia.prazoDias).toBeNull()
})

test("o prazo é opcional nas regras e mudá-lo não revisa os documentos", () => {
  const com = (dias: string) => {
    const d = new FormData()
    d.set("ciencia_quem", "todos")
    d.set("ciencia_prazo", dias)
    return aplicarEtapa("assinatura", d, REGRAS_PADRAO, [])
  }
  expect(com("")).toMatchObject({ regras: { ciencia: { prazoDias: null } } })
  expect(com("15")).toMatchObject({ regras: { ciencia: { prazoDias: 15 } } })
  for (const ruim of ["0", "400", "2,5", "abc"]) expect(com(ruim)).toHaveProperty("erro")
  const mudou = compararRegras(REGRAS_PADRAO, { ...REGRAS_PADRAO, ciencia: { ...REGRAS_PADRAO.ciencia, prazoDias: 15 } }, [])
  expect(mudou.map((m) => [m.texto, m.alcance.quem])).toEqual([["Confirmação de leitura", "nenhum"]])
})
