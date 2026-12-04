/**
 * A CONTA DO SALDO DO BANCO DE HORAS E A CASCATA ENTRE REMESSAS (Onda 4 da
 * varredura do ponto, 04/12/2026). Módulo puro.
 *
 * Antes, a conta "anterior + realizadas − pagas" estava escrita em cinco
 * lugares (horas digitadas, recálculo pelas marcações, importação do PDF,
 * horas pagas do contracheque e cascata), e a cascata não tinha teste. Agora
 * todos usam `saldoRemanescente`, e a cascata (`planoDaCascata`) é testada.
 */

import { zeradoEntre, type AcertoDaPessoa } from "@/lib/ponto-acertos"

const duasCasas = (v: number) => Math.round(v * 100) / 100

/**
 * Saldo remanescente de uma faixa: anterior + realizadas − pagas, com duas
 * casas. Sem nenhum dos três (tudo vazio), null — "sem base", não zero.
 */
export function saldoRemanescente(anterior: number | null, realizadas: number | null, pagas: number | null): number | null {
  if (anterior === null && realizadas === null && pagas === null) return null
  return duasCasas((anterior ?? 0) + (realizadas ?? 0) - (pagas ?? 0))
}

export type RemessaDaCascata = { id: string; competencia: string; nome: string; finalizada: boolean }

export type RegistroDaCascata = {
  id: string
  realizadas70: number | null
  pagas70: number | null
  realizadas100: number | null
  pagas100: number | null
}

export type PassoDaCascata = {
  registroId: string
  remessa: RemessaDaCascata
  saldo_remessa_anterior_70: number | null
  saldo_remessa_anterior_100: number | null
  saldo_remanescente_70: number | null
  saldo_remanescente_100: number | null
}

export type PlanoDaCascata = {
  passos: PassoDaCascata[]
  /** Remessa finalizada em que a cadeia parou (nada dela em diante muda). */
  paradaEm: RemessaDaCascata | null
  /** Competência do acerto que zera as duas faixas, onde a cadeia parou. */
  paradaNoAcerto: string | null
}

/**
 * Os saldos das remessas seguintes de uma pessoa, em ordem, a partir do saldo
 * de partida (`base`: o remanescente do registro de onde a cadeia sai, ou
 * null sem nenhum). Para na primeira remessa finalizada; um acerto zera a
 * faixa e, se zera as duas, a cadeia para nele — salvo `atravessarAcertos`
 * (lançar ou desfazer o próprio acerto).
 */
export function planoDaCascata(p: {
  /** As remessas DEPOIS da de partida, em ordem de competência. */
  depois: RemessaDaCascata[]
  registros: Map<string, RegistroDaCascata>
  /** Competência do registro de partida (null: a pessoa não aparece antes). */
  competenciaBase: string | null
  base: { saldo70: number | null; saldo100: number | null }
  acertos: AcertoDaPessoa[]
  atravessarAcertos?: boolean
}): PlanoDaCascata {
  let anterior = p.competenciaBase
  let saldo70 = p.base.saldo70
  let saldo100 = p.base.saldo100
  const passos: PassoDaCascata[] = []
  for (const rem of p.depois) {
    const reg = p.registros.get(rem.id)
    if (!reg) continue
    if (rem.finalizada) return { passos, paradaEm: rem, paradaNoAcerto: null }
    const zerado = zeradoEntre(p.acertos, anterior, rem.competencia)
    if (zerado.faixa1 && zerado.faixa2 && !p.atravessarAcertos) {
      return { passos, paradaEm: null, paradaNoAcerto: zerado.acerto?.competencia ?? null }
    }
    if (zerado.faixa1) saldo70 = 0
    if (zerado.faixa2) saldo100 = 0
    anterior = rem.competencia
    const rem70 = saldoRemanescente(saldo70, reg.realizadas70, reg.pagas70)
    const rem100 = saldoRemanescente(saldo100, reg.realizadas100, reg.pagas100)
    passos.push({
      registroId: reg.id,
      remessa: rem,
      saldo_remessa_anterior_70: saldo70,
      saldo_remessa_anterior_100: saldo100,
      saldo_remanescente_70: rem70,
      saldo_remanescente_100: rem100,
    })
    saldo70 = rem70
    saldo100 = rem100
  }
  return { passos, paradaEm: null, paradaNoAcerto: null }
}
