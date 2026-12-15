/**
 * Acompanhamento (quem está em processo): os avisos que voltam pela URL
 * depois de uma ação. A URL leva só um CÓDIGO fixo, e o texto sai daqui —
 * a regra A131 do portal (AvisoDaUrl). Antes, a página mostrava qualquer
 * frase vinda de ?erro= e ?ok=, e ?desistencia= dizia "Desistência
 * registrada" sem nada registrado. Código fora do mapa não aparece.
 *
 * Puro (sem server-only nem banco), como primeiro-acesso/regras.ts: serve às
 * actions, à página e aos testes de unidade.
 */

import type { ParadaNoPortal } from "@/lib/portal-partes-constantes"

/** O que deu certo: ?ok=<código>. */
const OK = new Map<string, string>([
  ["pedido", "Pedido enviado. A resposta da entidade aparece aqui e chega por e-mail."],
  ["mensagem", "Mensagem enviada."],
])

/** O que deu errado: ?erro=<código>. "atendimento" fica de fora: o texto é o da pausa (avisoErro). */
const ERRO = new Map<string, string>([
  ["confirmacao", "Digite CONFIRMO para concluir a desistência."],
  ["prazo", "A desistência online vale apenas durante o prazo da filiação coletiva."],
  [
    "desistencia",
    "Não foi possível registrar a desistência agora. Recarregue a página para ver a situação e tente de novo.",
  ],
  ["invalido", "Pedido inválido."],
  ["assunto", "Escolha um assunto da lista."],
  ["titulo", "Resuma o pedido em poucas palavras (pelo menos 5 letras)."],
  ["texto", "Conte um pouco mais sobre o que você precisa."],
  ["resposta", "Escreva a mensagem."],
  // A equipe concluiu a solicitação com a página aberta: repetir não adianta.
  ["concluida", "Esta solicitação foi concluída. Se o assunto voltou, faça um novo pedido nesta página."],
  ["envio", "Não foi possível enviar agora. Tente de novo em instantes."],
  // Tentar de novo não resolve: o cadastro precisa ser corrigido pela entidade.
  ["sem_cpf", "Seu cadastro está sem CPF válido. Fale com a entidade para corrigir."],
])

export type CodigoOk = "pedido" | "mensagem"
export type CodigoErro =
  | "atendimento"
  | "confirmacao"
  | "prazo"
  | "desistencia"
  | "invalido"
  | "assunto"
  | "titulo"
  | "texto"
  | "resposta"
  | "concluida"
  | "envio"
  | "sem_cpf"

/** A pausa do Atendimento quando a página não tem o texto dela (leitura que falhou ou já voltou). */
const RESERVA_ATENDIMENTO = "O atendimento pelo portal está parado agora."

/** O primeiro valor do parâmetro (?erro=a&erro=b chega como lista). */
function um(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

/** O texto de ?ok=, ou null para o que não é código conhecido. */
export function avisoOk(bruto: string | string[] | undefined): string | null {
  const c = um(bruto)
  return c !== undefined ? (OK.get(c) ?? null) : null
}

/**
 * O texto de ?erro=, ou null para o que não é código conhecido. O código
 * "atendimento" (a recusa do Atendimento suspenso, desabilitado ou do portal
 * pausado) mostra a pausa que a página já calcula (`bloqueio`): o texto da
 * gestão não passa pela URL.
 */
export function avisoErro(bruto: string | string[] | undefined, bloqueio: string | null): string | null {
  const c = um(bruto)
  if (c === "atendimento") return bloqueio ?? RESERVA_ATENDIMENTO
  return c !== undefined ? (ERRO.get(c) ?? null) : null
}

/**
 * O código de um erro de abrirAtendimento ou responderComoFiliado: pelo campo
 * que eles apontam (src/lib/db/portal-atendimentos.ts). Na resposta, o único
 * campo é o texto, e o `codigo` diz a recusa que não se resolve tentando de
 * novo: a solicitação concluída (com a página aberta, a equipe concluiu) e a
 * que não se acha (inválido). No pedido, o cadastro sem CPF tem código
 * próprio (tentar de novo não resolve). O resto (falha ao gravar) vira o
 * genérico de envio.
 */
export function codigoDoErro(r: { campo?: string; codigo?: string }, quando: "pedido" | "resposta"): CodigoErro {
  if (quando === "resposta") {
    if (r.codigo === "concluida") return "concluida"
    if (r.codigo === "nao_encontrada") return "invalido"
    return r.campo === "texto" ? "resposta" : "envio"
  }
  if (r.codigo === "sem_cpf") return "sem_cpf"
  if (r.campo === "assunto" || r.campo === "titulo" || r.campo === "texto") return r.campo
  return "envio"
}

/**
 * "Fale com a entidade" sem o Atendimento (decisão de 15/12/2026, item 12 da
 * análise de 10/12): as conversas continuam à vista, mas a pessoa precisa
 * saber, no alto do cartão e antes delas, que o atendimento pelo portal não
 * está habilitado — e o que isso muda para ela. A resposta que a equipe der
 * com a parte desabilitada ou o portal fora do ar não gera e-mail; com a
 * pausa (parte suspensa ou portal em consulta) os avisos seguem, então o
 * texto não fala de e-mail.
 *
 * `parada` null: o Atendimento não abre por outro motivo (sem assuntos
 * configurados ou a atualização do sistema pendente).
 */
export type ParadaDoAtendimento = ParadaNoPortal | null

const TITULO_PARADO: Record<Exclude<ParadaDoAtendimento, null> | "outra", string> = {
  parte_desabilitada: "O atendimento pelo portal não está habilitado.",
  parte_suspensa: "O atendimento pelo portal está pausado.",
  portal_em_consulta: "O portal está em modo de consulta: nada pode ser enviado agora.",
  portal_fora_do_ar: "O portal do associado está fora do ar, e o atendimento por aqui também.",
  outra: "O atendimento pelo portal não está disponível agora.",
}

export function avisoAtendimentoParado(p: {
  parada: ParadaDoAtendimento
  temConversas: boolean
  /** O recado que a entidade escreveu ao parar (sem a previsão). */
  recado?: string | null
  /** A previsão de retorno já em data (dd/mm/aaaa). */
  volta?: string | null
}): { titulo: string; texto: string } {
  const titulo = TITULO_PARADO[p.parada ?? "outra"]
  const pausa = p.parada === "parte_suspensa" || p.parada === "portal_em_consulta"
  const semEmail = p.parada === "parte_desabilitada" || p.parada === "portal_fora_do_ar"
  const frases: string[] = []
  const recado = p.recado?.trim()
  if (recado) frases.push(/[.!?]$/.test(recado) ? recado : `${recado}.`)
  if (p.volta) frases.push(`Previsão de retorno: ${p.volta}.`)
  if (p.temConversas) {
    frases.push(
      pausa
        ? "As suas conversas ficam abaixo só para leitura: responder e fazer novo pedido voltam quando a pausa acabar."
        : "As suas conversas ficam abaixo só para leitura: não dá para responder nem fazer novo pedido por aqui."
    )
    if (semEmail) frases.push("Se a entidade responder, a resposta aparece só nesta página — não chega por e-mail.")
  } else {
    frases.push("Não dá para fazer pedido por aqui.")
  }
  frases.push("Para falar com a entidade agora, use os canais no fim deste cartão.")
  return { titulo, texto: frases.join(" ") }
}
