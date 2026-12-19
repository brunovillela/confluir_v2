/**
 * Arquivos aceitos nas listas lidas por IA (atualização de cadastros e
 * verificação de filiação): o `accept` do campo e o tipo que o armazenamento
 * aceita, quando o navegador não sabe dizer (CSV no Windows e .doc/.rtf às
 * vezes vêm sem tipo). Seguro para o client.
 */

export const ACEITA_LISTA =
  ".xlsx,.xls,.ods,.csv,.txt,.pdf,.docx,.doc,.odt,.rtf,application/pdf,image/jpeg,image/png,image/webp,image/gif"

const TIPOS: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  csv: "text/csv",
  txt: "text/plain",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  doc: "application/msword",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
}

/** Pela extensão, que é o que o armazenamento confere; senão o tipo do navegador. */
export function tipoDoArquivoLista(arquivo: File): string {
  const ext = arquivo.name.toLowerCase().split(".").pop() ?? ""
  return TIPOS[ext] ?? (arquivo.type || "application/octet-stream")
}
