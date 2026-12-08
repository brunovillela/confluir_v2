import { TIPOS_PENDENCIA, type CadastroPendente, type TipoPendencia } from "@/lib/db/filiacao-cadastros-pendentes"
import { semAcento } from "@/lib/texto"

export type FiltroTipoPendente = TipoPendencia | "apontamento" | null

export function lerTipoPendente(bruto: string | null | undefined): FiltroTipoPendente {
  return bruto === "apontamento" || (TIPOS_PENDENCIA as readonly string[]).includes(bruto ?? "")
    ? (bruto as TipoPendencia | "apontamento")
    : null
}

/** Recorte por fonte (id ou grupo especial da saúde por fonte); texto livre, sem validação além do formato. */
export function lerFontePendente(bruto: string | null | undefined): string | null {
  const v = (bruto ?? "").trim()
  return /^[0-9a-z-]{1,64}$/i.test(v) ? v : null
}

/** O mesmo recorte na tela e na exportação. */
export function filtrarPendentes(
  linhas: CadastroPendente[],
  busca: string,
  tipo: FiltroTipoPendente,
  fonte: string | null = null
): CadastroPendente[] {
  const termo = semAcento(busca.trim())
  const digitos = busca.replace(/\D/g, "")
  return linhas.filter((f) => {
    if (fonte && f.grupoFonte !== fonte) return false
    // Sem filtro: só quem tem pendência (apontamento não derruba a saúde).
    if (tipo === "apontamento") {
      if (f.apontamentos.length === 0) return false
    } else if (tipo ? !f.tipos.includes(tipo) && !f.tiposApontamento.includes(tipo) : f.tipos.length === 0) return false
    if (!termo) return true
    if (digitos.length >= 3 && (f.cpf ?? "").includes(digitos)) return true
    return semAcento(f.nome ?? "").includes(termo)
  })
}
