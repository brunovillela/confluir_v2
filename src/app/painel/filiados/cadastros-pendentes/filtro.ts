import { TIPOS_PENDENCIA, type CadastroPendente, type TipoPendencia } from "@/lib/db/filiacao-cadastros-pendentes"
import { semAcento } from "@/lib/texto"

export type FiltroTipoPendente = TipoPendencia | "apontamento" | null

export function lerTipoPendente(bruto: string | null | undefined): FiltroTipoPendente {
  return bruto === "apontamento" || (TIPOS_PENDENCIA as readonly string[]).includes(bruto ?? "")
    ? (bruto as TipoPendencia | "apontamento")
    : null
}

/** O mesmo recorte na tela e na exportação. */
export function filtrarPendentes(linhas: CadastroPendente[], busca: string, tipo: FiltroTipoPendente): CadastroPendente[] {
  const termo = semAcento(busca.trim())
  const digitos = busca.replace(/\D/g, "")
  return linhas.filter((f) => {
    // Sem filtro: só quem tem pendência (apontamento não derruba a saúde).
    if (tipo === "apontamento") {
      if (f.apontamentos.length === 0) return false
    } else if (tipo ? !f.tipos.includes(tipo) && !f.tiposApontamento.includes(tipo) : f.tipos.length === 0) return false
    if (!termo) return true
    if (digitos.length >= 3 && (f.cpf ?? "").includes(digitos)) return true
    return semAcento(f.nome ?? "").includes(termo)
  })
}
