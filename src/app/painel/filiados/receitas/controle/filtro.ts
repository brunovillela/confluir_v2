import type { LinhaQuadro } from "@/lib/db/repasse"
import { competenciaValida, ehTipoContribuicao, SITUACOES_COBRAR, SITUACOES_CONFERIR, somarMeses, type SituacaoEnvio, type TipoContribuicao } from "@/lib/repasse"

export type BuscaControle = { tipo?: string; ate?: string; ver?: string }

export function lerFiltroControle(p: BuscaControle, tipos: TipoContribuicao[], corrente: number) {
  const tipo: TipoContribuicao = ehTipoContribuicao(p.tipo) && tipos.includes(p.tipo) ? p.tipo : (tipos[0] ?? "Associativa")
  const ateLido = Number(p.ate)
  const ate = competenciaValida(ateLido) && ateLido <= somarMeses(corrente, 1) ? ateLido : corrente
  const ver: "todas" | "pendentes" = p.ver === "todas" ? "todas" : "pendentes"
  return { tipo, ate, ver }
}

const pede = (s: SituacaoEnvio) => SITUACOES_COBRAR.includes(s) || SITUACOES_CONFERIR.includes(s)

/** "Com algo a fazer" ou todas: o mesmo recorte na tela e na exportação. */
export function linhasDoQuadro(linhas: LinhaQuadro[], ver: "todas" | "pendentes", pendencias: Map<string, unknown>): LinhaQuadro[] {
  return ver === "todas"
    ? linhas
    : linhas.filter((l) => l.celulas.some((c) => pede(c.situacao) || c.alerta) || pendencias.has(l.id))
}
