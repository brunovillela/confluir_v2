/**
 * Congressos — entidades e cadeia de etapas (Fase 8A): regras puras.
 *
 * Indicação da delegação pela entidade (conferência das vagas e o texto que
 * o representante assina), taxa por pessoa ou rateio, percentual de origem
 * das propostas que vêm de outra etapa e a creche.
 *
 * Sem "server-only": testado em tests/unidade/congressos.spec.ts.
 */

import { semAcento } from "@/lib/texto"

// ── Indicação pela entidade ─────────────────────────────────────────────────

export type Indicado = { nome: string; cpf: string | null; categoria: string; papel: string }

/** Confere a lista da entidade com as vagas (titulares e suplentes por titular). */
export function conferirIndicacao(d: { vagas: number | null; suplentesPorTitular: number; indicados: { categoria: string }[] }): string[] {
  const problemas: string[] = []
  const titulares = d.indicados.filter((i) => i.categoria === "delegado").length
  const suplentes = d.indicados.filter((i) => i.categoria === "suplente").length
  if (d.vagas !== null && titulares > d.vagas) problemas.push(`São ${titulares} delegados para ${d.vagas} vaga(s) da entidade.`)
  const maxSuplentes = d.vagas !== null ? d.vagas * d.suplentesPorTitular : null
  if (maxSuplentes !== null && suplentes > maxSuplentes) problemas.push(`São ${suplentes} suplentes para ${maxSuplentes} vaga(s) de suplente.`)
  return problemas
}

/**
 * O texto que o representante legal assina: entidade, congresso e a lista
 * em ordem estável. O hash dele vai para a assinatura; se a lista mudar
 * depois, o hash deixa de conferir e a indicação precisa ser assinada de novo.
 */
export function textoDaIndicacao(d: { congresso: string; entidade: string; indicados: Indicado[] }): string {
  const linhas = [...d.indicados]
    .sort((a, b) => a.papel.localeCompare(b.papel, "pt-BR") || a.nome.localeCompare(b.nome, "pt-BR"))
    .map((i) => `${i.papel}: ${i.nome.trim()}${i.cpf ? ` (CPF ${i.cpf})` : ""}`)
  return [`Indicação da delegação de ${d.entidade.trim()} ao ${d.congresso.trim()}.`, ...linhas].join("\n")
}

/** CPF com 11 dígitos e dígitos verificadores corretos. */
export function cpfValido(cpf: string): boolean {
  const n = cpf.replace(/\D/g, "")
  if (n.length !== 11 || /^(\d)\1{10}$/.test(n)) return false
  const dv = (base: string, peso: number) => {
    const s = [...base].reduce((acc, d, i) => acc + Number(d) * (peso - i), 0)
    const r = (s * 10) % 11
    return r === 10 ? 0 : r
  }
  return dv(n.slice(0, 9), 10) === Number(n[9]) && dv(n.slice(0, 10), 11) === Number(n[10])
}

// ── Taxa e rateio ───────────────────────────────────────────────────────────

/**
 * Quem conta na taxa da entidade, nos dois modos (por pessoa e rateio): quem
 * a entidade manda para credenciar — delegado, nato e suplente (o suplente
 * credencia por conta própria, com prazo dele). Observador não é da delegação
 * da entidade. Só entra quem não está cancelado, recusado nem na espera.
 */
export function contaNaTaxa(categoria: string | null | undefined): boolean {
  return categoria === "delegado" || categoria === "nato" || categoria === "suplente"
}

/**
 * Quanto a entidade deve. Por pessoa: valor × pessoas da entidade que contam
 * na taxa (`contaNaTaxa`). Rateio: o valor total dividido pela proporção
 * dessas pessoas. `delegadosDaEntidade`/`delegadosTotal` são essa contagem.
 */
export function taxaDaEntidade(d: { modo: string; valor: number; delegadosDaEntidade: number; delegadosTotal: number }): number {
  if (d.modo === "pessoa") return Math.round(d.valor * d.delegadosDaEntidade * 100) / 100
  if (d.modo === "rateio") return d.delegadosTotal > 0 ? Math.round(((d.valor * d.delegadosDaEntidade) / d.delegadosTotal) * 100) / 100 : 0
  return 0
}

export type SituacaoTaxa = "isenta" | "paga" | "parcial" | "pendente"

export function situacaoDaTaxa(devido: number, pago: number | null, pagoEm: string | null): SituacaoTaxa {
  if (devido <= 0) return "isenta"
  if (!pagoEm) return "pendente"
  if (pago !== null && pago + 0.005 < devido) return "parcial"
  return "paga"
}

export const ROTULO_TAXA: Record<SituacaoTaxa, string> = { isenta: "Sem taxa", paga: "Paga", parcial: "Paga em parte", pendente: "Pendente" }

// ── Etapas ligadas ──────────────────────────────────────────────────────────

/**
 * Percentual a favor numa votação da plenária: sem oposição conta 100%;
 * crachá por contraste, sem contagem, não tem percentual.
 */
export function percentualAFavor(v: { forma: string; aFavor: number | null; contra: number | null; abstencao: number | null }): number | null {
  if (v.forma === "sem_oposicao") return 100
  if (v.aFavor === null || v.contra === null) return null
  const total = v.aFavor + v.contra + (v.abstencao ?? 0)
  return total > 0 ? Math.round((v.aFavor / total) * 10000) / 100 : null
}

/** Entra na etapa seguinte pelo mínimo? Sem percentual conhecido, só quando não há mínimo. */
export function entraPeloMinimo(percentual: number | null, minimo: number): boolean {
  if (minimo <= 0) return true
  return percentual !== null && percentual >= minimo
}

// ── Creche ──────────────────────────────────────────────────────────────────

/** Idade completa em anos numa data (o primeiro dia do congresso). */
export function idadeEm(nascimento: string, data: string): number {
  const [an, mn, dn] = nascimento.slice(0, 10).split("-").map(Number)
  const [ad, md, dd] = data.slice(0, 10).split("-").map(Number)
  let idade = ad - an
  if (md < mn || (md === mn && dd < dn)) idade--
  return idade
}

/**
 * A mesma criança já está na creche (nome igual, sem acento nem caixa, e a
 * mesma data de nascimento), talvez inscrita por outro responsável? Devolve a
 * inscrição que já existe. As canceladas não contam.
 */
export function criancaJaInscrita<T extends { nome: string; nascimento: string; situacao: string }>(lista: T[], nome: string, nascimento: string): T | null {
  const n = (v: string) => semAcento(v).replace(/\s+/g, " ")
  const alvo = n(nome)
  return lista.find((x) => x.situacao !== "cancelada" && x.nascimento.slice(0, 10) === nascimento.slice(0, 10) && n(x.nome) === alvo) ?? null
}

/** A criança cabe na creche? Fora da faixa não entra; sem vaga, vai para a lista de espera. */
export function inscricaoNaCreche(d: { idade: number; minima: number; maxima: number; vagas: number; inscritas: number }): {
  pode: boolean
  situacao?: "inscrita" | "lista_espera"
  motivo?: string
} {
  if (d.idade < d.minima || d.idade > d.maxima) return { pode: false, motivo: `A creche recebe crianças de ${d.minima} a ${d.maxima} anos.` }
  if (d.vagas > 0 && d.inscritas >= d.vagas) return { pode: true, situacao: "lista_espera", motivo: "As vagas da creche estão preenchidas: a criança fica na lista de espera." }
  return { pode: true, situacao: "inscrita" }
}
