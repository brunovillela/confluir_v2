/**
 * Saúde dos cadastros POR FONTE PAGADORA (08/12/2026): a mesma varredura dos
 * cadastros pendentes, agrupada pela fonte do vínculo corrente de cada filiado
 * ativo — para ver se a origem das pendências está em alguma fonte.
 *
 * Cada ativo conta UMA vez, na fonte do vínculo corrente (o aberto mais
 * recente): é nesse vínculo que a varredura confere os campos, então as faltas
 * do vínculo pertencem à fonte mostrada. Quem não tem vínculo em aberto e
 * quem tem vínculo sem fonte ficam em grupos próprios.
 *
 * Puro (sem banco): a varredura em lib/db/filiacao-cadastros-pendentes.ts
 * monta os itens; a tela calcula percentuais e participação.
 */

/** Grupo de quem não tem vínculo em aberto. */
export const GRUPO_SEM_VINCULO = "sem-vinculo"
/** Grupo de quem tem vínculo em aberto sem fonte pagadora. */
export const GRUPO_SEM_FONTE = "sem-fonte"

export const ROTULO_GRUPO_ESPECIAL: Record<string, string> = {
  [GRUPO_SEM_VINCULO]: "Sem vínculo em aberto",
  [GRUPO_SEM_FONTE]: "Vínculo sem fonte pagadora",
}

export type ItemSaudeFonte = {
  /** Id da fonte do vínculo corrente, ou um dos grupos especiais. */
  grupo: string
  /** Tipos de pendência (só os configurados como pendência). */
  tipos: readonly string[]
  /** Campos do vínculo corrente que faltam como pendência (chaves `v_*`). */
  faltasVinculo: readonly string[]
  /** Tem ao menos um apontamento. */
  apontamento: boolean
  /** Tem vínculo em aberto em mais de uma fonte. */
  variasFontes: boolean
}

export type ResumoFonte = {
  grupo: string
  ativos: number
  /** Sem nenhuma pendência (apontamento não conta). */
  completos: number
  pendentes: number
  comApontamento: number
  /** Cadastros com cada tipo de pendência. */
  porTipo: Record<string, number>
  /** Cadastros com cada campo do vínculo faltando. */
  porCampoVinculo: Record<string, number>
  /** Ativos deste grupo com vínculo em aberto também em outra fonte. */
  comOutraFonte: number
  /** Pendentes cuja ÚNICA pendência é a ficha de filiação do vínculo (saúde sem a ficha). */
  soFicha: number
}

/** Agrupa os ativos por fonte; ordem: mais pendentes primeiro, depois mais ativos. */
export function resumirPorFonte(itens: readonly ItemSaudeFonte[]): ResumoFonte[] {
  const grupos = new Map<string, ResumoFonte>()
  for (const item of itens) {
    let r = grupos.get(item.grupo)
    if (!r) {
      r = {
        grupo: item.grupo,
        ativos: 0,
        completos: 0,
        pendentes: 0,
        comApontamento: 0,
        porTipo: {},
        porCampoVinculo: {},
        comOutraFonte: 0,
        soFicha: 0,
      }
      grupos.set(item.grupo, r)
    }
    r.ativos++
    if (item.tipos.length > 0) r.pendentes++
    else r.completos++
    if (item.apontamento) r.comApontamento++
    if (item.variasFontes) r.comOutraFonte++
    if (soFaltaAFicha(item)) r.soFicha++
    for (const t of new Set(item.tipos)) r.porTipo[t] = (r.porTipo[t] ?? 0) + 1
    for (const c of new Set(item.faltasVinculo)) r.porCampoVinculo[c] = (r.porCampoVinculo[c] ?? 0) + 1
  }
  return [...grupos.values()].sort((a, b) => b.pendentes - a.pendentes || b.ativos - a.ativos)
}

/** A única pendência é a ficha de filiação do vínculo corrente. */
export function soFaltaAFicha(item: Pick<ItemSaudeFonte, "tipos" | "faltasVinculo">): boolean {
  const tipos = new Set(item.tipos)
  const campos = new Set(item.faltasVinculo)
  return tipos.size === 1 && tipos.has("vinculo") && campos.size === 1 && campos.has("v_ficha")
}

/** Completos ÷ ativos contando como completo quem só não tem a ficha (uma casa). */
export function saudeSemFicha(r: Pick<ResumoFonte, "ativos" | "completos" | "soFicha">): number {
  return r.ativos > 0 ? Math.round(((r.completos + r.soFicha) / r.ativos) * 1000) / 10 : 0
}

/**
 * Percentual de pendentes da fonte menos o da entidade toda, em pontos
 * percentuais (uma casa). Positivo = pior do que a média. null sem base.
 *
 * Não é "parte nos pendentes ÷ parte nos ativos": com a saúde geral baixa
 * (85% pendentes em 08/12/2026) esse índice tem teto em ativos ÷ pendentes
 * (≈ 1,18) e não separa as fontes.
 */
export function diferencaDaMedia(r: ResumoFonte, totalAtivos: number, totalPendentes: number): number | null {
  if (r.ativos === 0 || totalAtivos === 0) return null
  return Math.round((r.pendentes / r.ativos - totalPendentes / totalAtivos) * 1000) / 10
}

/** Soma vários resumos num só (linha "outras fontes" e a de referência). */
export function somarResumos(resumos: readonly ResumoFonte[], grupo: string): ResumoFonte {
  const soma: ResumoFonte = {
    grupo,
    ativos: 0,
    completos: 0,
    pendentes: 0,
    comApontamento: 0,
    porTipo: {},
    porCampoVinculo: {},
    comOutraFonte: 0,
    soFicha: 0,
  }
  for (const r of resumos) {
    soma.ativos += r.ativos
    soma.completos += r.completos
    soma.pendentes += r.pendentes
    soma.comApontamento += r.comApontamento
    soma.comOutraFonte += r.comOutraFonte
    soma.soFicha += r.soFicha
    for (const [k, n] of Object.entries(r.porTipo)) soma.porTipo[k] = (soma.porTipo[k] ?? 0) + n
    for (const [k, n] of Object.entries(r.porCampoVinculo)) soma.porCampoVinculo[k] = (soma.porCampoVinculo[k] ?? 0) + n
  }
  return soma
}
