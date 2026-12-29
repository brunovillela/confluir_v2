/**
 * DIÁRIO DE JUSTIÇA ELETRÔNICO NACIONAL (DJEN): número CNJ e leitura das
 * publicações na API pública do CNJ (comunicaapi.pje.jus.br, sem chave).
 *
 * Só o NÚMERO DO PROCESSO sai daqui: nenhum nome, CPF ou dado da entidade vai
 * na consulta. Limite medido em 29/12/2026: 20 requisições por janela, daí a
 * pausa entre consultas (PAUSA_DJEN_MS).
 *
 * Módulo puro (sem banco), para os testes de unidade.
 */

const URL_DJEN = "https://comunicaapi.pje.jus.br/api/v1/comunicacao"
const POR_PAGINA = 100
/** Teto por processo: 500 publicações; quem passa disso avisa. */
const MAX_PAGINAS = 5
export const PAUSA_DJEN_MS = 3_200

export type PublicacaoDjen = {
  comunicacaoId: number
  disponibilizadaEm: string
  tribunal: string | null
  orgao: string | null
  tipoComunicacao: string | null
  tipoDocumento: string | null
  classe: string | null
  texto: string
  link: string | null
  partes: { nome: string; polo: string | null }[]
  advogados: { nome: string; oab: string | null }[]
  cancelada: boolean
}

// ── Número CNJ ───────────────────────────────────────────────────────────────

/** Os 20 dígitos do número único, ou null se não for um número CNJ válido. */
export function digitosCnj(numero: string | null | undefined): string | null {
  const d = (numero ?? "").replace(/\D/g, "")
  if (d.length !== 20) return null
  // NNNNNNN DD AAAA J TR OOOO: o resto por 97, com DD no fim, tem de ser 1.
  return BigInt(d.slice(0, 7) + d.slice(9) + d.slice(7, 9)) % BigInt(97) === BigInt(1) ? d : null
}

export function formatarCnj(digitos: string): string {
  return digitos.replace(/^(\d{7})(\d{2})(\d{4})(\d)(\d{2})(\d{4})$/, "$1-$2.$3.$4.$5.$6")
}

/**
 * Número como será gravado: CNJ válido sai com a máscara; número antigo ou
 * administrativo fica como veio; 20 dígitos com o verificador errado é recusado.
 */
export function normalizarNumeroProcesso(numero: string): { numero?: string; erro?: string } {
  const limpo = numero.trim()
  const cnj = digitosCnj(limpo)
  if (cnj) return { numero: formatarCnj(cnj) }
  if (/^[\d.\-\s/]+$/.test(limpo) && limpo.replace(/\D/g, "").length === 20) {
    return { erro: "Confira o número do processo: o dígito verificador não bate." }
  }
  return { numero: limpo }
}

// ── Texto ────────────────────────────────────────────────────────────────────

const ENTIDADES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" }

/** O inteiro teor às vezes vem em HTML: vira texto puro, com os parágrafos. */
export function textoSemHtml(bruto: string): string {
  return bruto
    .replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, "\n")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/&(#x?[\da-f]+|[a-z]+);/gi, (tudo, e: string) => {
      if (e[0] !== "#") return ENTIDADES[e.toLowerCase()] ?? tudo
      const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1))
      return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : ""
    })
    .replace(/\u0000/g, "")
    .replace(/[ \t\u00a0]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

// ── Consulta ─────────────────────────────────────────────────────────────────

const txt = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null)
const lista = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : [])

/** Um item da API → publicação; null quando falta o essencial. */
export function lerPublicacao(i: Record<string, unknown>): PublicacaoDjen | null {
  const id = Number(i.id)
  const dia = txt(i.data_disponibilizacao)?.slice(0, 10)
  if (!Number.isSafeInteger(id) || id <= 0 || !dia || !/^\d{4}-\d{2}-\d{2}$/.test(dia)) return null
  const link = txt(i.link)
  return {
    comunicacaoId: id,
    disponibilizadaEm: dia,
    tribunal: txt(i.siglaTribunal),
    orgao: txt(i.nomeOrgao),
    tipoComunicacao: txt(i.tipoComunicacao),
    tipoDocumento: txt(i.tipoDocumento),
    classe: txt(i.nomeClasse),
    texto: textoSemHtml(txt(i.texto) ?? ""),
    // Vira href na tela: só endereço https.
    link: link && /^https:\/\//i.test(link) ? link : null,
    partes: lista(i.destinatarios).flatMap((d) => {
      const nome = txt(d.nome)
      return nome ? [{ nome, polo: txt(d.polo) }] : []
    }),
    advogados: lista(i.destinatarioadvogados).flatMap((d) => {
      const a = (d.advogado ?? {}) as Record<string, unknown>
      const nome = txt(a.nome)
      const oab = [txt(a.uf_oab), txt(a.numero_oab)].filter(Boolean).join(" ")
      return nome ? [{ nome, oab: oab || null }] : []
    }),
    cancelada: i.ativo === false || Boolean(i.data_cancelamento),
  }
}

export type ResultadoDjen =
  | { publicacoes: PublicacaoDjen[]; incompleta: boolean }
  /** `parar`: o serviço está fora ou pediu calma; não adianta tentar o próximo. */
  | { erro: string; parar: boolean }

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Publicações do processo, desde `desde` (AAAA-MM-DD) ou todas. */
export async function consultarDjen(digitos: string, desde: string | null, ate: string): Promise<ResultadoDjen> {
  const publicacoes: PublicacaoDjen[] = []
  for (let pagina = 1; pagina <= MAX_PAGINAS; pagina++) {
    if (pagina > 1) await esperar(PAUSA_DJEN_MS)
    const q = new URLSearchParams({ numeroProcesso: digitos, itensPorPagina: String(POR_PAGINA), pagina: String(pagina) })
    if (desde) {
      q.set("dataDisponibilizacaoInicio", desde)
      q.set("dataDisponibilizacaoFim", ate)
    }
    let corpo: Record<string, unknown>
    try {
      const r = await fetch(`${URL_DJEN}?${q}`, {
        headers: { accept: "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(20_000),
      })
      if (r.status === 429) return { erro: "O Diário de Justiça limitou as consultas. O sistema tenta de novo mais tarde.", parar: true }
      if (!r.ok) {
        console.error("[djen] resposta", r.status)
        return { erro: "O Diário de Justiça não respondeu. O sistema tenta de novo mais tarde.", parar: r.status === 403 || r.status >= 500 }
      }
      corpo = (await r.json()) as Record<string, unknown>
    } catch (e) {
      console.error("[djen]", e instanceof Error ? e.name : "falha")
      return { erro: "O Diário de Justiça não respondeu. O sistema tenta de novo mais tarde.", parar: true }
    }
    if (!Array.isArray(corpo.items)) {
      return { erro: "O Diário de Justiça respondeu num formato inesperado. Avise o suporte do Confluir.", parar: true }
    }
    const itens = lista(corpo.items)
    for (const i of itens) {
      // A fonte é de fora: o que não for deste processo não entra.
      if (String(i.numero_processo ?? "").replace(/\D/g, "") !== digitos) continue
      const p = lerPublicacao(i)
      if (p) publicacoes.push(p)
    }
    if (itens.length < POR_PAGINA) return { publicacoes, incompleta: false }
  }
  return { publicacoes, incompleta: true }
}
