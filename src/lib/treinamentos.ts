/** Treinamentos: regras puras, usadas nas telas, no servidor e nos testes. */

export type SituacaoTurma = "prevista" | "realizada" | "cancelada"
export const SELO_TURMA: Record<SituacaoTurma, { rotulo: string; tom: "info" | "success" | "outline" }> = {
  prevista: { rotulo: "Prevista", tom: "info" },
  realizada: { rotulo: "Realizada", tom: "success" },
  cancelada: { rotulo: "Cancelada", tom: "outline" },
}

/**
 * Registros vencidos que a mesma pessoa já renovou: há outro do mesmo
 * treinamento em dia, ou um que venceu depois. Só o mais recente conta.
 */
export function vencidosRenovados(registros: { id: string; chave: string; validoAte: string | null; vencido: boolean }[]): Set<string> {
  const melhor = new Map<string, { id: string; peso: string }>()
  for (const r of registros) {
    const peso = r.vencido ? (r.validoAte ?? "") : "~" // em dia pesa mais que qualquer data
    const atual = melhor.get(r.chave)
    if (!atual || peso > atual.peso) melhor.set(r.chave, { id: r.id, peso })
  }
  return new Set(registros.filter((r) => r.vencido && melhor.get(r.chave)!.id !== r.id).map((r) => r.id))
}

export type ConteudoTreinamento = {
  publico_alvo: string | null
  objetivos: string | null
  conteudo: string | null
  metodologia: string | null
  avaliacao: string | null
}

export const CAMPOS_CONTEUDO: { nome: keyof ConteudoTreinamento; rotulo: string; dica: string }[] = [
  { nome: "publico_alvo", rotulo: "Público-alvo", dica: "Para quem é este treinamento." },
  { nome: "objetivos", rotulo: "Objetivos de aprendizagem", dica: "O que a pessoa deve saber fazer ao final." },
  { nome: "conteudo", rotulo: "Conteúdo programático", dica: "Um assunto por linha, começando com um traço." },
  { nome: "metodologia", rotulo: "Metodologia", dica: "Presencial ou a distância, aula, prática, material." },
  { nome: "avaliacao", rotulo: "Avaliação e certificação", dica: "Como a pessoa é avaliada e o que precisa para receber o certificado." },
]
