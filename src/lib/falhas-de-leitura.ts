import "server-only"

import { unstable_rethrow } from "next/navigation"

/**
 * Leituras de apoio de uma página (revisão da Filiação, item 37): a falha de
 * uma não derruba a página, mas também não vira "nada a mostrar" — a seção
 * entra na lista de `falhas`, mostrada por <FalhaDeLeitura>.
 *
 * Só para o que é complemento da tela. A leitura principal deve lançar o erro
 * (a tela de erro do painel explica e oferece tentar de novo).
 */
export function leiturasDaPagina(onde: string) {
  const falhas: string[] = []
  return {
    falhas,
    /** `secao` é o que o usuário vê ("depósitos achados no extrato"). */
    async ler<T>(secao: string, leitura: Promise<T>, reserva: T): Promise<T> {
      try {
        return await leitura
      } catch (e) {
        unstable_rethrow(e)
        console.error(`[${onde}] ${secao}:`, e instanceof Error ? e.message : e)
        falhas.push(secao)
        return reserva
      }
    },
  }
}
