import type { EstadoParte } from "@/lib/portal-partes-constantes"

/**
 * Cobranças da contribuição: por que o aviso da cobrança (e o do recebimento)
 * não chega ao associado, e as frases do painel. Sem imports de servidor:
 * a tela, as ações e os testes usam as mesmas regras.
 *
 * Só informa, nunca bloqueia: com a Contribuição desabilitada, as cobranças
 * continuam sendo geradas (o catálogo da Área do associado manda assim), mas
 * avisarFiliado descarta o aviso, porque ele leva a uma página que o
 * associado não vê. Com o portal fora do ar, o aviso fica só no sino, e
 * nenhum e-mail sai. O mesmo padrão de avisarFaltasDaRemessa
 * (src/lib/db/contribuicao-avisos.ts), que lê a parte antes de avisar.
 */

export type MotivoSemAvisoDaCobranca = "contribuicao_desabilitada" | "portal_fora_do_ar"

/** O que avisarFiliado devolve (src/lib/db/portal-avisos.ts), sem importar o módulo de servidor. */
type ResultadoDoAviso = false | "sino" | "email"

/**
 * O motivo vem da Área do associado. A Contribuição desabilitada vem antes:
 * nesse caso o aviso é descartado qualquer que seja o estado do portal.
 * Suspensa não para o aviso. null (leitura que falhou): sem motivo, porque na
 * dúvida a parte vale.
 */
export function motivoSemAvisoDaCobranca(
  estados: { contribuicao: EstadoParte; portal: EstadoParte } | null
): MotivoSemAvisoDaCobranca | null {
  if (!estados) return null
  if (estados.contribuicao === "desabilitada") return "contribuicao_desabilitada"
  if (estados.portal === "desabilitada") return "portal_fora_do_ar"
  return null
}

export type ResumoDaGeracao = {
  geradas: number
  semValor: number
  jaExistiam: number
  avisadas: number
  soNoSino: number
  motivoSemAviso?: MotivoSemAvisoDaCobranca | null
  /**
   * O portal inteiro também fora do ar. Só pesa com a Contribuição
   * desabilitada (o motivo que vem antes): aí suspendê-la não basta, porque o
   * associado não entra para ver o QR e nenhum e-mail sai.
   */
  portalForaDoAr?: boolean
}

/**
 * A frase do resultado de "Gerar cobranças". Sem motivo, a de sempre. Com
 * motivo, só quando houve cobrança nova e os números batem com ele (a
 * configuração pode mudar no meio do laço): ninguém avisado com a
 * Contribuição desabilitada; nenhum e-mail, e algum sino, com o portal fora
 * do ar.
 */
export function resumoDaGeracao(r: ResumoDaGeracao): string {
  const contagem = `${r.geradas} cobrança(s) gerada(s)${r.jaExistiam ? `, ${r.jaExistiam} já existia(m)` : ""}${r.semValor ? `, ${r.semValor} sem valor definido` : ""}`
  const motivo = r.motivoSemAviso ?? null
  if (motivo === "contribuicao_desabilitada" && r.geradas > 0 && r.avisadas + r.soNoSino === 0) {
    const remedio = r.portalForaDoAr
      ? "O portal também está fora do ar: avise por outro canal, ou suspenda a Contribuição e ponha o portal no ar de novo."
      : "Avise por outro canal ou mude a Contribuição para suspensa."
    return `${contagem}. Ninguém foi avisado: a Contribuição está desabilitada na Área do associado e o associado não vê o QR no portal. ${remedio}`
  }
  if (motivo === "portal_fora_do_ar" && r.geradas > 0 && r.avisadas === 0 && r.soNoSino > 0) {
    return `${contagem}. O aviso ficou guardado no sino para quando o portal voltar; nenhum e-mail saiu, porque o portal está fora do ar.`
  }
  return `${contagem}; ${r.avisadas} avisado(s) por e-mail${r.soNoSino ? ` e ${r.soNoSino} só pelo portal (sem e-mail no cadastro, aviso por e-mail desligado ou envio recusado)` : ""}.`
}

/**
 * A frase do resultado de "Dar baixa". `aviso` ausente: a cobrança já estava
 * paga e ninguém foi avisado de novo.
 */
export function resumoDaBaixa(
  aviso: ResultadoDoAviso | undefined,
  motivo: MotivoSemAvisoDaCobranca | null | undefined
): string {
  if (aviso === "email") return "Baixa registrada; filiado avisado por e-mail."
  if (aviso === "sino") {
    return motivo === "portal_fora_do_ar"
      ? "Baixa registrada; o aviso ficou guardado no sino para quando o portal voltar (nenhum e-mail saiu, porque o portal está fora do ar)."
      : "Baixa registrada; o aviso ficou só no portal (sem e-mail no cadastro, aviso por e-mail desligado ou envio recusado)."
  }
  if (aviso === false && motivo === "contribuicao_desabilitada") {
    return "Baixa registrada; o filiado não foi avisado: a Contribuição está desabilitada no portal."
  }
  return "Baixa registrada."
}

/**
 * A faixa da página de cobranças, antes do clique (o aviso perdido não volta).
 * `parte`: o cartão da Área do associado onde se muda; `semAcesso`: o que
 * fazer para quem não abre a Área do associado. O painel não mostra o copia
 * e cola, então a faixa não sugere mandá-lo. `portalForaDoAr`: o portal
 * inteiro também fora do ar, junto com a Contribuição desabilitada; aí
 * suspender a Contribuição não basta, e a faixa diz isso.
 */
export function textoDaFaixa(
  motivo: MotivoSemAvisoDaCobranca,
  portalForaDoAr = false
): {
  titulo: string
  texto: string
  parte: "contribuicao" | "portal"
  semAcesso: string
} {
  if (motivo === "contribuicao_desabilitada") {
    const texto =
      "As cobranças continuam sendo geradas, mas o associado não vê o QR e ninguém é avisado — nem pelo sino, nem por e-mail."
    return portalForaDoAr
      ? {
          titulo: "A Contribuição está desabilitada no portal",
          texto: `${texto} O portal inteiro também está fora do ar.`,
          parte: "contribuicao",
          semAcesso:
            "Avise por outro canal ou peça a quem gerencia a Área do associado para suspender a Contribuição e pôr o portal no ar de novo.",
        }
      : {
          titulo: "A Contribuição está desabilitada no portal",
          texto,
          parte: "contribuicao",
          semAcesso: "Avise por outro canal ou peça a quem gerencia a Área do associado para suspender a Contribuição.",
        }
  }
  return {
    titulo: "O portal está fora do ar",
    texto:
      "As cobranças continuam sendo geradas, mas o associado não entra para ver o QR. O aviso fica guardado no sino para quando o portal voltar, e nenhum e-mail sai.",
    parte: "portal",
    semAcesso: "Se for urgente, avise por outro canal ou peça a quem gerencia a Área do associado.",
  }
}
