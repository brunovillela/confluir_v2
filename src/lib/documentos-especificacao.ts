import { textoParaCorpo } from "@/lib/documentos-base"
import { CAMPOS_CONTEUDO, type ConteudoTreinamento } from "@/lib/treinamentos"

/**
 * Especificação de treinamento: as partes que saem do cadastro em Pessoal ›
 * Treinamentos. O texto nunca é escrito à mão no documento; o que falta no
 * cadastro vira [PREENCHER: …] e impede o envio. Puro.
 */

export type DadosDoTreinamento = ConteudoTreinamento & { treinamento: string | null; carga_horaria: number | null; vencimento_meses: number | null }

const PARTE_DO_CAMPO: Record<keyof ConteudoTreinamento, string> = {
  publico_alvo: "publico",
  objetivos: "objetivos_aprendizagem",
  conteudo: "conteudo",
  metodologia: "metodologia",
  avaliacao: "avaliacao",
}

export function textosDaEspecificacao(t: DadosDoTreinamento): { chave: string; texto: string }[] {
  const carga = t.carga_horaria === null ? "[PREENCHER: carga horária]" : `${Number(t.carga_horaria).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} h`
  const validade = t.vencimento_meses ? `${t.vencimento_meses} ${t.vencimento_meses === 1 ? "mês" : "meses"}` : "não expira"
  return [
    { chave: "identificacao", texto: textoParaCorpo(`- Treinamento: ${t.treinamento?.trim() || "[PREENCHER: nome do treinamento]"}\n- Carga horária: ${carga}\n- Validade do certificado: ${validade}`) },
    ...CAMPOS_CONTEUDO.map((c) => ({
      chave: PARTE_DO_CAMPO[c.nome],
      texto: textoParaCorpo(t[c.nome] ?? "") || `[PREENCHER: ${c.rotulo.toLowerCase()}, no cadastro do treinamento]`,
    })),
  ]
}

/** Texto inicial das partes comuns; quem elabora pode mudar. */
export const TEXTOS_INICIAIS: Record<string, string> = {
  objetivo: "Descrever este treinamento: a quem se destina, o que ensina, como é dado e como é avaliado.",
  registros: "Ficha de presença de cada turma e certificados dos participantes.",
  vigencia: "Esta especificação vale a partir da aprovação. Mudança no treinamento gera uma revisão nova.",
}

/** O documento diz o mesmo que o cadastro? Parte que as regras não usam não conta. */
export function especificacaoIgual(
  revisao: { titulo: string; partes: { chave: string; texto: string | null; omitida: boolean }[] },
  t: DadosDoTreinamento
): boolean {
  const esperado = new Map(textosDaEspecificacao(t).map((x) => [x.chave, x.texto]))
  return (
    revisao.titulo === (t.treinamento ?? "").trim() &&
    revisao.partes.every((p) => !esperado.has(p.chave) || (!p.omitida && (p.texto ?? "") === esperado.get(p.chave)))
  )
}
