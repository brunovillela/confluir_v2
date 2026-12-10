/**
 * LINHA DO TEMPO DA GESTÃO (29/11/2026) — a parte pura: rótulos e descrições.
 * Junta numa lista só o que muda na Gestão (IA, e-mail, acessos, chaves de
 * API, revisão de acessos) e os avisos automáticos do e-mail. A leitura do
 * banco fica em lib/db/gestao-linha-do-tempo.ts. Sem `server-only`: testada
 * em tests/unidade/gestao-linha-do-tempo.spec.ts.
 */

// Caminho relativo: os testes de unidade não resolvem o "@/".
import { ROTULO_PERMISSAO } from "./permissoes-catalogo"

export type AreaLinhaDoTempo = "ia" | "email" | "acessos" | "api" | "revisao"

export const AREAS_LINHA_DO_TEMPO: { valor: AreaLinhaDoTempo; rotulo: string }[] = [
  { valor: "acessos", rotulo: "Acessos e perfis" },
  { valor: "revisao", rotulo: "Revisão de acessos" },
  { valor: "ia", rotulo: "Inteligência Artificial" },
  { valor: "email", rotulo: "E-mail" },
  { valor: "api", rotulo: "Chaves de API" },
]

export function rotuloAreaLinhaDoTempo(area: string): string {
  return AREAS_LINHA_DO_TEMPO.find((a) => a.valor === area)?.rotulo ?? area
}

export function areaLinhaDoTempo(v: string | null | undefined): AreaLinhaDoTempo | null {
  return AREAS_LINHA_DO_TEMPO.some((a) => a.valor === v) ? (v as AreaLinhaDoTempo) : null
}

/** Ações gravadas em gestao_eventos (IA e e-mail). */
const ROTULO_ACAO: Record<string, string> = {
  // IA
  chave_cadastrada: "Cadastrou a chave de IA",
  chave_removida: "Removeu a chave de IA",
  chave_testada: "Testou a chave de IA",
  chave_recifrada: "Regravou a chave com a cifra atual",
  departamento_principal: "Alterou o departamento principal",
  preferencias: "Alterou a configuração da IA",
  modelos_processo: "Alterou o modelo por processo",
  cotas_departamento: "Alterou as cotas por departamento",
  minutos_humanos: "Ajustou o tempo humano do inventário",
  // E-mail
  email_controles: "Alterou os controles do e-mail",
  email_bloqueio: "Bloqueou um endereço de e-mail",
  email_liberacao: "Liberou um endereço de e-mail",
  email_corrigido: "Trocou nos cadastros um e-mail bloqueado",
  email_removido: "Excluiu dos cadastros um e-mail bloqueado",
  email_conta: "Cadastrou a conta própria de e-mail",
  email_conta_removida: "Voltou para a conta de e-mail da plataforma",
  email_remetente: "Alterou o remetente da conta própria",
  email_webhook: "Gerou o token do webhook de e-mail",
  // Revisão de acessos
  revisao_automatica: "Alterou a revisão automática de acessos",
  // Acessos
  exigir_2fa_admins: "Alterou a exigência de duas etapas dos administradores",
}

export function rotuloAcaoGestao(acao: string): string {
  return ROTULO_ACAO[acao] ?? acao
}

/** Avisos automáticos do e-mail (chave de email_avisos, ex.: "teto:2026-11:80"). */
export function descreverAvisoEmail(chave: string): string {
  const [tipo, ...resto] = chave.split(":")
  const nivel = resto[resto.length - 1]
  switch (tipo) {
    case "teto":
      return nivel === "100" ? "Aviso: os e-mails atingiram o teto mensal" : "Aviso: os e-mails chegaram a 80% do teto mensal"
    case "cota":
      return nivel === "100" ? "Aviso: um departamento atingiu a cota de e-mails" : "Aviso: um departamento chegou a 80% da cota de e-mails"
    case "rejeicao":
      return "Aviso: rejeição alta nos e-mails dos últimos 7 dias"
    case "chave":
      return "Aviso: chave da conta própria de e-mail recusada"
    case "remetente":
      return "Aviso: remetente fora dos domínios verificados"
    case "falhas":
      return "Aviso: os últimos e-mails falharam todos"
    default:
      return `Aviso: ${chave}`
  }
}

function lista(chaves: string[]): string {
  const rotulos = chaves.map((c) => ROTULO_PERMISSAO[c] ?? c)
  if (rotulos.length <= 4) return rotulos.join(", ")
  return `${rotulos.slice(0, 4).join(", ")} e mais ${rotulos.length - 4}`
}

/**
 * Mudança na linha de `permissoes` de uma pessoa (trilha de auditoria): o que
 * passou a ter e o que perdeu, com os rótulos do catálogo. Campos que não são
 * permissão (datas, ids) são ignorados.
 */
export function descreverMudancaPermissoes(
  operacao: string,
  antes: Record<string, unknown> | null,
  depois: Record<string, unknown> | null
): { deu: string[]; tirou: string[]; texto: string } {
  const eh = (k: string) => k in ROTULO_PERMISSAO
  const ligadas = (r: Record<string, unknown> | null) => new Set(Object.entries(r ?? {}).filter(([k, v]) => eh(k) && v === true).map(([k]) => k))
  const a = operacao === "INSERT" ? new Set<string>() : ligadas(antes)
  const d = operacao === "DELETE" ? new Set<string>() : ligadas(depois)
  const deu = [...d].filter((k) => !a.has(k)).sort()
  const tirou = [...a].filter((k) => !d.has(k)).sort()
  const partes: string[] = []
  if (deu.length) partes.push(`deu ${lista(deu)}`)
  if (tirou.length) partes.push(`tirou ${lista(tirou)}`)
  const texto =
    operacao === "DELETE"
      ? "Retirou todas as permissões"
      : partes.length
        ? partes.join("; ").replace(/^./, (c) => c.toUpperCase())
        : operacao === "INSERT"
          ? "Passou a ter acesso ao painel"
          : "Alterou o acesso"
  return { deu, tirou, texto }
}

/** Item da linha do tempo, pronto para a tela. */
export type ItemLinhaDoTempo = {
  id: string
  momento: string
  area: AreaLinhaDoTempo
  titulo: string
  detalhe: string | null
  /** Quem fez; null quando foi o sistema. */
  pessoa: string | null
  automatico: boolean
  link: string | null
}

/** Mais recente primeiro; empate pelo id, para a ordem não pular entre recargas. */
export function ordenarLinhaDoTempo(itens: ItemLinhaDoTempo[], limite: number): ItemLinhaDoTempo[] {
  return [...itens].sort((x, y) => (x.momento === y.momento ? y.id.localeCompare(x.id) : y.momento.localeCompare(x.momento))).slice(0, limite)
}

/** Dia (AAAA-MM-DD) em Brasília, para agrupar a lista. */
export function diaBrasilia(iso: string): string {
  return new Date(new Date(iso).getTime() - 3 * 3600_000).toISOString().slice(0, 10)
}
