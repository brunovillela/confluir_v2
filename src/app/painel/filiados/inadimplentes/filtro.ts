import type { Inadimplente } from "@/lib/db/filiacao-inadimplencia"
import { semAcento } from "@/lib/texto"

export type FiltroInadimplentes = { busca: string; tipo: string; empresa: string }

/** O mesmo recorte na tela e na exportação. */
export function filtrarInadimplentes(lista: Inadimplente[], { busca, tipo, empresa }: FiltroInadimplentes): Inadimplente[] {
  const termo = semAcento(busca.trim())
  const digitos = busca.replace(/\D/g, "")
  return lista.filter((i) => {
    if (tipo && i.tipo !== tipo) return false
    if (empresa === "sem" && i.empresas.length > 0) return false
    if (empresa && empresa !== "sem" && !i.empresas.some((e) => e.id === empresa)) return false
    if (!termo) return true
    if (digitos.length >= 3 && i.cpf.includes(digitos)) return true
    return semAcento(i.nome ?? "").includes(termo)
  })
}
