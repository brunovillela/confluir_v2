import { AsyncLocalStorage } from "node:async_hooks"

/**
 * TEMPO LIMITE DAS LEITURAS de um trecho do sistema (28/12/2026).
 *
 * POR QUÊ: quando a conexão com o banco cai em silêncio, a leitura enviada
 * nela fica cerca de 75 s esperando uma resposta que não vem. As contagens da
 * caixa de entrada rodam em toda página do painel, então uma só segurava tudo.
 *
 * COMO: dentro de `comLimiteDeLeitura`, toda leitura (GET/HEAD) dos clientes de
 * `createAdminClient()`, inclusive os criados nas funções chamadas, é cortada
 * no limite. Cortar fecha a conexão morta; o cliente do Supabase repete a
 * leitura em outra (ele repete GET/HEAD que falham na rede). Só uma repetição:
 * com o banco fora do ar, insistir aumentaria a carga. Escrita não é cortada.
 */

type Limite = { ms: number; estourou: boolean }

const contexto = new AsyncLocalStorage<Limite>()

/** Roda `fn` com limite por leitura; `estourou` diz se algo ficou sem resposta. */
export async function comLimiteDeLeitura<T>(ms: number, fn: () => Promise<T>): Promise<{ valor: T; estourou: boolean }> {
  const limite: Limite = { ms, estourou: false }
  const valor = await contexto.run(limite, fn)
  return { valor, estourou: limite.estourou }
}

/** O fetch do cliente: igual ao normal fora de `comLimiteDeLeitura`. */
export async function fetchLimitado(entrada: RequestInfo | URL, init: RequestInit = {}, base: typeof fetch = fetch): Promise<Response> {
  const limite = contexto.getStore()
  const metodo = (init.method ?? "GET").toUpperCase()
  if (!limite || (metodo !== "GET" && metodo !== "HEAD")) return base(entrada, init)
  const prazo = AbortSignal.timeout(limite.ms)
  try {
    return await base(entrada, { ...init, signal: init.signal ? AbortSignal.any([init.signal, prazo]) : prazo })
  } catch (e) {
    // Na repetição (o cliente marca com X-Retry-Count), AbortError encerra; na
    // primeira, o TimeoutError faz o cliente repetir.
    if (prazo.aborted && new Headers(init.headers).has("X-Retry-Count")) {
      limite.estourou = true
      throw new DOMException("Leitura sem resposta no tempo limite.", "AbortError")
    }
    throw e
  }
}

/** Teto de uma conta inteira (várias leituras, funções do banco): sem resposta, null. */
export async function comTeto<T>(ms: number, conta: Promise<T>, aoEstourar: () => void): Promise<T | null> {
  let relogio: ReturnType<typeof setTimeout> | undefined
  const fim = new Promise<null>((resolve) => {
    relogio = setTimeout(() => {
      const limite = contexto.getStore()
      if (limite) limite.estourou = true
      aoEstourar()
      resolve(null)
    }, ms)
  })
  try {
    return await Promise.race([conta, fim])
  } finally {
    clearTimeout(relogio)
  }
}
