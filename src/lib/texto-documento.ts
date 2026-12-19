import { strFromU8, unzipSync } from "fflate"
import * as XLSX from "xlsx"

/**
 * Texto de documentos de editor (Word .docx e .doc, OpenDocument .odt, RTF)
 * para a leitura por IA de listas (19/12/2026). Tabela vira uma linha por
 * linha da tabela, com as células separadas por " ; " — a leitura em blocos
 * (ia-lista-trabalhadores) parte o texto por linha. Parágrafo vira linha.
 * Não tenta ser fiel ao layout: a IA só precisa dos dados na ordem.
 */

export type TipoDocumento = "docx" | "odt" | "rtf" | "doc"

/** Pelo nome (e, na falta, pelo tipo que o navegador informou). */
export function tipoDeDocumento(nomeArquivo: string, tipo = ""): TipoDocumento | null {
  const nome = nomeArquivo.toLowerCase()
  if (/\.(docx|docm|dotx)$/.test(nome) || tipo.includes("wordprocessingml")) return "docx"
  if (/\.(odt|ott)$/.test(nome) || tipo === "application/vnd.oasis.opendocument.text") return "odt"
  if (nome.endsWith(".rtf") || tipo.includes("rtf")) return "rtf"
  if (/\.(doc|dot)$/.test(nome) || tipo === "application/msword") return "doc"
  return null
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " }

function decodificarEntidades(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)
      return Number.isFinite(n) ? String.fromCodePoint(n) : m
    }
    return ENTIDADES[e.toLowerCase()] ?? m
  })
}

/** Linhas sem espaços sobrando e sem linhas vazias. */
function arrumar(s: string): string {
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").replace(/( ; )+$/, "").trim())
    .filter((l) => l && l.replace(/[;\s]/g, ""))
    .join("\n")
}

/**
 * XML de documento (docx/odt) → texto. `p`, `tc`, `tr`: as tags de parágrafo,
 * célula e linha de tabela de cada formato.
 */
function textoDoXml(xml: string, t: { p: string; tc: string; tr: string; tab: RegExp; quebra: RegExp; espaco?: RegExp }): string {
  let s = xml
    .replace(t.tab, "\t")
    .replace(t.quebra, " ")
  if (t.espaco) s = s.replace(t.espaco, (_m, n?: string) => " ".repeat(Number(n) || 1))
  // Dentro da célula, parágrafo vira espaço (a célula é um valor só).
  const celula = new RegExp(`<${t.tc}\\b[\\s\\S]*?</${t.tc}>`, "g")
  s = s.replace(celula, (c) => c.replace(new RegExp(`</${t.p}>`, "g"), " "))
  s = s
    .replace(new RegExp(`</${t.tc}>`, "g"), " ; ")
    .replace(new RegExp(`</${t.tr}>`, "g"), "\n")
    .replace(new RegExp(`</${t.p}>`, "g"), "\n")
    .replace(/<[^>]+>/g, "")
  return arrumar(decodificarEntidades(s))
}

function textoDocx(bytes: Uint8Array): string {
  const arquivos = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" })
  const xml = arquivos["word/document.xml"]
  if (!xml) throw new Error("docx sem document.xml")
  return textoDoXml(strFromU8(xml), {
    p: "w:p",
    tc: "w:tc",
    tr: "w:tr",
    tab: /<w:tab\/>/g,
    quebra: /<w:(br|cr)\/>/g,
  })
}

function textoOdt(bytes: Uint8Array): string {
  const arquivos = unzipSync(bytes, { filter: (f) => f.name === "content.xml" })
  const xml = arquivos["content.xml"]
  if (!xml) throw new Error("odt sem content.xml")
  return textoDoXml(strFromU8(xml), {
    p: "text:(?:p|h)",
    tc: "table:table-cell",
    tr: "table:table-row",
    tab: /<text:tab\/>/g,
    quebra: /<text:line-break\/>/g,
    espaco: /<text:s(?: text:c="(\d+)")?\/>/g,
  })
}

const CP1252 = new TextDecoder("windows-1252")

/** RTF → texto: grupos de destino (\*, fontes, cores, figuras) fora; \par, \cell, \row viram quebra e separador. */
export function textoRtf(bruto: string): string {
  // Quebra de linha crua no RTF não é texto.
  const rtf = bruto.replace(/(\\[a-z]+-?\d*)\r?\n/gi, "$1 ").replace(/\r?\n/g, "")
  // Tira os grupos que não são texto, contando chaves.
  const IGNORAR = /^\{\\(\*|fonttbl|colortbl|stylesheet|info|pict|header|footer|listtable|listoverridetable|rsidtbl|themedata|datastore|latentstyles|generator|xmlnstbl)/
  let s = ""
  for (let i = 0; i < rtf.length; i++) {
    if (rtf[i] === "{" && IGNORAR.test(rtf.slice(i, i + 24))) {
      let nivel = 0
      for (; i < rtf.length; i++) {
        if (rtf[i] === "\\") {
          i++
          continue
        }
        if (rtf[i] === "{") nivel++
        else if (rtf[i] === "}" && --nivel === 0) break
      }
      continue
    }
    s += rtf[i]
  }
  s = s
    // \uN vem seguido do caractere alternativo (\uc1): o alternativo sai.
    .replace(/\\u(-?\d+) ?(?:\\'[0-9a-f]{2}|\?|[^\\{}])?/gi, (_m, n: string) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\'([0-9a-f]{2})/gi, (_m, h: string) => CP1252.decode(new Uint8Array([parseInt(h, 16)])))
    .replace(/\\cell\b ?/g, " ; ")
    .replace(/\\row\b ?/g, "\n")
    .replace(/\\(par|line|sect|page)\b ?/g, "\n")
    .replace(/\\tab\b ?/g, "\t")
    .replace(/\\([{}\\])/g, "\u0000$1")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/\u0000/g, "")
  return arrumar(s.replace(/\r/g, ""))
}

type Cfb = {
  find: (cfb: unknown, nome: string) => { content: Uint8Array | number[] } | null
  read: (dados: Uint8Array, opts: { type: "array" }) => unknown
}

/**
 * Word 97–2003 (.doc): o texto está no fluxo WordDocument, em trechos
 * descritos pela tabela de peças (Clx) do fluxo 0Table/1Table. Cada trecho é
 * cp1252 ("comprimido") ou UTF-16. Marcas de célula (0x07) viram separador;
 * códigos de campo (entre 0x13 e 0x14) saem.
 */
export function textoDoc(bytes: Uint8Array): string {
  const CFB = (XLSX as unknown as { CFB: Cfb }).CFB
  const cfb = CFB.read(bytes, { type: "array" })
  const fluxo = (nome: string) => {
    const f = CFB.find(cfb, nome)
    return f ? Uint8Array.from(f.content as ArrayLike<number>) : null
  }
  const doc = fluxo("WordDocument")
  if (!doc || doc.length < 0x1aa) throw new Error("doc sem WordDocument")
  const dv = new DataView(doc.buffer, doc.byteOffset, doc.byteLength)
  const tabela = fluxo((dv.getUint16(0x0a, true) & 0x0200) !== 0 ? "1Table" : "0Table")
  if (!tabela) throw new Error("doc sem tabela de peças")
  const fcClx = dv.getUint32(0x01a2, true)
  const lcbClx = dv.getUint32(0x01a6, true)
  const tv = new DataView(tabela.buffer, tabela.byteOffset, tabela.byteLength)
  let pos = fcClx
  const fim = fcClx + lcbClx
  // Prc (formatação) antes do Pcdt: pula.
  while (pos < fim && tabela[pos] === 0x01) pos += 3 + tv.getUint16(pos + 1, true)
  if (tabela[pos] !== 0x02) throw new Error("doc sem Pcdt")
  const lcb = tv.getUint32(pos + 1, true)
  const plc = pos + 5
  const n = (lcb - 4) / 12
  const utf16 = new TextDecoder("utf-16le")
  let texto = ""
  for (let i = 0; i < n; i++) {
    const cpIni = tv.getUint32(plc + i * 4, true)
    const cpFim = tv.getUint32(plc + (i + 1) * 4, true)
    const pcd = plc + (n + 1) * 4 + i * 8
    const fcBruto = tv.getUint32(pcd + 2, true)
    const comprimido = (fcBruto & 0x40000000) !== 0
    const tamanho = cpFim - cpIni
    if (comprimido) {
      const ini = (fcBruto & 0x3fffffff) / 2
      texto += CP1252.decode(doc.subarray(ini, ini + tamanho))
    } else {
      texto += utf16.decode(doc.subarray(fcBruto, fcBruto + tamanho * 2))
    }
  }
  const s = tabelasDoc(
    texto.replace(/\u0013[^\u0013\u0014\u0015]*\u0014/g, "").replace(/[\u0013\u0014\u0015]/g, "")
  )
    .replace(/[\r\u000b\u000c]/g, "\n")
    .replace(/[\u0000-\u0008\u000e-\u001f]/g, "")
  return arrumar(s)
}

/**
 * Tabelas do .doc: cada célula termina em 0x07 e cada linha tem mais um 0x07
 * (a marca de fim de linha, vazia). Célula vazia também é "0x07 sozinho", então
 * o número de colunas sai do cabeçalho (a primeira linha da tabela, que não
 * costuma ter célula vazia) e as células são agrupadas por ele. Se a conta não
 * fechar (a marca de fim de linha não cai onde devia), o resto do texto volta
 * à regra simples: 0x07 0x07 = fim de linha.
 */
export function tabelasDoc(texto: string): string {
  if (!texto.includes("\u0007")) return texto
  const partes = texto.split("\u0007")
  const saida: string[] = []
  let i = 0
  while (i < partes.length - 1) {
    // Início de tabela: o que vem antes do último parágrafo é texto comum.
    const primeira = partes[i]
    const corte = primeira.lastIndexOf("\r")
    if (corte >= 0) saida.push(primeira.slice(0, corte + 1))
    partes[i] = corte >= 0 ? primeira.slice(corte + 1) : primeira
    // Colunas: quantas partes até a primeira marca vazia (o fim do cabeçalho).
    let n = 0
    while (i + n < partes.length - 1 && partes[i + n] !== "") n++
    if (n === 0 || i + n >= partes.length - 1) {
      saida.push(partes.slice(i, -1).join(" ; ") + "\n")
      i = partes.length - 1
      break
    }
    // Linhas de n células + a marca vazia, até a próxima parte trazer parágrafo (fim da tabela).
    while (i + n < partes.length - 1) {
      if (partes[i + n] !== "" || partes.slice(i + 1, i + n).some((c) => c.includes("\r"))) {
        // Não fechou: regra simples daqui até o fim do texto.
        saida.push(partes.slice(i).join("\u0007").replace(/\u0007\u0007/g, "\n").replace(/\u0007/g, " ; "))
        return saida.join("")
      }
      saida.push(partes.slice(i, i + n).join(" ; ") + "\n")
      i += n + 1
      if (i >= partes.length - 1 || partes[i].includes("\r")) break
    }
  }
  saida.push(partes[partes.length - 1])
  return saida.join("")
}

/** Texto do documento; lança erro se o arquivo não for do tipo esperado. */
export function textoDeDocumento(bytes: Uint8Array, tipo: TipoDocumento): string {
  if (tipo === "docx") return textoDocx(bytes)
  if (tipo === "odt") return textoOdt(bytes)
  if (tipo === "rtf") return textoRtf(CP1252.decode(bytes))
  return textoDoc(bytes)
}
