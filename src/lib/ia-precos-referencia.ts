/**
 * PREÇOS DE REFERÊNCIA DA IA (Gestão, 29/11/2026). Os preços oficiais da API
 * da OpenAI (tabela padrão, US$ por 1 milhão de tokens), para o custo sair
 * estimado desde o primeiro dia — sem a Gestão copiar a tabela. Valem quando a
 * entidade não informou preço próprio para o modelo; o preço informado na
 * Gestão sempre vence (contrato com desconto, câmbio, modelo novo).
 *
 * Conferidos em https://developers.openai.com/api/docs/pricing na data de
 * PRECOS_REFERENCIA_CONFERIDOS_EM. Ao mudar a tabela, atualize a data.
 * Sem `server-only`: testada em tests/unidade/gestao-ia.spec.ts.
 */

export type PrecoReferencia = { entrada: number; cache: number | null; saida: number }

export const PRECOS_REFERENCIA_CONFERIDOS_EM = "2026-11-29"
export const PRECOS_REFERENCIA_FONTE = "https://developers.openai.com/api/docs/pricing"

export const PRECOS_REFERENCIA: Record<string, PrecoReferencia> = {
  // Contexto até 272 mil tokens de entrada (acima disso a OpenAI cobra o dobro; o sistema não chega lá).
  "gpt-5.5": { entrada: 5, cache: 0.5, saida: 30 },
  "gpt-5.4-mini": { entrada: 0.75, cache: 0.075, saida: 4.5 },
  "gpt-5.4-nano": { entrada: 0.2, cache: 0.02, saida: 1.25 },
}

/** Preço de referência do modelo; aceita o nome com data (ex.: gpt-5.4-mini-2026-03-05). */
export function precoDeReferencia(modelo: string | null | undefined): PrecoReferencia | null {
  if (!modelo) return null
  const m = modelo.trim().toLowerCase()
  return PRECOS_REFERENCIA[m] ?? PRECOS_REFERENCIA[m.replace(/-\d{4}-\d{2}-\d{2}$/, "")] ?? null
}

/** Modelo padrão da plataforma (MODELO_IA no ambiente o troca; ver lib/ia.ts). */
export const MODELO_IA_PADRAO = "gpt-5.5"
