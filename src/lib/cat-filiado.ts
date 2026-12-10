/**
 * Quem é o filiado de uma CAT — critério único da ligação automática (carga
 * de 10/12/2026, cadastro, importação e leitura de PDF).
 *
 * 1. CPF da CAT válido e igual ao de um único cadastro: é ele.
 * 2. Sem isso, nome completo (sem acento, maiúscula e pontuação) e data de
 *    nascimento iguais aos de um único cadastro — desde que os dois não tenham
 *    CPF válido diferente (aí são pessoas distintas).
 * Mais de um candidato, ou só o nome igual: não liga — fica para a tela da
 * CAT, com confirmação humana. Medido na base do Sindipetro em 10/12/2026:
 * sem conflito de CPF, sem data coringa e 79 de 79 com o empregador da CAT
 * igual à fonte do filiado.
 */
import { cpfConfiavel } from "@/lib/cpf"

export type CandidatoCat = {
  id: string
  cpf: string | null
  nome: string | null
  nascimento: string | null
}

export type DadosCat = {
  cpf: string | null
  nome: string | null
  nascimento: string | null
}

export type LigacaoCat = { filiadoId: string; criterio: "cpf" | "nome_nascimento" }

export function normalizarNome(nome: string | null | undefined): string {
  return String(nome ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z ]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function dia(data: string | null | undefined): string | null {
  const t = String(data ?? "").slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(t) ? t : null
}

/** `candidatos`: os cadastros com o mesmo CPF ou o mesmo nascimento da CAT. */
export function filiadoDaCat(cat: DadosCat, candidatos: CandidatoCat[]): LigacaoCat | null {
  const cpf = cpfConfiavel(cat.cpf)
  if (cpf) {
    const mesmos = candidatos.filter((c) => cpfConfiavel(c.cpf) === cpf)
    if (mesmos.length === 1) return { filiadoId: mesmos[0].id, criterio: "cpf" }
    if (mesmos.length > 1) return null
  }
  const nome = normalizarNome(cat.nome)
  const nascimento = dia(cat.nascimento)
  if (!nome || !nascimento) return null
  const iguais = candidatos.filter((c) => dia(c.nascimento) === nascimento && normalizarNome(c.nome) === nome)
  if (iguais.length !== 1) return null
  const outro = cpfConfiavel(iguais[0].cpf)
  if (cpf && outro && cpf !== outro) return null
  return { filiadoId: iguais[0].id, criterio: "nome_nascimento" }
}
