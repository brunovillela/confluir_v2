import { expect, test } from "playwright/test"

import { assinaturaConfluirCabe, conteudoDaFicha, hashDaFicha } from "@/lib/ficha-assinatura"

const ficha = {
  id: "1", token: "t", situacao: "aguardando_assinatura", protocolo: null, nome: "Ana Teste", nome_social: null,
  cpf: "529.982.247-25", nascimento: "1990-01-01", sexo: null, email: "ana@exemplo.com", telefone_1: null,
  telefone_1_whatsapp: false, telefone_2: null, endereco_cep: null, endereco_logradouro: null, endereco_numero: null,
  endereco_complemento: null, endereco_bairro: null, endereco_cidade: null, endereco_estado: null,
  empregadorNome: "Empresa A", matricula: "1", cargo: null, lotacao: null, admissao: null, emailVerificado: true,
  documentoAssinado: false, reprovacao_motivo: null, tlLgpdId: null, tlDescontoId: null, created_at: null,
  updated_at: null, caminho: "cadastro", cadastroExistenteId: null, mesmaFonte: null, passo: 4,
} as Parameters<typeof conteudoDaFicha>[0]
const termos = { lgpd: "L", desconto: "D" }

test.describe("ficha assinada pelo Confluir", () => {
  test("só com a opção ligada, e-mail confirmado e sem troca de e-mail", () => {
    expect(assinaturaConfluirCabe("govbr_ou_confluir", ficha)).toBe(true)
    expect(assinaturaConfluirCabe("govbr_ou_confluir", { ...ficha, caminho: "novo" })).toBe(true)
    expect(assinaturaConfluirCabe("govbr", ficha)).toBe(false)
    expect(assinaturaConfluirCabe(null, ficha)).toBe(false)
    expect(assinaturaConfluirCabe("govbr_ou_confluir", { ...ficha, caminho: "outro_email" })).toBe(false)
    expect(assinaturaConfluirCabe("govbr_ou_confluir", { ...ficha, emailVerificado: false })).toBe(false)
    expect(assinaturaConfluirCabe("govbr_ou_confluir", { ...ficha, situacao: "nao_avaliada" })).toBe(false)
  })

  test("o resumo muda com o conteúdo e com o termo, não com o protocolo", () => {
    const h = hashDaFicha(conteudoDaFicha(ficha, termos))
    expect(hashDaFicha(conteudoDaFicha({ ...ficha, protocolo: 9, situacao: "aprovada", cpf: "52998224725" }, termos))).toBe(h)
    expect(hashDaFicha(conteudoDaFicha({ ...ficha, empregadorNome: "Empresa B" }, termos))).not.toBe(h)
    expect(hashDaFicha(conteudoDaFicha(ficha, { ...termos, desconto: "D2" }))).not.toBe(h)
  })
})
