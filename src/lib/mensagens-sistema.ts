/**
 * Mensagens para quando uma parte do sistema não está pronta nesta instalação
 * (tabela ou coluna do banco ausente, chave de serviço não configurada).
 *
 * POR QUÊ: as telas diziam "Rode supabase/x.sql no SQL Editor" ou citavam
 * nomes de variável de ambiente — instruções de desenvolvedor que o usuário
 * não tem como seguir. O detalhe técnico fica no comentário do código ou no
 * log (console.error); a tela diz só o que aconteceu e a quem avisar.
 *
 * REGRA: texto de tela não cita arquivo .sql, migração, SQL Editor, nome de
 * tabela, coluna ou variável de ambiente. Use uma destas constantes.
 */

/** Parte do sistema que depende de uma atualização do banco ainda não aplicada. */
export const AVISO_INDISPONIVEL =
  "Esta parte do sistema ainda não está ativada nesta instalação. Avise o suporte do Confluir."

/** Mesmo caso, quando a tela já diz o nome da parte: "<parte> ainda não está ativada…". */
export function avisoIndisponivel(parte: string): string {
  return `${parte} ainda não está ativada nesta instalação. Avise o suporte do Confluir.`
}

/** Serviço externo sem configuração (e-mail, IA, Telegram, banco…). */
export function avisoServicoNaoConfigurado(servico: string): string {
  return `${servico} não está configurado nesta instalação. Avise o suporte do Confluir.`
}
