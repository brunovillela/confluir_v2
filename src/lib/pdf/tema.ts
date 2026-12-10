/**
 * Cores dos PDFs (react-pdf não lê os tokens do globals.css). Antes cada
 * documento tinha a sua gama de cinzas (#444, #4b5563, #555, #6b7280, #777…);
 * agora ofício, extrato, RPA, aviso de férias, ordem de compra e os demais
 * saem com a mesma cara. Equivalem aos tokens do tema claro da interface.
 */
export const COR = {
  /** Texto principal. */
  texto: "#111827",
  /** Texto forte de apoio (subtítulos, rótulos de tabela). */
  forte: "#374151",
  /** Texto de apoio (legendas, dados secundários). */
  apoio: "#4b5563",
  /** Texto suave (notas, rodapés). */
  suave: "#6b7280",
  /** Texto apagado (marcas d'água, "—"). */
  apagado: "#9ca3af",
  /** Linhas e bordas de tabela. */
  linha: "#d1d5db",
  /** Linhas internas, mais leves. */
  linhaClara: "#e5e7eb",
  /** Fundo de cabeçalho de tabela e caixas. */
  fundo: "#f3f4f6",
  /** Navy da marca (títulos, faixas). */
  marca: "#091747",
  /** Laranja da marca (destaques). */
  destaque: "#ff5722",
  sucesso: "#15803d",
  atencao: "#b45309",
  erro: "#b91c1c",
  /** Fundo leve de erro (caixas de aviso). */
  erroFundo: "#fef2f2",
  info: "#1d4ed8",
} as const
