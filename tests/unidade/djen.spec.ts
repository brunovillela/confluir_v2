import { expect, test } from "playwright/test"

import { digitosCnj, formatarCnj, lerPublicacao, normalizarNumeroProcesso, textoSemHtml } from "../../src/lib/djen"
import { mascararPublicacao } from "../../src/lib/juridico-publicacao"

/** Monta um número CNJ com o verificador certo. */
function cnj(seq: string, ano: string, resto: string): string {
  const dv = BigInt(98) - (BigInt(`${seq}${ano}${resto}00`) % BigInt(97))
  return `${seq}${String(dv).padStart(2, "0")}${ano}${resto}`
}

test("número CNJ: aceita com ou sem máscara e recusa verificador errado", () => {
  const n = cnj("0100123", "2025", "5010481")
  expect(digitosCnj(n)).toBe(n)
  expect(digitosCnj(formatarCnj(n))).toBe(n)
  expect(normalizarNumeroProcesso(` ${n} `).numero).toBe(formatarCnj(n))
  const errado = n.slice(0, 7) + (n.slice(7, 9) === "11" ? "12" : "11") + n.slice(9)
  expect(digitosCnj(errado)).toBeNull()
  expect(normalizarNumeroProcesso(errado).erro).toContain("dígito")
})

test("número antigo ou administrativo fica como veio", () => {
  expect(normalizarNumeroProcesso("RT 1234/98")).toEqual({ numero: "RT 1234/98" })
})

test("texto em HTML vira parágrafos, sem marcação nem script", () => {
  expect(textoSemHtml("<style>p{}</style><p>Intima&ccedil;&#227;o &amp; prazo</p><p>5&nbsp;dias</p><script>x()</script>")).toBe(
    "Intima&ccedil;ão & prazo\n5 dias"
  )
})

test("publicação: link só https, canceladas marcadas, sem id é descartada", () => {
  const base = { id: 7, data_disponibilizacao: "2026-12-16", texto: "x", ativo: true }
  expect(lerPublicacao({ ...base, link: "javascript:alert(1)" })?.link).toBeNull()
  expect(lerPublicacao({ ...base, link: "https://pje.trt1.jus.br/x" })?.link).toBe("https://pje.trt1.jus.br/x")
  expect(lerPublicacao({ ...base, ativo: false })?.cancelada).toBe(true)
  expect(lerPublicacao({ ...base, id: undefined })).toBeNull()
  const p = lerPublicacao({
    ...base,
    destinatarios: [{ nome: "Fulana", polo: "A" }],
    destinatarioadvogados: [{ advogado: { nome: "Beltrano", numero_oab: "123", uf_oab: "RJ" } }],
  })
  expect(p?.partes).toEqual([{ nome: "Fulana", polo: "A" }])
  expect(p?.advogados).toEqual([{ nome: "Beltrano", oab: "RJ 123" }])
})

test("antes da IA: nomes viram códigos, documentos saem, e a volta restaura", () => {
  const m = mascararPublicacao(
    "Reclamante: ANA CONCEICAO  LIMA, CPF 123.456.789-09. Adv. João Sá Prado (OAB/RJ 12.345). Ana Conceição compareceu.",
    ["Ana Conceição", "Ana Conceição Lima", "João Sá Prado"]
  )
  expect(m.texto).not.toMatch(/ANA|Conceição|João|123\.456|12\.345/)
  expect(m.restaurar("PESSOA_1 venceu.")).toBe("Ana Conceição Lima venceu.")
})
