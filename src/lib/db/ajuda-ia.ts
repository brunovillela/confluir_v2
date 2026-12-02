import "server-only"

import { BASE_AJUDA } from "@/lib/ajuda/base-conhecimento"
import { INSTRUCAO_FONTES } from "@/lib/ajuda/fontes"
import { AREAS_AJUDA } from "@/lib/ajuda/manifesto"
import { selecionarArtigos, type ArtigoSelecionavel } from "@/lib/ajuda/selecao"
import { pessoasComAcesso } from "@/lib/db/acessos"
import { gerarTextoIA } from "@/lib/ia"

const SYSTEM = `Você é o assistente do Manual do Confluir, um sistema de gestão sindical. Sua tarefa é responder à PERGUNTA de quem usa o sistema, com base EXCLUSIVA no MANUAL fornecido e no funcionamento nele descrito.

Regras:
- Responda em português, de forma direta e prática. Quando fizer sentido, dê o passo a passo e diga em qual ÁREA/tela a ação acontece.
- Se a ação pertencer a uma ÁREA a que QUEM PERGUNTA não tem acesso, avise isso e indique QUEM ela pode procurar — escolhendo, entre as PESSOAS listadas, alguém que tenha acesso à área relevante (cite o nome). Se não houver ninguém, oriente a procurar a administração/coordenação.
- O MANUAL vem em trechos escolhidos pelas palavras da pergunta, cada um com o título e o endereço do artigo. Quando a resposta vier de um artigo, cite o título dele para a pessoa ler o resto. Se os trechos não respondem mas um dos OUTROS ARTIGOS parece tratar do assunto, indique esse artigo pelo título.
- Se a pergunta não estiver coberta pelo manual, seja honesto ("isso não está no manual") e, se possível, indique quem pode ajudar.
- NUNCA invente funcionalidades, telas ou dados. NÃO exponha e-mails, CPFs ou dados pessoais — indique pessoas apenas pelo nome.
- Use texto simples (sem markdown pesado): parágrafos curtos e hífens "- " para listas. Seja conciso (até ~10 linhas).`

let artigosCache: ArtigoSelecionavel[] | null = null

/** A base gerada do manual, com o título de cada artigo vindo do índice. */
function artigosDoManual(): ArtigoSelecionavel[] {
  if (!artigosCache) {
    const titulos = new Map<string, string>()
    for (const area of AREAS_AJUDA)
      for (const art of area.artigos) titulos.set(`${area.slug}/${art.slug}`, art.titulo)
    artigosCache = BASE_AJUDA.map((a) => ({
      ...a,
      titulo: titulos.get(`${a.area}/${a.slug}`),
    }))
  }
  return artigosCache
}

function tituloDaArea(slug: string): string {
  return AREAS_AJUDA.find((a) => a.slug === slug)?.titulo ?? slug
}

function indiceDoManual(incluidos: { area: string; slug: string }[]): string {
  const ja = new Set(incluidos.map((a) => `${a.area}/${a.slug}`))
  return AREAS_AJUDA.map((area) => {
    const resto = area.artigos.filter((a) => !ja.has(`${area.slug}/${a.slug}`))
    return resto.length ? `- ${area.titulo}: ${resto.map((a) => a.titulo).join("; ")}` : ""
  })
    .filter(Boolean)
    .join("\n")
}

export async function responderPerguntaAjuda(
  pergunta: string,
  quemPergunta: { nome: string | null; areas: string[] },
  /** `comFontes`: a resposta termina com a linha FONTES (lib/ajuda/fontes.ts). */
  opcoes: { processo?: string; comFontes?: boolean } = {}
): Promise<{ texto?: string; erro?: string }> {
  const p = pergunta.trim()
  if (p.length < 3) return { erro: "Escreva sua pergunta com um pouco mais de detalhe." }
  if (p.length > 1000) return { erro: "Pergunta muito longa. Resuma um pouco." }

  const pessoas = await pessoasComAcesso()

  // O manual inteiro não cabe no contexto: vão os trechos ligados à pergunta.
  const { artigos, semCasamento } = selecionarArtigos(p, artigosDoManual(), {
    orcamento: 100000,
    reserva: (a) => a.area === "introducao",
  })
  const manual =
    (semCasamento
      ? "(Nenhum trecho do manual tem as palavras da pergunta; seguem os artigos da Introdução.)\n\n"
      : "") +
    artigos
      .map((a) => {
        const endereco = `/painel/ajuda/${a.area}${a.slug === "index" ? "" : `/${a.slug}`}`
        const cabeca = `## ${a.titulo ?? a.slug} (${tituloDaArea(a.area)} — ${endereco})${a.parcial ? " [só os trechos ligados à pergunta]" : ""}`
        return `${cabeca}\n${a.trechos.join("\n[…]\n")}`
      })
      .join("\n\n") +
    `\n\n---\nOUTROS ARTIGOS DO MANUAL (não incluídos acima; se a resposta puder estar num deles, indique-o pelo título):\n${indiceDoManual(artigos)}`

  const listaPessoas =
    pessoas
      .map(
        (pe) =>
          `- ${pe.nome}: ${pe.admin ? "Administração (todas as áreas)" : pe.areas.join(", ")}`
      )
      .join("\n") || "(nenhuma pessoa com acesso cadastrada)"

  const prompt = `MANUAL DO CONFLUIR:
${manual}

---
PESSOAS DA ORGANIZAÇÃO E AS ÁREAS A QUE TÊM ACESSO (use para indicar quem procurar):
${listaPessoas}

---
QUEM PERGUNTA: ${quemPergunta.nome ?? "usuário"} — tem acesso a: ${
    quemPergunta.areas.join(", ") || "nenhuma área"
  }

PERGUNTA: ${p}`

  return gerarTextoIA({
    processo: opcoes.processo ?? "painel.ajuda",
    system: opcoes.comFontes ? `${SYSTEM}\n${INSTRUCAO_FONTES}` : SYSTEM,
    prompt,
  })
}
