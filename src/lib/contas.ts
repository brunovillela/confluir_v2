import "server-only"
import { cpfConfiavel, grafiasDoCpf } from "@/lib/cpf"
import { emailsDeEnvio } from "@/lib/email-cadastro"
import { CONDICOES_EM_PROCESSO } from "@/lib/filiacao"
import { tenantAtual } from "@/lib/tenant"

import { createAdminClient } from "@/lib/supabase/admin"

export type EstadoForm = {
  erro?: string
  /** `name` do campo que causou o erro (components/ui/erro-no-campo). */
  campo?: string
  ok?: string
}

/**
 * Descrição legível de um erro do Supabase Auth, para LOG do servidor.
 *
 * Existe porque `error.message` às vezes chega vazio (`"{}"`) — é o caso da
 * falha de SMTP, justamente a que mais precisa de diagnóstico. O `status` é o
 * que separa os cenários: 500 = o provedor de email recusou (credencial,
 * remetente); 429 = limite de envio do projeto estourado.
 */
export function descreveErroAuth(erro: {
  message?: string
  status?: number
  code?: string
}): string {
  const partes = [
    erro.status ? `HTTP ${erro.status}` : null,
    erro.code || null,
    erro.message && erro.message !== "{}" ? erro.message : null,
  ].filter(Boolean)
  return partes.length ? partes.join(" · ") : "erro sem detalhe do provedor"
}

/**
 * Modelo de identidade do filiado: o CPF é o identificador único da pessoa.
 * A tabela `filiacoes` tem em média ~3 registros por CPF (histórico de
 * filiações migrado do Bubble) — os registros são agregados aqui e tratados
 * como UMA pessoa. A conta de acesso (Supabase Auth) guarda o CPF em
 * `auth_identidades` (lib/auth-identidade.ts), e a sessão do portal resolve
 * os dados a partir dele.
 */
export type Filiado = {
  cpf: string
  nome_completo: string | null
  email: string | null
  /**
   * Todos os e-mails do cadastro (pessoais primeiro, sem repetição, em
   * minúsculas). A identidade aceita qualquer um deles como prova.
   */
  emails: string[]
  /** Registro de filiação mais recente (para telas de detalhe). */
  filiacaoId: string
  /** Quantidade de registros de filiação agregados. */
  registros: number
  /**
   * Algum registro da pessoa tem filiacao_condicao = 'Ativo'. Portal e
   * votação exigem filiação ativa (regra do Bubble — Filiação Condição).
   */
  ativo: boolean
  /**
   * Sem cadastro Ativo, mas com filiação, filiação coletiva ou desfiliação em
   * andamento: entra só na página de acompanhamento do portal (item 24).
   */
  emProcesso: boolean
}

/** Busca a pessoa filiada pelo CPF (sem máscara), agregando os registros. */
export async function buscarFiliadoPorCpf(
  cpfLimpo: string
): Promise<Filiado | null> {
  const cpf = cpfConfiavel(cpfLimpo)
  if (!cpf) return null
  const admin = await createAdminClient()
  const { data } = await admin
    .from("filiacoes")
    .select(
      "id, nome_completo, email_pessoal, email_corporativo, filiacao_condicao, updated_at"
    )
    .in("cpf", grafiasDoCpf(cpf))
    .eq("emp_proprietaria_id", await tenantAtual())
    .not("filiacao_excluida", "is", true)
    .order("updated_at", { ascending: false, nullsFirst: false })

  if (!data || data.length === 0) return null

  // E-mails pela régua de lib/email-cadastro.ts: erro óbvio de digitação
  // corrigido e o que não é e-mail fora (27/11/2026 — "hotmail..com" fazia o
  // código sumir sem aviso).
  const email =
    data.map((f) => emailsDeEnvio([f.email_pessoal, f.email_corporativo])[0]).find(Boolean) ?? null
  const nome = data.map((f) => f.nome_completo).find(Boolean) ?? null
  const emails = emailsDeEnvio([...data.map((f) => f.email_pessoal), ...data.map((f) => f.email_corporativo)])

  return {
    cpf: cpfLimpo,
    nome_completo: nome,
    email,
    emails,
    filiacaoId: data[0].id,
    registros: data.length,
    ativo: data.some((f) => f.filiacao_condicao === "Ativo"),
    emProcesso:
      !data.some((f) => f.filiacao_condicao === "Ativo") &&
      data.some((f) => CONDICOES_EM_PROCESSO.has(String(f.filiacao_condicao ?? ""))),
  }
}

/** joao.silva@gmail.com → j•••••••••@g•••••.com */
/**
 * Máscara média, para a pessoa reconhecer o e-mail sem que ele fique exposto
 * (oposição do filiado, 30/10/2026): "joaosilva@gmail.com" → "jo***a@gm***.com".
 */
export function mascararEmailMedio(email: string): string {
  const [usuario, dominio] = email.trim().toLowerCase().split("@")
  if (!usuario || !dominio) return "***"
  const local =
    usuario.length <= 3 ? `${usuario[0]}***` : `${usuario.slice(0, 2)}***${usuario.slice(-1)}`
  const [nome, ...resto] = dominio.split(".")
  const meio = nome.length <= 2 ? `${nome[0] ?? ""}***` : `${nome.slice(0, 2)}***`
  return `${local}@${meio}${resto.length ? "." + resto.join(".") : ""}`
}

export function mascararEmail(email: string): string {
  const [usuario, dominio] = email.split("@")
  if (!dominio) return "•••"
  const [nome, ...resto] = dominio.split(".")
  const mascarar = (s: string) =>
    s.length <= 1 ? s : s[0] + "•".repeat(Math.min(s.length - 1, 8))
  return `${mascarar(usuario)}@${mascarar(nome)}${resto.length ? "." + resto.join(".") : ""}`
}
