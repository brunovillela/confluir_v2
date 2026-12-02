import { createHash } from "node:crypto"

import type { SolicitacaoPublica } from "@/lib/db/filiacao-publica"

/** Regras puras da ficha assinada pelo Confluir (item 33). Só no servidor. */

export type AssinaturaFicha = "govbr" | "govbr_ou_confluir"
export type TermosDaFicha = { lgpd: string | null; desconto: string | null }

/**
 * A ficha pode ser assinada aqui? Precisa da opção ligada e do e-mail
 * confirmado; quem trocou o e-mail do cadastro assina no gov.br, que prova o
 * CPF.
 */
export function assinaturaConfluirCabe(
  aceita: AssinaturaFicha | null,
  s: Pick<SolicitacaoPublica, "caminho" | "email" | "emailVerificado" | "situacao">
): boolean {
  return (
    aceita === "govbr_ou_confluir" &&
    s.situacao === "aguardando_assinatura" &&
    s.emailVerificado &&
    Boolean(s.email) &&
    (s.caminho === "cadastro" || s.caminho === "novo")
  )
}

/** O que a pessoa assina, em ordem fixa. Protocolo e situação mudam depois e ficam de fora. */
export function conteudoDaFicha(s: SolicitacaoPublica, termos: TermosDaFicha): unknown[] {
  return [
    s.nome,
    s.nome_social,
    (s.cpf ?? "").replace(/\D/g, ""),
    s.nascimento,
    s.sexo,
    s.email,
    s.telefone_1,
    s.telefone_2,
    s.endereco_cep,
    s.endereco_logradouro,
    s.endereco_numero,
    s.endereco_complemento,
    s.endereco_bairro,
    s.endereco_cidade,
    s.endereco_estado,
    s.empregadorNome,
    s.matricula,
    s.cargo,
    s.lotacao,
    s.admissao,
    termos.desconto,
    termos.lgpd,
  ]
}

export function hashDaFicha(conteudo: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(conteudo)).digest("hex")
}
