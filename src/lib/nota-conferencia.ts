import { mesmoTitular, validarCnpj, validarCpf } from "@/lib/cpf"
import { formatarCnpjCpf, formatarData, formatarMoeda } from "@/lib/formato"

/**
 * CONFERÊNCIA DA NOTA FISCAL com a ordem de pagamento (22/12/2026): o que a IA
 * leu no documento × o que foi digitado. Puro, para os testes de unidade; a
 * leitura e a busca de notas já usadas ficam em lib/db/nota-leitura.ts.
 */

export type NotaLida = {
  /** "NF-e", "NFS-e", "Recibo"… como a IA identificou. */
  tipo: string | null
  /** É documento que comprova a despesa? (boleto, orçamento e contrato não são) */
  comprova: boolean | null
  numero: string | null
  /** 44 dígitos, ou null. */
  chave: string | null
  /** CPF/CNPJ do emitente, só dígitos e com dígitos verificadores certos. */
  emitenteDoc: string | null
  emitenteNome: string | null
  dataEmissao: string | null
  valorTotal: number | null
  /** Valor a pagar depois das retenções (NFS-e), quando a nota o traz. */
  valorLiquido: number | null
}

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : typeof v === "number" ? String(v) : null)

function numeroPositivo(v: unknown): number | null {
  const s = str(v)
  if (!s) return null
  const x = Number(s.includes(",") ? s.replace(/[^\d,]/g, "").replace(",", ".") : s)
  return Number.isFinite(x) && x > 0 ? x : null
}

export function documentoConfiavel(doc: string | null | undefined): string | null {
  const d = (doc ?? "").replace(/\D/g, "")
  return (d.length === 14 ? validarCnpj(d) : d.length === 11 ? validarCpf(d) : false) ? d : null
}

/** Resposta da IA (ou o que ficou guardado na trilha) → NotaLida. Dado duvidoso vira null. */
export function normalizarNota(d: Record<string, unknown>): NotaLida {
  const chave = (str(d.chave) ?? "").replace(/\D/g, "")
  const data = str(d.dataEmissao)?.slice(0, 10) ?? ""
  return {
    tipo: str(d.tipo)?.slice(0, 40) ?? null,
    comprova: typeof d.comprova === "boolean" ? d.comprova : null,
    numero: str(d.numero)?.slice(0, 40) ?? null,
    chave: chave.length === 44 ? chave : null,
    emitenteDoc: documentoConfiavel(str(d.emitenteDoc)),
    emitenteNome: str(d.emitenteNome)?.slice(0, 120) ?? null,
    dataEmissao: /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : null,
    valorTotal: numeroPositivo(d.valorTotal),
    valorLiquido: numeroPositivo(d.valorLiquido),
  }
}

/** "NF-e nº 123, de 05/12/2026". */
export function rotuloNota(nota: NotaLida): string {
  return `${nota.tipo ?? "Documento"}${nota.numero ? ` nº ${nota.numero}` : ""}${nota.dataEmissao ? `, de ${formatarData(nota.dataEmissao)}` : ""}`
}

/** O que não bate entre a nota e a ordem. O que a IA não leu não é apontado. */
export function divergenciasDaNota(
  nota: NotaLida,
  ordem: { valor: number | null; docFavorecido: string | null }
): string[] {
  const problemas: string[] = []
  if (nota.comprova === false) {
    problemas.push(`O arquivo parece ser ${nota.tipo ? `"${nota.tipo}"` : "outro documento"}, não uma nota fiscal ou recibo.`)
  }
  const valores = [nota.valorTotal, nota.valorLiquido].filter((v): v is number => v !== null)
  if (ordem.valor !== null && valores.length && !valores.some((v) => Math.abs(v - ordem.valor!) < 0.015)) {
    const liquido =
      nota.valorTotal !== null && nota.valorLiquido !== null && nota.valorLiquido !== nota.valorTotal
        ? ` (líquido ${formatarMoeda(nota.valorLiquido)})`
        : ""
    problemas.push(`A nota é de ${formatarMoeda(valores[0])}${liquido}, mas a ordem é de ${formatarMoeda(ordem.valor)}.`)
  }
  const favorecido = documentoConfiavel(ordem.docFavorecido)
  if (nota.emitenteDoc && favorecido && !mesmoTitular(nota.emitenteDoc, favorecido)) {
    problemas.push(
      `A nota foi emitida por ${nota.emitenteNome ? `${nota.emitenteNome}, ` : ""}${formatarCnpjCpf(nota.emitenteDoc)}, mas o favorecido é ${formatarCnpjCpf(favorecido)}.`
    )
  }
  return problemas
}

const numeroLimpo = (v: string | null) => (v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "")

/**
 * As duas leituras são da mesma nota? A chave decide; sem ela, o número — com a
 * mesma data de emissão, porque recibo e nota de talão repetem número.
 * (Quem chama só compara notas do mesmo fornecedor.)
 */
export function mesmaNota(a: NotaLida, b: NotaLida): boolean {
  if (a.chave && b.chave) return a.chave === b.chave
  const n = numeroLimpo(a.numero)
  return Boolean(n) && n === numeroLimpo(b.numero) && a.dataEmissao !== null && a.dataEmissao === b.dataEmissao
}
