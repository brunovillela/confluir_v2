import { expect, test } from "playwright/test"

import { textoDeCatLegivel } from "@/lib/cat-texto-legivel"
import { numeroCatEsocial } from "@/lib/saude-normalizacao"

test.describe("textoDeCatLegivel", () => {
  test("aceita o texto do modelo eSocial", () => {
    const t = `CAT – Comunicação de Acidente de Trabalho I – DADOS DE IDENTIFICAÇÃO 1 - Emitente: Empregador
      7- Razão Social / Nome NORMATEL ENGENHARIA LTDA 8 - Tipo CNPJ 11 - Nome 13 - Data de Nascimento`
    expect(textoDeCatLegivel(t)).toBe(true)
  })

  test("aceita o texto do modelo INSS antigo", () => {
    const t = `PREVIDÊNCIA SOCIAL Comunicação de acidente de trabalho 1- Emitente 3- Razão social 30- Data do acidente
      54- Unidade de atendimento médico 61- Diagnóstico provável`
    expect(textoDeCatLegivel(t)).toBe(true)
  })

  test("recusa o texto embaralhado do PDFCreator", () => {
    // Trecho real (sem dados pessoais) de um PDF com a codificação das fontes trocada.
    const t = `!"#$%&$%'!"()%*+,-) . /#(-,%01/' 2&#3#+4 5 2&#3#+$#6+,+01/' !"()%*+,-) 7 8-&$%,-0+,+9$)+"%&$-'%:-3#+4 ;
      <="%)-,+01/'>>????????777@;AB?C;A @ <="%)-,-D%3#E-,-%6%&$-&-%:-3#+4,+01/,%-)#*%"' F FGHIH A D+JK-:-3#+4L<-"%`
    expect(textoDeCatLegivel(t)).toBe(false)
  })

  test("recusa texto que só cita uma ou duas palavras do formulário", () => {
    expect(textoDeCatLegivel("Acidente de trabalho — página 1 de 2")).toBe(false)
  })
})

test.describe("numeroCatEsocial", () => {
  test("devolve o zero que a leitura pela imagem comeu", () => {
    expect(numeroCatEsocial("1.1.000000044899750768")).toBe("1.1.0000000044899750768")
  })

  test("mantém o número que já tem 19 dígitos ou mais", () => {
    expect(numeroCatEsocial("1.1.0000000044899750768")).toBe("1.1.0000000044899750768")
    expect(numeroCatEsocial("1.1.00000000450049507506")).toBe("1.1.00000000450049507506")
  })

  test("não mexe em número de outro formato", () => {
    expect(numeroCatEsocial("2025.156873.3/01")).toBe("2025.156873.3/01")
  })
})
