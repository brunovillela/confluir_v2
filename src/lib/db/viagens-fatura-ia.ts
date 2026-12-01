import "server-only"

import { extractText, getDocumentProxy } from "unpdf"

import { FORMAS_PAGAMENTO_COMPRAS } from "@/lib/compras-constantes"
import { validarCnpj, validarCpf } from "@/lib/cpf"
import { buscarFornecedorExistente } from "@/lib/db/fornecedores"
import { itensFaturaveis } from "@/lib/db/viagens-faturas"
import { gerarJsonIA, gerarJsonIADePdf, type EsquemaJsonIA } from "@/lib/ia"
import { createAdminClient } from "@/lib/supabase/admin"
import { tenantAtual } from "@/lib/tenant"
import { casarLinhasComItens, type ItemCandidato, type LinhaLida } from "@/lib/viagens-fatura-leitura"

/**
 * Leitura da fatura da agência (passagens e hospedagens) pela IA (01/12/2026):
 * lê agência, número, datas, forma de pagamento, taxa de serviço e as linhas
 * (passageiro ou hóspede, trecho ou hotel, datas, localizador, valor); casa
 * cada linha com os itens reservados que aguardam fatura
 * (lib/viagens-fatura-leitura.ts) e devolve o formulário pré-preenchido para
 * quem lança conferir. Nada é gravado aqui.
 */

const PROCESSO = "institucional.viagens_fatura"

const SISTEMA = `Você lê faturas, notas de débito ou relatórios de cobrança de agências de viagem e operadoras brasileiras, enviados a um sindicato que compra passagens (aéreas e rodoviárias) e hospedagens para diretores, funcionários e convidados.
Extraia os dados com fidelidade. NUNCA invente: o que não aparecer ou estiver ilegível fica null.

Regras:
- "agencia": quem EMITE a cobrança (a agência/operadora), nunca o cliente (o sindicato). CNPJ só com dígitos.
- "numero": número da fatura, nota de débito ou documento de cobrança.
- Datas no formato AAAA-MM-DD.
- "forma_pagamento": exatamente uma destas, ou null se a fatura não disser: ${FORMAS_PAGAMENTO_COMPRAS.map((f) => `"${f}"`).join(", ")}. Boleto/duplicata = "Boleto"; transferência/TED/depósito = "Depósito bancário (TED)"; chave Pix = "Pix".
- "linhas": uma por bilhete (trecho) ou por hospedagem. Um bilhete de ida e volta com dois trechos em datas diferentes vira DUAS linhas, com o valor dividido como a fatura mostrar (se ela não separar, ponha o valor inteiro na primeira e null na segunda e registre um aviso).
  - "tipo": "passagem" ou "hospedagem".
  - "pessoas": nomes do passageiro ou dos hóspedes como aparecem (ex.: "RIBEIRO/MARIANA SOUZA MRS"). Hospedagem de quarto duplo/triplo com vários hóspedes: todos na mesma linha.
  - "localizador": código da reserva/PNR/localizador/voucher; "origem" e "destino": cidade e, se houver, o código do aeroporto ou rodoviária (ex.: "Rio de Janeiro (SDU)"); "data": data do voo/viagem.
  - hospedagem: "cidade" (e o hotel, se houver, ex.: "Brasília — Hotel X"), "checkin", "checkout".
  - "valor": o custo da linha = tarifa + taxas de embarque/aeroporto/turismo e impostos da linha (número com ponto decimal). NÃO inclua a taxa de serviço da agência (fee, DU, RAV, taxa de emissão), que vai em "taxa_servico".
  - "texto": a linha resumida como está na fatura (até 120 caracteres).
- "taxa_servico": soma das taxas de serviço/emissão/fee/DU/RAV cobradas pela agência (0 se não houver).
- "valor_total": total a pagar da fatura.
- "avisos": o que ficou ilegível, ambíguo ou incoerente (ex.: soma das linhas + taxa diferente do total). Lista vazia se nada.`

const texto = { type: ["string", "null"] }
const numero = { type: ["number", "null"] }

const ESQUEMA: EsquemaJsonIA = {
  nome: "fatura_viagens",
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["agencia", "numero", "emissao", "vencimento", "forma_pagamento", "linhas", "taxa_servico", "valor_total", "avisos"],
    properties: {
      agencia: {
        type: "object",
        additionalProperties: false,
        required: ["razao_social", "nome_fantasia", "cnpj"],
        properties: { razao_social: texto, nome_fantasia: texto, cnpj: texto },
      },
      numero: texto,
      emissao: texto,
      vencimento: texto,
      forma_pagamento: texto,
      linhas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["tipo", "pessoas", "localizador", "origem", "destino", "data", "cidade", "checkin", "checkout", "valor", "texto"],
          properties: {
            tipo: { type: ["string", "null"], enum: ["passagem", "hospedagem", null] },
            pessoas: { type: "array", items: { type: "string" } },
            localizador: texto,
            origem: texto,
            destino: texto,
            data: texto,
            cidade: texto,
            checkin: texto,
            checkout: texto,
            valor: numero,
            texto: { type: "string" },
          },
        },
      },
      taxa_servico: numero,
      valor_total: numero,
      avisos: { type: "array", items: { type: "string" } },
    },
  },
}

export type ItemLido = {
  itemId: string
  /** "1234,56", no formato do campo. */
  valor: string
  /** Como a linha aparece na fatura e a pessoa lida. */
  linha: string
  pessoa: string
}

export type LeituraFaturaViagens = {
  erro?: string
  /** Agência achada no cadastro (pelo CNPJ ou pelo nome). */
  fornecedor?: { id: string; nome: string } | null
  /** O que a fatura diz da agência (para o aviso quando não está cadastrada). */
  agenciaLida?: string | null
  numero?: string
  emissao?: string
  vencimento?: string
  forma?: string
  taxas?: string
  valorTotal?: number | null
  itens?: ItemLido[]
  /** Linhas (ou pessoas de uma linha) que não acharam item reservado. */
  semItem?: { texto: string; pessoa: string; valor: string }[]
  avisos?: string[]
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null)
const campoValor = (v: number | null) => (v === null ? "" : v.toFixed(2).replace(".", ","))

function dataIso(v: unknown): string {
  const s = str(v)
  const br = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/)
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : ""
  return iso && !Number.isNaN(Date.parse(`${iso}T12:00:00Z`)) ? iso : ""
}

/** Agência pelo CNPJ, com ou sem máscara (o cadastro tem as duas grafias). */
async function agenciaPeloCnpj(cnpj: string): Promise<{ id: string; nome: string; bloqueado: boolean } | null> {
  const mascarado = cnpj.length === 14
    ? `${cnpj.slice(0, 2)}.${cnpj.slice(2, 5)}.${cnpj.slice(5, 8)}/${cnpj.slice(8, 12)}-${cnpj.slice(12)}`
    : cnpj
  const admin = await createAdminClient()
  const { data } = await admin
    .from("empresa")
    .select("id, nome_fantasia, nome_razao, fornecedor_bloqueado, bloqueado")
    .eq("emp_proprietaria_id", await tenantAtual())
    .in("cnpj_cpf", [...new Set([cnpj, mascarado])])
    .not("inativa", "is", true)
    .limit(1)
  const e = data?.[0]
  if (!e) return null
  return {
    id: String(e.id),
    nome: String(e.nome_fantasia || e.nome_razao || "(sem nome)"),
    bloqueado: e.fornecedor_bloqueado === true || e.bloqueado === true,
  }
}

/** Lê a fatura (PDF) e devolve o formulário pré-preenchido. */
export async function lerFaturaViagens(arquivo: File, usuarioId: string): Promise<LeituraFaturaViagens> {
  if (arquivo.type !== "application/pdf") return { erro: "Envie o PDF da fatura." }
  if (arquivo.size > 8 * 1024 * 1024) return { erro: "O PDF deve ter no máximo 8 MB." }

  const buffer = new Uint8Array(await arquivo.arrayBuffer())
  // PDF gerado por sistema: o texto sai direto e é barato. Digitalizado: visão.
  let conteudo = ""
  try {
    const pdf = await getDocumentProxy(buffer.slice())
    conteudo = (await extractText(pdf, { mergePages: true })).text.trim()
  } catch {
    // PDF só-imagem que o extrator não abre — segue para a visão.
  }
  const prompt = "Leia esta fatura de passagens e hospedagens e devolva o JSON pedido."
  const { dados, erro } =
    conteudo.length >= 80
      ? await gerarJsonIA({
          processo: PROCESSO,
          usuarioId,
          system: SISTEMA,
          prompt: `Texto da fatura:\n\n${conteudo.slice(0, 60000)}`,
          esquema: ESQUEMA,
        })
      : await gerarJsonIADePdf({
          processo: PROCESSO,
          usuarioId,
          system: SISTEMA,
          prompt,
          pdfBase64: Buffer.from(buffer).toString("base64"),
          esquema: ESQUEMA,
        })
  if (erro || !dados) return { erro: erro ?? "A IA não conseguiu ler a fatura." }

  const avisos = Array.isArray(dados.avisos) ? dados.avisos.map(str).filter(Boolean) : []

  // Agência: pelo CNPJ (se os dígitos conferem) ou pelo nome.
  const ag = (dados.agencia ?? {}) as Record<string, unknown>
  const doc = str(ag.cnpj).replace(/\D/g, "")
  const docValido = doc.length === 14 ? validarCnpj(doc) : doc.length === 11 ? validarCpf(doc) : false
  if (doc && !docValido) avisos.push(`O CNPJ da agência lido (${doc}) não confere nos dígitos — pode ter sido lido errado.`)
  const nomes = [str(ag.nome_fantasia), str(ag.razao_social)].filter(Boolean)
  const achada =
    (docValido ? await agenciaPeloCnpj(doc) : null) ??
    (nomes.length || docValido ? await buscarFornecedorExistente({ cnpjCpf: docValido ? doc : null, nomes }) : null)
  const agenciaLida = [nomes[0], doc ? `CNPJ ${doc}` : ""].filter(Boolean).join(" · ") || null

  // Linhas lidas × itens reservados que aguardam fatura.
  const linhas: LinhaLida[] = (Array.isArray(dados.linhas) ? dados.linhas : []).map((bruta) => {
    const l = bruta as Record<string, unknown>
    const tipo = l.tipo === "passagem" || l.tipo === "hospedagem" ? l.tipo : null
    return {
      tipo,
      pessoas: Array.isArray(l.pessoas) ? l.pessoas.map(str).filter(Boolean) : [],
      localizador: str(l.localizador) || null,
      origem: str(l.origem) || null,
      destino: str(l.destino) || null,
      data: dataIso(l.data) || null,
      cidade: str(l.cidade) || null,
      checkin: dataIso(l.checkin) || null,
      checkout: dataIso(l.checkout) || null,
      valor: num(l.valor),
      texto: str(l.texto),
    }
  })
  if (linhas.length === 0) avisos.push("A IA não encontrou bilhetes nem hospedagens na fatura.")

  const { itens } = await itensFaturaveis()
  const paraCandidato = (i: (typeof itens)[number]): ItemCandidato => ({
    itemId: i.itemId,
    tipo: i.tipo,
    beneficiarioNome: i.beneficiarioNome,
    localizador: i.localizador,
    origem: i.origem,
    destino: i.destino,
    data: i.dataViagem,
    cidade: i.cidade,
    checkin: i.checkin,
    checkout: i.checkout,
  })

  // Agência: a do cadastro (CNPJ ou nome) ou, sem ela, a que tem mais itens
  // casados com a fatura — o formulário só mostra os itens da agência escolhida.
  let fornecedor: { id: string; nome: string } | null = achada ? { id: achada.id, nome: achada.nome } : null
  if (!fornecedor) {
    const previa = casarLinhasComItens(linhas, itens.map(paraCandidato))
    const contagem = new Map<string, { n: number; nome: string }>()
    for (const c of previa.casamentos) {
      const item = itens.find((i) => i.itemId === c.itemId)
      if (!item?.fornecedorId) continue
      const atual = contagem.get(item.fornecedorId) ?? { n: 0, nome: item.fornecedorNome ?? "" }
      contagem.set(item.fornecedorId, { ...atual, n: atual.n + 1 })
    }
    const [maior] = [...contagem].sort((a, b) => b[1].n - a[1].n)
    if (maior) {
      fornecedor = { id: maior[0], nome: maior[1].nome }
      avisos.push(
        `A agência da fatura${agenciaLida ? ` (${agenciaLida})` : ""} não foi achada no cadastro pelo CNPJ nem pelo nome; pelos itens reservados, é ${maior[1].nome || "a agência escolhida"} — confira.`
      )
    } else if (agenciaLida) {
      avisos.push(`A agência da fatura (${agenciaLida}) não está no cadastro de fornecedores: cadastre-a ou escolha à mão.`)
    }
  }

  // Só os itens da agência (ou reservados sem agência informada): são os que o formulário mostra.
  const candidatos = itens
    .filter((i) => !fornecedor || !i.fornecedorId || i.fornecedorId === fornecedor.id)
    .map(paraCandidato)
  const { casamentos, semItem: semItemAgencia } = casarLinhasComItens(linhas, candidatos)

  // O que não casou pode estar reservado com OUTRO fornecedor (o hotel direto,
  // outra agência): avisa onde está, em vez de dizer que não há item.
  const idsCandidatos = new Set(candidatos.map((c) => c.itemId))
  const deOutros = itens.filter((i) => !idsCandidatos.has(i.itemId))
  const segunda = casarLinhasComItens(
    semItemAgencia.map((s) => ({ ...linhas[s.linha], pessoas: s.pessoa ? [s.pessoa] : [] })),
    deOutros.map(paraCandidato)
  )
  const comOutro = new Set(segunda.casamentos.map((c) => c.linha))
  for (const c of segunda.casamentos) {
    const item = deOutros.find((i) => i.itemId === c.itemId)!
    const s = semItemAgencia[c.linha]
    avisos.push(
      `${linhas[s.linha].texto || s.pessoa}: está reservado com ${item.fornecedorNome ?? "outro fornecedor"} (viagem nº ${item.viagemNumero ?? "—"}). Para lançar nesta fatura, troque o fornecedor na reserva do item.`
    )
  }
  const semItem = semItemAgencia.filter((_, n) => !comOutro.has(n))

  if (achada?.bloqueado) avisos.push(`A agência ${achada.nome} está bloqueada no cadastro de fornecedores.`)

  const lidos: ItemLido[] = casamentos.map((c) => ({
    itemId: c.itemId,
    valor: campoValor(c.valor),
    linha: linhas[c.linha].texto,
    pessoa: c.pessoa,
  }))
  if (casamentos.some((c) => c.valor === null)) avisos.push("Algum item casado ficou sem valor na fatura — preencha à mão.")
  if (linhas.some((l) => l.pessoas.length > 1)) {
    avisos.push("Hospedagem com mais de um hóspede na mesma linha: o valor foi dividido em partes iguais — confira.")
  }

  // Conferência do total: linhas + taxa de serviço = total da fatura?
  const taxa = num(dados.taxa_servico) ?? 0
  const total = num(dados.valor_total)
  const somaLinhas = linhas.reduce((s, l) => s + (l.valor ?? 0), 0)
  if (total !== null && Math.abs(somaLinhas + taxa - total) > 0.05) {
    avisos.push(
      `A soma das linhas (${campoValor(somaLinhas)}) mais a taxa de serviço (${campoValor(taxa)}) não bate com o total da fatura (${campoValor(total)}).`
    )
  }

  const formaLida = str(dados.forma_pagamento)
  const forma = (FORMAS_PAGAMENTO_COMPRAS as readonly string[]).includes(formaLida) ? formaLida : ""
  const emissao = dataIso(dados.emissao)
  if (!emissao) avisos.push("A data de emissão não foi encontrada — preencha à mão.")

  return {
    fornecedor,
    agenciaLida,
    numero: str(dados.numero),
    emissao,
    vencimento: dataIso(dados.vencimento),
    forma,
    taxas: taxa > 0 ? campoValor(taxa) : "",
    valorTotal: total,
    itens: lidos,
    semItem: semItem.map((s) => ({
      texto: linhas[s.linha].texto,
      pessoa: s.pessoa,
      valor: campoValor(linhas[s.linha].valor),
    })),
    avisos,
  }
}
