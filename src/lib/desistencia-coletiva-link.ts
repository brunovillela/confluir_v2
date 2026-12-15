import { CONDICAO_COLETIVA, ORDEM_DESFILIACAO, ORDEM_FILIACAO_COLETIVA } from "@/lib/filiacao"

/**
 * Desistência da FILIAÇÃO COLETIVA — as regras puras do link e do
 * comprovante (sem server-only nem banco), para a página pública
 * (/desistir/<token>), o acompanhamento do portal e os testes de unidade. A
 * leitura do banco, o token e a gravação ficam em
 * src/lib/db/desistencia-coletiva.ts.
 */

/** A trilha normal de desfiliação, para onde vai quem desiste. */
export const EM_DESFILIACAO: ReadonlySet<string> = new Set<string>(ORDEM_DESFILIACAO)

/** Etapas da trilha coletiva depois do prazo (informada à fonte → Ativo). */
export const DEPOIS_DO_PRAZO: ReadonlySet<string> = new Set<string>(
  ORDEM_FILIACAO_COLETIVA.filter((c) => c !== CONDICAO_COLETIVA)
)

/** O que o link mostra, antes de completar protocolo, nome e empresa no servidor. */
export type EstadoDoLink =
  | { estado: "registrado"; em: string | null }
  | { estado: "vencido"; prazo: string }
  | { estado: "encerrado" }
  | { estado: "aberto"; prazo: string }

/**
 * A decisão da página do link, já com os valores normalizados pelo servidor
 * (datas em AAAA-MM-DD). `filiacao` é null quando o cadastro não existe mais
 * ou foi excluído (a reversão do lote marca assim quem ele criou);
 * `desistencia` é a marca do item DESTE lote.
 *
 * A ordem importa. O lote do cadastro é conferido ANTES do prazo: um lote
 * revertido (cadastro excluído, ou devolvido à condição anterior sem o lote)
 * desliga o link em qualquer data. Antes, passado o prazo, ele caía em
 * "vencido" e dizia "você ainda pode pedir a desfiliação" a quem nem estava
 * mais filiado. Quem seguiu a trilha normal (maturação) continua no mesmo
 * lote e vê o prazo vencido; quem desistiu vê a desistência registrada.
 *
 * Depois do prazo, "vencido" (que oferece o pedido de desfiliação) só para
 * quem segue na trilha coletiva. No mesmo lote, a condição trocada na ficha
 * (excluído do quadro, falecido, inativo) ou uma desfiliação sem a marca no
 * item desligam o link: "encerrado", sem oferecer o pedido de desfiliação.
 */
export function estadoDoLink(e: {
  link: { coletivaId: string; prazo: string }
  filiacao: { condicao: string | null; prazo: string | null; coletivaId: string | null } | null
  desistencia: { em: string | null } | null
  hoje: string
}): EstadoDoLink {
  // Já desistiu por este lote: confirma, mesmo depois do prazo.
  if (e.desistencia) return { estado: "registrado", em: e.desistencia.em }

  // Cadastro que sumiu ou saiu deste lote (reversão, cadastro atualizado pela entidade).
  const f = e.filiacao
  if (!f || f.coletivaId !== e.link.coletivaId) return { estado: "encerrado" }

  // Vale o menor dos dois: o do link e o do banco (a gestão pode ter mudado).
  const prazo = f.prazo && f.prazo < e.link.prazo ? f.prazo : e.link.prazo
  const condicao = String(f.condicao ?? "")
  // Prazo vencido: "vencido" só na trilha coletiva (a coletiva ainda não
  // amadurecida ou o que vem depois dela). As demais condições do mesmo lote
  // (excluído, falecido, inativo, desfiliação sem a marca no item) não são de
  // quem continua filiado pelo lote: o link não está mais disponível.
  if (prazo < e.hoje) {
    return condicao === CONDICAO_COLETIVA || DEPOIS_DO_PRAZO.has(condicao)
      ? { estado: "vencido", prazo }
      : { estado: "encerrado" }
  }

  // Dentro do prazo, a filiação deste lote só sai para a desfiliação pela
  // desistência (o item do lote é acessório e pode não ter sido marcado).
  if (EM_DESFILIACAO.has(condicao)) return { estado: "registrado", em: null }
  // A maturação diária avança quem tem prazo <= hoje: no último dia, depois
  // que ela roda, a filiação já seguiu a trilha. Para a pessoa, o prazo
  // terminou — não é um link "indisponível".
  if (prazo <= e.hoje && DEPOIS_DO_PRAZO.has(condicao)) return { estado: "vencido", prazo }
  if (condicao !== CONDICAO_COLETIVA) return { estado: "encerrado" }
  return { estado: "aberto", prazo }
}

/**
 * A frase do comprovante depois da desistência. `enviado`: true quando o
 * e-mail com o comprovante saiu de fato; false quando não saiu (sem e-mail no
 * cadastro, envio barrado ou falha); null quando não se sabe — a reabertura
 * do link, que não lê o e-mail do cadastro (a página é pública e só mostra
 * nome parcial, empresa e prazo). Antes, a página dizia sempre "O comprovante
 * foi enviado para o seu e-mail", e quem não tinha e-mail ficava sem anotar o
 * protocolo.
 *
 * `comProtocolo`: a tela mostra o protocolo. Sem ele, não há o que anotar:
 * só a confirmação do envio, quando houve.
 */
export function fraseDoComprovante(enviado: boolean | null, comProtocolo = true): string {
  if (enviado === true) return "O comprovante foi enviado para o seu e-mail."
  if (!comProtocolo) return ""
  if (enviado === false) return "Anote o protocolo ou tire um print desta tela: ele é o seu comprovante."
  return "Guarde o protocolo (anote ou tire um print desta tela). Se houver e-mail no seu cadastro, o comprovante também segue para ele."
}

/**
 * A marca do envio que volta pela URL depois de desistir: só "1" quer dizer
 * enviado. É um valor fechado — nada da URL aparece na tela, e o e-mail
 * nunca vai nela.
 */
export function comprovanteEnviadoDaUrl(v: string | string[] | undefined): boolean {
  return (Array.isArray(v) ? v[0] : v) === "1"
}
