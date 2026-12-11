/**
 * Cache em memória (por instância) para leituras pesadas chamadas com
 * frequência, como as dos contadores do painel, que rodam a cada 60 s em cada
 * aba. Ele protege o banco da avalanche que o derrubou em 04/12 e em
 * 10–11/12/2026.
 *
 * Como era: com o cache vencido, cada pedido simultâneo fazia a sua própria
 * leitura completa. Com o banco lento, as leituras estouravam o tempo limite,
 * nada ia para o cache e o pedido seguinte começava tudo de novo, até o banco
 * cair.
 *
 * Como fica:
 * 1. Pedidos simultâneos da mesma chave esperam a MESMA leitura.
 * 2. Se a leitura falha, vale o último resultado bom. Uma nova tentativa só
 *    acontece depois de `pausaAposFalhaMs`. Sem resultado bom, o erro se
 *    repete durante a pausa sem ir ao banco.
 * 3. `invalidar()` descarta o cache. Uma leitura que já estava em andamento
 *    termina, mas o resultado dela não é guardado, porque pode ser anterior à
 *    mudança.
 */
export type LeituraProtegida<T> = {
  ler(chave: string, calcular: () => Promise<T>): Promise<T>
  invalidar(): void
}

export function leituraProtegida<T>(opcoes: {
  nome: string
  validadeMs: number
  pausaAposFalhaMs?: number
}): LeituraProtegida<T> {
  const pausa = opcoes.pausaAposFalhaMs ?? 2 * 60_000
  const cache = new Map<string, { expira: number; valor: T }>()
  const ultimoBom = new Map<string, T>()
  const falhas = new Map<string, { ate: number; erro: unknown }>()
  const emAndamento = new Map<string, Promise<T>>()
  let geracao = 0

  return {
    ler(chave, calcular) {
      const agora = Date.now()
      const guardado = cache.get(chave)
      if (guardado && guardado.expira > agora) return Promise.resolve(guardado.valor)

      const reserva = ultimoBom.get(chave)
      const falha = falhas.get(chave)
      if (falha && falha.ate > agora) {
        return reserva !== undefined ? Promise.resolve(reserva) : Promise.reject(falha.erro)
      }

      const andando = emAndamento.get(chave)
      if (andando) return andando

      const minhaGeracao = geracao
      const leitura = Promise.resolve()
        .then(calcular)
        .then(
          (valor) => {
            if (minhaGeracao === geracao) {
              cache.set(chave, { expira: Date.now() + opcoes.validadeMs, valor })
              ultimoBom.set(chave, valor)
              falhas.delete(chave)
            }
            return valor
          },
          (erro: unknown) => {
            if (minhaGeracao === geracao) falhas.set(chave, { ate: Date.now() + pausa, erro })
            console.error(`[${opcoes.nome}] leitura falhou; nova tentativa em ${Math.round(pausa / 1000)} s`, erro)
            if (reserva !== undefined) return reserva
            throw erro
          }
        )
        .finally(() => {
          if (emAndamento.get(chave) === leitura) emAndamento.delete(chave)
        })
      emAndamento.set(chave, leitura)
      return leitura
    },
    invalidar() {
      geracao++
      cache.clear()
      falhas.clear()
      emAndamento.clear()
    },
  }
}
