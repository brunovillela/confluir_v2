/**
 * Erro do banco (Supabase/PostgREST/Postgres) ou de rede traduzido para quem
 * usa o sistema.
 *
 * POR QUÊ: as telas mostravam `error.message` cru — "duplicate key value
 * violates unique constraint …", "JWT expired", "fetch failed". Aqui:
 *  - erros conhecidos do banco viram uma frase que diz o que fazer;
 *  - a mensagem que NÓS escrevemos (raise exception das funções do banco,
 *    código P0001, e os `throw new Error("…")` em português do código) passa
 *    como está — ela já é para o usuário;
 *  - o resto vira um aviso genérico, e o original vai para o log.
 *
 * Uso: `{ erro: `Não foi possível salvar: ${mensagemErro(error)}` }` ou
 * `{ erro: mensagemErro(error) }`. Sem dependências de servidor: serve também
 * em componente cliente.
 */

export const ERRO_GENERICO =
  "Aconteceu um erro inesperado. Tente de novo; se continuar, avise o suporte do Confluir."

type ErroLike = { code?: unknown; message?: unknown; details?: unknown; hint?: unknown }

/** Códigos do Postgres e do PostgREST → frase para o usuário. */
const POR_CODIGO: Record<string, string> = {
  "23505": "Já existe um registro com esses dados.",
  "23503": "Este registro está ligado a outros e não pode ser alterado ou excluído assim.",
  "23502": "Falta preencher um campo obrigatório.",
  "23514": "Algum valor informado não é aceito.",
  "22P02": "Algum valor está em formato inválido.",
  "22001": "Algum texto passou do tamanho permitido.",
  "22003": "Algum número está fora do limite permitido.",
  "22007": "Alguma data ou hora está em formato inválido.",
  "22008": "Alguma data ou hora está fora do intervalo permitido.",
  "42501": "Sua conta não tem permissão para esta ação.",
  "57014": "A operação demorou demais e foi interrompida. Tente de novo.",
  "40001": "Outra pessoa alterou os mesmos dados ao mesmo tempo. Tente de novo.",
  "40P01": "Outra pessoa alterou os mesmos dados ao mesmo tempo. Tente de novo.",
  "53300": "O sistema está com muitos acessos agora. Tente de novo em instantes.",
  PGRST116: "O registro não foi encontrado — talvez já tenha sido excluído.",
  PGRST301: "Sua sessão expirou. Entre de novo e repita a ação.",
  PGRST302: "Sua sessão expirou. Entre de novo e repita a ação.",
  PGRST303: "Sua sessão expirou. Entre de novo e repita a ação.",
}

/** Trechos típicos de mensagem técnica (em inglês ou de infraestrutura). */
const TECNICO =
  /violates|constraint|duplicate key|relation "|column "|does not exist|syntax error|invalid input|null value|permission denied|row-level security|JWT|PGRST|fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket|network|timeout|Failed to|Cannot read|undefined|is not a function|Unexpected token|schema cache|Bucket not found|The resource|payload|status code|\bSQL\b|supabase|postgres/i

/** Mensagem de rede: o navegador ou o servidor não alcançou o banco. */
const REDE = /fetch failed|ECONN|ETIMEDOUT|ENOTFOUND|socket|network|Failed to fetch/i

function texto(v: unknown): string {
  return typeof v === "string" ? v : ""
}

/**
 * Frase para mostrar na tela a partir de um erro qualquer. Nunca devolve
 * string vazia.
 */
export function mensagemErro(erro: unknown): string {
  if (erro === null || erro === undefined) return ERRO_GENERICO
  if (typeof erro === "string") return pareceTecnico(erro) ? registrar(erro) : erro
  if (typeof erro !== "object") return ERRO_GENERICO

  const e = erro as ErroLike
  const codigo = texto(e.code)
  const msg = texto(e.message).trim()

  // Exceção levantada pelas nossas funções do banco: já é para o usuário.
  if (codigo === "P0001" && msg && !pareceTecnico(msg)) return msg

  const traduzida = POR_CODIGO[codigo]
  if (traduzida) {
    registrar(erro)
    return traduzida
  }
  if (REDE.test(msg)) {
    registrar(erro)
    return "Não foi possível falar com o servidor. Confira a conexão e tente de novo."
  }
  if (msg && !pareceTecnico(msg)) return msg
  return registrar(erro)
}

export function pareceTecnico(msg: string): boolean {
  return TECNICO.test(msg)
}

/** Guarda o erro original no log e devolve o aviso genérico. */
function registrar(erro: unknown): string {
  console.error("[erro técnico escondido da tela]", erro)
  return ERRO_GENERICO
}

/**
 * O texto ORIGINAL do erro, para lógica (reconhecer "already registered",
 * "does not exist"…) — nunca para mostrar na tela.
 */
export function textoDoErro(erro: unknown): string {
  if (typeof erro === "string") return erro
  if (erro && typeof erro === "object" && typeof (erro as ErroLike).message === "string") {
    return (erro as { message: string }).message
  }
  return ""
}
