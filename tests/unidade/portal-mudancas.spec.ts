import { expect, test } from "playwright/test"

import { descreverMudancas } from "@/app/portal/cadastro/mudancas"

test.describe("mudanças do cadastro pelo portal (prontuário)", () => {
  test("só o que mudou, com de e para", () => {
    expect(
      descreverMudancas(
        { email_pessoal: "ana@exemplo.com", telefone_1: "(21) 99999-0000", endereco_bairro: null, telefone_1_whatsapp: null },
        { email_pessoal: "ANA@exemplo.com", telefone_1: "21999990000", endereco_bairro: "Centro", telefone_1_whatsapp: true }
      )
    ).toEqual(["WhatsApp no telefone 1: sim", "bairro: (vazio) → Centro"])
  })

  test("campo que a entidade não liberou não aparece; esvaziar aparece", () => {
    expect(descreverMudancas({ telefone_2: "2133330000", endereco_numero: "10" }, { telefone_2: null })).toEqual([
      "telefone 2: 2133330000 → (vazio)",
    ])
  })

  test("a troca do e-mail de acesso já tem anotação própria", () => {
    expect(descreverMudancas({ email_pessoal: "a@exemplo.com" }, { email_pessoal: "b@exemplo.com" }, "b@exemplo.com")).toEqual([])
  })
})
