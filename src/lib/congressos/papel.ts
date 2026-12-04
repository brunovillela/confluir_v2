/**
 * Congressos — papel como reserva (Fase 12): regras puras.
 *
 * A folha em papel (lista de presença, folha de assinaturas da moção, boletim
 * da urna, relatório do grupo) continua valendo e é lançada depois; a foto ou
 * o PDF dela fica anexado como prova. Aqui: o tipo e o caminho do arquivo,
 * a hora de entrada da lista lançada depois, o resumo do lote e o que foi
 * lançado do papel sem a folha anexada.
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

export type TipoAnexo = "presenca" | "mocao" | "urna" | "grupo"

export const ROTULO_TIPO_ANEXO: Record<TipoAnexo, string> = {
  presenca: "Lista de presença",
  mocao: "Folha de assinaturas",
  urna: "Boletim da urna",
  grupo: "Relatório do grupo",
}

export const TIPOS_ANEXO: TipoAnexo[] = ["presenca", "mocao", "urna", "grupo"]

/** Quem vê e anexa cada tipo (permissão principal e as que também servem). */
export const PERMISSAO_DO_ANEXO: Record<TipoAnexo, [string, string[]]> = {
  presenca: ["congressos_credenciamento", ["congressos_gestao"]],
  mocao: ["congressos_relatoria", ["congressos_gestao"]],
  urna: ["congressos_relatoria", ["congressos_gestao"]],
  grupo: ["congressos_relatoria", ["congressos_gestao"]],
}

export const MIME_ANEXO: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
}

export const LIMITE_ANEXO = 10 * 1024 * 1024

/**
 * Caminho no bucket: tenant/congresso/tipo/hora-sufixo.ext. Nunca contém
 * "assinad" (o proxy do Storage não reduz arquivo com isso no caminho).
 */
export function caminhoDoAnexo(d: { tenantId: string; congressoId: string; tipo: TipoAnexo; mime: string; agora: Date; sufixo: string }): string | null {
  const ext = MIME_ANEXO[d.mime]
  if (!ext) return null
  const limpo = d.sufixo.replace(/[^a-z0-9]/gi, "").slice(0, 12).toLowerCase() || "x"
  return `${d.tenantId}/${d.congressoId}/${d.tipo}/${d.agora.getTime()}-${limpo}.${ext}`
}

/** A folha anexada refere-se a outra versão do texto da moção? */
export function folhaDeOutraVersao(versaoDaFolha: number | null, versaoAtual: number): boolean {
  return versaoDaFolha != null && versaoDaFolha !== versaoAtual
}

const DIA = 86400000

/**
 * Hora de entrada das presenças da lista em papel. Vazia = início da sessão.
 * Não pode estar no futuro nem antes de 1 dia do início da sessão (erro de
 * digitação); a lista pode ser lançada dias depois.
 */
export function entradaDaLista(d: { informada: string | null; inicioSessao: string | null; agora: Date }): { entrada: string } | { erro: string } {
  const bruto = d.informada?.trim() || d.inicioSessao
  if (!bruto) return { erro: "Informe a hora de entrada da lista (a sessão não tem horário)." }
  const t = Date.parse(bruto)
  if (Number.isNaN(t)) return { erro: "Hora de entrada inválida." }
  if (t > d.agora.getTime() + 5 * 60000) return { erro: "A hora de entrada não pode estar no futuro." }
  if (d.inicioSessao) {
    const ini = Date.parse(d.inicioSessao)
    if (!Number.isNaN(ini) && t < ini - DIA) return { erro: "A hora de entrada é mais de um dia antes do início da sessão: confira a data." }
  }
  return { entrada: new Date(t).toISOString() }
}

export type ResultadoLinhaLote = { nome?: string; erro?: string; jaEstava?: boolean }

/** Conta o que o lote fez e junta as recusas (pessoa e motivo) para mostrar. */
export function resumoDoLote(rs: ResultadoLinhaLote[]): { lancadas: number; jaPresentes: number; recusadas: { nome: string; motivo: string }[]; texto: string } {
  const lancadas = rs.filter((r) => !r.erro && !r.jaEstava).length
  const jaPresentes = rs.filter((r) => !r.erro && r.jaEstava).length
  const recusadas = rs.filter((r) => r.erro).map((r) => ({ nome: r.nome ?? "?", motivo: r.erro as string }))
  const partes = [`${lancadas} presença(s) lançada(s)`]
  if (jaPresentes) partes.push(`${jaPresentes} já estava(m) registrada(s)`)
  if (recusadas.length) partes.push(`${recusadas.length} recusada(s)`)
  return { lancadas, jaPresentes, recusadas, texto: partes.join(" · ") + "." }
}

export type FaltaDoPapel = { tipo: TipoAnexo; alvoId: string; texto: string }

/**
 * O que foi lançado do papel sem a folha anexada: sessão com presença em
 * papel e sem lista anexada; moção com assinatura em papel na versão atual
 * e sem folha dessa versão; urna apurada sem boletim (só em eleição que vota
 * em urna: na eleição por crachá não há boletim de urna a cobrar).
 */
export function faltasDoPapel(d: {
  sessoes: { id: string; nome: string; presencasPapel: number; anexos: number }[]
  mocoes: { id: string; numero: number; versao: number; assinaturasPapel: number; versoesComFolha: number[] }[]
  /** porUrna: a eleição vota em urna de papel (falso = crachá: não há boletim de urna a cobrar). */
  urnas: { id: string; nome: string; apurada: boolean; anexos: number; porUrna?: boolean }[]
}): FaltaDoPapel[] {
  const faltas: FaltaDoPapel[] = []
  for (const s of d.sessoes)
    if (s.presencasPapel > 0 && s.anexos === 0)
      faltas.push({ tipo: "presenca", alvoId: s.id, texto: `${s.nome}: ${s.presencasPapel} presença(s) lançada(s) do papel sem a lista anexada.` })
  for (const m of d.mocoes)
    if (m.assinaturasPapel > 0 && !m.versoesComFolha.includes(m.versao))
      faltas.push({ tipo: "mocao", alvoId: m.id, texto: `Moção ${m.numero}: ${m.assinaturasPapel} assinatura(s) em papel sem a folha da versão ${m.versao} anexada.` })
  for (const u of d.urnas)
    if (u.porUrna !== false && u.apurada && u.anexos === 0) faltas.push({ tipo: "urna", alvoId: u.id, texto: `${u.nome}: apurada sem o boletim anexado.` })
  return faltas
}

/**
 * Quem entra na lista de presença em papel de uma sessão: credenciado,
 * confirmado e não credenciado para participar a distância. É a regra que a
 * porta aplica ao lançar a lista (registrarPresenca recusa a credencial
 * "distancia" em todo meio que não seja o virtual; a sessão não tem regra de
 * local própria). A tela que lança e o PDF da sessão usam o mesmo filtro,
 * para a numeração das duas bater.
 */
export function assinaListaEmPapel(p: { credenciadoEm: string | null; situacao: string; modalidade: string | null }): boolean {
  return !!p.credenciadoEm && p.situacao === "confirmado" && p.modalidade !== "distancia"
}

/**
 * Ordem da lista impressa (por base, "Sem base" no fim, nomes em ordem
 * alfabética) com o número de cada linha — a tela de lançamento usa a mesma,
 * para marcar seguindo a folha.
 */
export function ordemDaLista<T extends { nome: string; base: string | null }>(pessoas: T[]): { base: string; linhas: (T & { n: number })[] }[] {
  const SEM = "Sem base"
  const grupos = new Map<string, T[]>()
  for (const p of pessoas) {
    const b = p.base?.trim() || SEM
    grupos.set(b, [...(grupos.get(b) ?? []), p])
  }
  let n = 0
  return [...grupos.entries()]
    .sort(([a], [b]) => (a === SEM ? 1 : b === SEM ? -1 : a.localeCompare(b, "pt-BR")))
    .map(([base, lista]) => ({
      base,
      linhas: [...lista].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")).map((p) => ({ ...p, n: ++n })),
    }))
}
