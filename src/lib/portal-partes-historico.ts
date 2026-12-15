import {
  definicaoDaParte,
  mesmoValor,
  opcoesPadrao,
  ROTULO_ESTADO_PARTE,
  type ChaveParte,
  type EstadoParte,
  type OpcaoParte,
} from "@/lib/portal-partes-constantes"

/**
 * Filiados › Área do associado: as últimas alterações de cada parte no
 * próprio cartão (decisão de 15/12/2026, item 24 da análise de 10/12). Quem
 * tem Gestão da filiação vê o que mudou sem precisar da Auditoria, que segue
 * com a trilha inteira ("Ver histórico", para quem a abre).
 *
 * A trilha é a da auditoria genérica: numa atualização, o gatilho guarda em
 * `antes` e `depois` só os campos que mudaram; na primeira gravação, `depois`
 * traz a linha inteira — e o "antes" é o padrão do catálogo, que valia até
 * ali. Aqui ela vira frases com os rótulos do catálogo, nunca o JSON cru.
 *
 * Puro (sem server-only nem banco): serve à página e aos testes de unidade.
 */

export type AlteracaoDaParte = {
  operacao: "INSERT" | "UPDATE" | "DELETE"
  antes: Record<string, unknown> | null
  depois: Record<string, unknown> | null
}

const CORTE = 120

function curto(texto: string): string {
  const t = texto.replace(/\s+/g, " ").trim()
  return t.length > CORTE ? `${t.slice(0, CORTE - 1).trimEnd()}…` : t
}

function dataBR(valor: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ""))
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null
}

function rotuloDoEstado(valor: unknown): string | null {
  return typeof valor === "string" && valor in ROTULO_ESTADO_PARTE
    ? ROTULO_ESTADO_PARTE[valor as EstadoParte].toLowerCase()
    : null
}

/** O valor de uma opção em palavras: "ligada", "3 dias", "Telefone, E-mail". */
export function valorDaOpcaoEmTexto(opcao: OpcaoParte, valor: unknown): string {
  switch (opcao.tipo) {
    case "booleano":
      return valor === true ? "ligada" : valor === false ? "desligada" : "sem valor"
    case "numero": {
      const t = String(valor ?? "").trim()
      if (!t) return "sem valor"
      return opcao.unidade ? `${t} ${opcao.unidade}` : t
    }
    case "texto": {
      const t = String(valor ?? "").trim()
      return t ? `“${curto(t)}”` : "em branco"
    }
    case "lista": {
      const itens = Array.isArray(valor) ? valor.map(String) : []
      if (itens.length === 0) return "nenhum"
      return itens.map((v) => opcao.itens.find((i) => i.valor === v)?.rotulo ?? v).join(", ")
    }
  }
}

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {}
}

/**
 * O que mudou numa gravação da parte, uma frase por mudança. Vazio: nada de
 * negócio mudou (só quem gravou, por exemplo) — a página não mostra a linha.
 * Opção que saiu do catálogo não aparece (não há rótulo para ela).
 */
export function resumoDaAlteracaoDaParte(chave: ChaveParte, alteracao: AlteracaoDaParte): string[] {
  if (alteracao.operacao === "DELETE") return ["Configuração apagada: a parte voltou ao padrão."]
  const def = definicaoDaParte(chave)
  const depois = alteracao.depois ?? {}
  const primeira = alteracao.operacao === "INSERT"
  // Na primeira gravação, o "antes" é o padrão: habilitada, sem recado nem
  // previsão, com as opções do catálogo.
  const antes: Record<string, unknown> = primeira
    ? { estado: "habilitada", mensagem: null, retorno_previsto: null, opcoes: opcoesPadrao(chave) }
    : (alteracao.antes ?? {})
  const mudou = (campo: string) => campo in depois && !mesmoValorBruto(antes[campo], depois[campo])

  const frases: string[] = []
  if (mudou("estado")) {
    const de = rotuloDoEstado(antes.estado)
    const para = rotuloDoEstado(depois.estado)
    if (para) frases.push(de ? `Estado: de ${de} para ${para}.` : `Estado: ${para}.`)
  }
  if (mudou("mensagem")) {
    const t = String(depois.mensagem ?? "").trim()
    frases.push(t ? `Mensagem ao associado: “${curto(t)}”.` : "Mensagem ao associado apagada.")
  }
  if (mudou("retorno_previsto")) {
    const data = dataBR(depois.retorno_previsto)
    frases.push(data ? `Previsão de retorno: ${data}.` : "Previsão de retorno apagada.")
  }
  if ("opcoes" in depois) {
    // Chave que falta vale o padrão (como na leitura: normalizarOpcoes).
    const padrao = opcoesPadrao(chave) as Record<string, unknown>
    const de = objeto(antes.opcoes)
    const para = objeto(depois.opcoes)
    const valor = (o: Record<string, unknown>, k: string) => (k in o ? o[k] : padrao[k])
    for (const opcao of def.opcoes) {
      const novo = valor(para, opcao.chave)
      if (mesmoValor(valor(de, opcao.chave), novo)) continue
      frases.push(`${opcao.rotulo}: ${valorDaOpcaoEmTexto(opcao, novo)}.`)
    }
  }
  return frases
}

/** estado, mensagem e previsão: texto, com nulo e vazio iguais. */
function mesmoValorBruto(a: unknown, b: unknown): boolean {
  return String(a ?? "").trim() === String(b ?? "").trim()
}
