import "server-only"

import type { SessaoPainel } from "@/lib/auth"
import { pendenciasSeparadasDoUsuario, type Pendencia } from "@/lib/db/pendencias"

/**
 * Lista de pendências com o instante (relógio do SERVIDOR, em ms) em que o
 * cálculo começou. É o carimbo que decide quem é mais nova quando duas fontes
 * disputam no navegador: o layout, a página do painel e a consulta periódica
 * (ver ContadoresProvider). Lista vazia vem com `em: 0` — perde para qualquer
 * outra. Lista incompleta (contagem cortada pelo tempo limite) vem com `em: 1`:
 * aparece se não houver nada, mas não toma o lugar de uma completa.
 */
export type PendenciasCarimbadas = {
  lista: Pendencia[]
  /** Filas de equipe que têm outro responsável: o bloco "Outras filas" da Caixa. */
  outras?: Pendencia[]
  em: number
}

export async function pendenciasCarimbadas(sessao: SessaoPainel): Promise<PendenciasCarimbadas> {
  const em = Date.now()
  const { minhas, outras, incompleta } = await pendenciasSeparadasDoUsuario(sessao)
  return { lista: minhas, outras, em: incompleta ? 1 : em }
}

export const SEM_PENDENCIAS: PendenciasCarimbadas = { lista: [], em: 0 }
