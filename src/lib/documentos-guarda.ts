import { TIPOS_REDIGIDOS } from "@/lib/documentos-constantes"
import { semAcento } from "@/lib/texto"

/**
 * Regras puras do envio em lote, do prazo de guarda e do descarte de
 * Ferramentas › Documentos. Quem decide se um arquivo pode sair é o banco
 * (fa_documentos_guarda); aqui ficam os textos e a leitura do que chega.
 */

// ── Prazo de guarda ──────────────────────────────────────────────────────────

export type Guarda = { tipo: "prazo"; meses: number } | { tipo: "permanente" } | null

/** "5 anos", "18 meses", "1 ano". */
export function mesesEmTexto(meses: number): string {
  if (meses % 12 === 0) return meses === 12 ? "1 ano" : `${meses / 12} anos`
  return meses === 1 ? "1 mês" : `${meses} meses`
}

export function guardaEmTexto(g: Guarda): string {
  if (!g) return "Prazo de guarda não definido"
  return g.tipo === "permanente" ? "Guarda permanente" : `Guarda de ${mesesEmTexto(g.meses)}`
}

/** O que veio do formulário da categoria. */
export function lerGuarda(tipo: string, numero: string, unidade: string): { guarda: Guarda } | { erro: string } {
  if (tipo === "permanente") return { guarda: { tipo: "permanente" } }
  if (tipo !== "prazo") return { guarda: null }
  if (!/^\d{1,4}$/.test(numero.trim())) return { erro: "Informe o prazo de guarda em número inteiro." }
  const meses = Number(numero) * (unidade === "meses" ? 1 : 12)
  if (meses < 1 || meses > 1200) return { erro: "O prazo de guarda vai de 1 mês a 100 anos." }
  return { guarda: { tipo: "prazo", meses } }
}

export type Impedimento = "processo" | "base" | "citada" | "externo" | "compartilhado" | "restrito"

export const ROTULO_IMPEDIMENTO: Record<Impedimento, string> = {
  processo: "Descarte suspenso",
  base: "Está na Base de informações",
  citada: "É citada por um documento controlado",
  externo: "O arquivo está fora do Confluir",
  compartilhado: "O mesmo arquivo serve a outra versão",
  restrito: "Restrito: só quem pode abrir decide",
}

// ── Envio em lote ────────────────────────────────────────────────────────────

export const MAXIMO_DO_LOTE = 50
export const DIAS_DO_LOTE = 30

export type SugestaoDoLote = {
  titulo: string
  categoriaIds: string[]
  inicio: string | null
  termino: string | null
  semVigencia: boolean
  /** O que o arquivo é, em uma linha, para conferir sem abrir. */
  resumo: string | null
  /** Parece um documento que a entidade controla (política, procedimento…). */
  tipo: string | null
}

/** "alvara_funcionamento-2026.pdf" → "alvara funcionamento 2026". */
export function tituloDoArquivo(nome: string): string {
  const limpo = nome.replace(/\.pdf$/i, "").replace(/(?<=\S)-(?=\S)/g, " ").replace(/[_\s]+/g, " ").trim().slice(0, 200)
  return limpo ? limpo.charAt(0).toUpperCase() + limpo.slice(1) : "Documento sem título"
}

export function dataValida(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null
  const d = new Date(`${v}T12:00:00Z`)
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return null
  const ano = Number(v.slice(0, 4))
  return ano >= 1900 && ano <= 2200 ? v : null
}

const linha = (v: unknown, teto: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\s]+/g, " ").trim().slice(0, teto).trim() || null : null

/** Confere o que a IA devolveu: categoria só das existentes (pelo número da lista), data só se existir no calendário. */
export function lerSugestaoDoLote(dados: Record<string, unknown> | null, nomeArquivo: string, categorias: { id: string }[]): SugestaoDoLote {
  const d = dados ?? {}
  const numeros = Array.isArray(d.categorias) ? d.categorias : []
  const inicio = dataValida(d.vigencia_inicio)
  let termino = dataValida(d.vigencia_termino)
  if (inicio && termino && termino < inicio) termino = null
  return {
    titulo: linha(d.titulo, 200) ?? tituloDoArquivo(nomeArquivo),
    categoriaIds: [...new Set(numeros.map((n) => categorias[Number(n) - 1]?.id).filter((x): x is string => Boolean(x)))].slice(0, 3),
    inicio,
    termino,
    semVigencia: !termino && d.sem_vigencia === true,
    resumo: linha(d.resumo, 300),
    tipo: (TIPOS_REDIGIDOS as string[]).includes(String(d.tipo)) ? String(d.tipo) : null,
  }
}

/** Título sem acento, número nem pontuação: "Alvará 2025" e "ALVARÁ - 2026" são o mesmo documento renovado. */
export function chaveDoTitulo(titulo: string): string {
  return semAcento(titulo).toLowerCase().replace(/[^a-z]+/g, " ").trim()
}

export function documentoParecido<T extends { nome: string }>(titulo: string, documentos: T[]): T | null {
  const chave = chaveDoTitulo(titulo)
  if (chave.length < 4) return null
  return documentos.find((d) => chaveDoTitulo(d.nome) === chave) ?? null
}
