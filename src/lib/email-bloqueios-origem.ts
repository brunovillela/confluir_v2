/**
 * ONDE ESTÁ O E-MAIL BLOQUEADO (Gestão › E-mail, 10/12/2026) — a parte pura.
 * O bloqueio é do endereço; o endereço mora num ou mais cadastros. Para a
 * Gestão corrigir na origem, cada lugar onde ele aparece vira uma "origem":
 * - editável daqui: os dois e-mails da ficha do filiado, os e-mails extras do
 *   filiado (os que vieram do sistema antigo) e o e-mail corporativo do vínculo;
 * - só com link: o e-mail de acesso de um usuário do painel (é o login dele:
 *   troca-se na tela do usuário);
 * - só informativo: listas de votação, oposição, inscrições em eventos e o
 *   cadastro de não filiado do portal (retratos de um momento ou trilha que
 *   não se reescreve).
 * Sem `server-only`: testada em tests/unidade/gestao-email-bloqueios-origem.spec.ts.
 */

export type TipoOrigemEmail =
  | "filiado_pessoal"
  | "filiado_corporativo"
  | "filiado_contato"
  | "vinculo"
  | "usuario"
  | "usuario_contato"
  | "apto"
  | "opositor"
  | "evento"
  | "portal_nao_filiado"

export type OrigemEmail = {
  tipo: TipoOrigemEmail
  /** Id do registro onde o e-mail está (a linha que se corrige). */
  id: string
  /** De quem é: nome da pessoa ou do evento. */
  nome: string | null
  /** Onde abrir o cadastro, se houver tela. */
  href: string | null
  /** Filiado a que o registro pertence (para anotar no prontuário). */
  filiacaoId?: string | null
}

const ROTULOS: Record<TipoOrigemEmail, string> = {
  filiado_pessoal: "Filiado (e-mail pessoal)",
  filiado_corporativo: "Filiado (e-mail corporativo)",
  filiado_contato: "Filiado (outros e-mails)",
  vinculo: "Vínculo de trabalho (e-mail corporativo)",
  usuario: "Usuário do painel (e-mail de acesso)",
  usuario_contato: "Usuário do painel (outros e-mails)",
  apto: "Lista de votação",
  opositor: "Oposição",
  evento: "Inscrição em evento",
  portal_nao_filiado: "Portal (não filiado)",
}

/** Os que a Gestão corrige daqui. O e-mail de acesso do usuário, não: é o login. */
const EDITAVEIS: ReadonlySet<TipoOrigemEmail> = new Set(["filiado_pessoal", "filiado_corporativo", "filiado_contato", "vinculo", "usuario_contato"])

export function rotuloOrigem(t: TipoOrigemEmail): string {
  return ROTULOS[t]
}

export function origemEditavel(t: TipoOrigemEmail): boolean {
  return EDITAVEIS.has(t)
}

/** Como o bloqueio guarda: minúsculas, sem espaço nas pontas. */
export function normEmail(v: unknown): string {
  return typeof v === "string" ? v.trim().toLowerCase() : ""
}

/** "Filiado (e-mail pessoal): Fulano" */
export function descreverOrigem(o: OrigemEmail): string {
  return o.nome ? `${rotuloOrigem(o.tipo)}: ${o.nome}` : rotuloOrigem(o.tipo)
}

/** Uma célula de planilha: as origens separadas por "; ", ou "sem cadastro". */
export function resumoOrigens(origens: OrigemEmail[]): string {
  if (origens.length === 0) return "Não encontrado nos cadastros (pode ter sido digitado num código de acesso ou formulário)"
  return [...new Set(origens.map(descreverOrigem))].join("; ")
}

/** Ordena as origens: as editáveis primeiro, depois pelo rótulo e o nome. */
export function ordenarOrigens(origens: OrigemEmail[]): OrigemEmail[] {
  const ordem = Object.keys(ROTULOS) as TipoOrigemEmail[]
  return [...origens].sort((a, b) => ordem.indexOf(a.tipo) - ordem.indexOf(b.tipo) || (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR"))
}

/**
 * Texto da confirmação antes de gravar: diz o que muda e onde. `novo` null é
 * excluir o endereço dos cadastros.
 */
export function textoConfirmacaoCorrecao(endereco: string, editaveis: OrigemEmail[], novo: string | null): string {
  const onde = [...new Set(editaveis.map(descreverOrigem))].join("; ")
  const n = editaveis.length
  const lugares = n === 1 ? "1 cadastro" : `${n} cadastros`
  if (novo === null) {
    return `Excluir ${endereco} de ${lugares}? (${onde}). Nos campos da ficha e do vínculo o e-mail fica em branco; nos outros e-mails, o registro é apagado. Não dá para desfazer daqui: o endereço antigo fica só no prontuário. O bloqueio continua.`
  }
  return `Trocar ${endereco} por ${novo} em ${lugares}? (${onde}). O sistema passa a mandar para o novo endereço, inclusive o código de acesso do portal. O bloqueio do endereço antigo continua.`
}
