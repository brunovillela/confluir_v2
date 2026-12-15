/**
 * Eventos — tipos e listas que o CLIENTE também precisa.
 *
 * Existe porque `lib/db/eventos*.ts` é `server-only`: um componente cliente que
 * importe de lá, ainda que só o tipo, quebra o build. Mesmo motivo dos outros
 * `*-constantes.ts` do projeto.
 */

export type ModoFoto = "nenhuma" | "visual" | "biometrica"

export type ConfigEventos = {
  modo_foto: ModoFoto
  retencao_foto_dias: number
  controle_acesso_nome: string | null
  controle_acesso_exclusao_manual: boolean
}

/**
 * O modo da foto é a decisão mais pesada do módulo: é ele que define o REGIME
 * LEGAL do que se coleta. Por isso cada opção carrega a explicação junto — a
 * tela não deve obrigar quem decide a saber a lei de cor.
 */
export const MODOS_FOTO: {
  valor: ModoFoto
  rotulo: string
  regime: string
}[] = [
  {
    valor: "nenhuma",
    rotulo: "Não pedir foto",
    regime: "Nenhum dado de imagem é coletado.",
  },
  {
    valor: "visual",
    rotulo: "Foto para conferência na portaria",
    regime:
      "A recepção compara com o olho humano. É dado pessoal comum — não há reconhecimento facial.",
  },
  {
    valor: "biometrica",
    rotulo: "Foto para reconhecimento facial (catraca)",
    regime:
      "A imagem alimenta identificação automática. É DADO PESSOAL SENSÍVEL (LGPD art. 5º, II e art. 11) e exige consentimento específico e destacado.",
  },
]

export type CampoExtra = {
  id: string
  rotulo: string
  tipo: string
  opcoes: string[]
  ajuda: string | null
  obrigatorio: boolean
  ordem: number
  ativo: boolean
  respostas: number
}

export const TIPOS_CAMPO: { valor: string; rotulo: string }[] = [
  { valor: "texto", rotulo: "Texto" },
  { valor: "numero", rotulo: "Número" },
  { valor: "data", rotulo: "Data" },
  { valor: "selecao", rotulo: "Escolha entre opções" },
  { valor: "sim_nao", rotulo: "Sim ou não" },
]

// ── Cancelar a inscrição pelo portal ─────────────────────────────────────────

/** Situações em que o próprio associado pode cancelar ou desistir (A81). */
export const SITUACOES_QUE_SE_CANCELAM: ReadonlySet<string> = new Set(["confirmada", "pendente", "lista_espera"])

/** O mínimo da inscrição para a regra abaixo (o EventoDoFiliado do portal tem tudo isso). */
export type InscricaoDoPortal = {
  presencas: number
  inscricaoId: string | null
  situacao: string | null
  evento: { situacao?: string | null }
}

/** A inscrição ainda se cancela: sem presença registrada e com o evento de pé. */
export function podeDesistirDe(e: InscricaoDoPortal): boolean {
  return (
    e.presencas === 0 &&
    Boolean(e.inscricaoId) &&
    e.evento.situacao !== "cancelado" &&
    SITUACOES_QUE_SE_CANCELAM.has(e.situacao ?? "")
  )
}

/**
 * O que a página de Eventos lista para cancelar quando a parte está
 * desabilitada (InscricoesQueSeCancelam) — e o que o Início mostra nesse caso,
 * com o caminho até lá: a mesma regra nos dois lugares, para o Início nunca
 * apontar um item que a página não mostra.
 */
export function inscricaoQueSeCancela(e: InscricaoDoPortal & { passado: boolean; inscrito: boolean }): boolean {
  return !e.passado && e.inscrito && podeDesistirDe(e)
}

/**
 * A frase "se não puder ir" dos e-mails de inscrição, uma só para o recibo e
 * para os lembretes da véspera não se desencontrarem:
 * - `portal`: a entidade permite cancelar pelo portal (Área do associado ›
 *   Eventos › Permitir cancelar a inscrição pelo portal);
 * - `sindicato`: a opção está desligada — mandar cancelar no portal levaria a
 *   um botão que não existe;
 * - `organizacao`: quem não tem portal (convidados e o público do link).
 */
export function seNaoPuderIr(caminho: "portal" | "sindicato" | "organizacao"): string {
  const como =
    caminho === "portal"
      ? "cancele a inscrição no portal"
      : caminho === "sindicato"
        ? "avise o sindicato"
        : "avise a organização"
  return `Se não puder ir, ${como} para liberar a vaga para quem está na fila.`
}
