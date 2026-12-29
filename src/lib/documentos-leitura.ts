import { somarPrazo } from "@/lib/documentos-regras"

/** Regras puras da cobrança de leitura (sem banco): usadas nos avisos, na página do documento e nos testes. */

export type TipoAvisoLeitura = "pedido" | "cobranca" | "atraso"

/** Depois do prazo, o lembrete automático (ou uma cobrança) vale por estes dias. */
export const DIAS_ENTRE_LEMBRETES = 7

const somarDias = (iso: string, dias: number) => somarPrazo(iso, { dias })

/** Até quando ler, contado do dia do pedido (null = sem prazo). */
export function prazoDaLeitura(hoje: string, prazoDias: number | null): string | null {
  return prazoDias ? somarDias(hoje, prazoDias) : null
}

/** O prazo inclui o próprio dia. */
export const leituraAtrasada = (prazo: string | null, hoje: string) => prazo !== null && prazo < hoje

/** Hora de lembrar: passou do prazo e não houve lembrete nem cobrança nos últimos dias. */
export function lembrarAtraso(l: { prazo: string | null; ultimo: string | null }, hoje: string): boolean {
  return leituraAtrasada(l.prazo, hoje) && (l.ultimo === null || somarDias(l.ultimo, DIAS_ENTRE_LEMBRETES) <= hoje)
}

export type DocumentoDoAviso = { titulo: string; codigo: string | null; restrito: boolean; prazo: string | null }

const dataBR = (iso: string) => iso.split("-").reverse().join("/")

/** Fora do painel, o documento de acesso restrito vai sem o nome. */
export function nomeNoAviso(d: DocumentoDoAviso): string {
  return d.restrito ? "Documento de acesso restrito" : [d.codigo, d.titulo].filter(Boolean).join(" · ")
}

export function linhaDoAviso(tipo: TipoAvisoLeitura, d: DocumentoDoAviso): string {
  const prazo = d.prazo ? (tipo === "atraso" ? ` (o prazo era ${dataBR(d.prazo)})` : ` (ler até ${dataBR(d.prazo)})`) : ""
  return `${nomeNoAviso(d)}${prazo}`
}

export function tituloDoAviso(tipo: TipoAvisoLeitura, quantos: number): string {
  const um = quantos === 1
  if (tipo === "cobranca") return um ? "Falta a sua confirmação de leitura" : "Faltam as suas confirmações de leitura"
  if (tipo === "atraso") return um ? "Passou o prazo para ler um documento" : `Passou o prazo para ler ${quantos} documentos`
  return um ? "Documento novo para você ler" : `${quantos} documentos novos para você ler`
}

/** Texto do sino, do Telegram e do celular. */
export function textoDoAviso(tipo: TipoAvisoLeitura, docs: DocumentoDoAviso[]): string {
  const mostrados = docs.slice(0, 5).map((d) => linhaDoAviso(tipo, d))
  const resto = docs.length - mostrados.length
  return `${tituloDoAviso(tipo, docs.length)}: ${mostrados.join("; ")}${resto > 0 ? ` e mais ${resto}` : ""}. Leia e clique em Li este documento.`
}
