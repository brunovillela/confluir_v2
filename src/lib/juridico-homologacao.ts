/**
 * Homologação completa: listas fechadas, prazo, verbas e a regra da
 * desfiliação automática. Sem imports de servidor: formulários e testes usam
 * daqui.
 */

import type { MotivoDesfiliacao } from "@/lib/churn-constantes"

type Opcao = { readonly valor: string; readonly rotulo: string }
const rotuloDe = (lista: readonly Opcao[]) => (v: string | null | undefined) => lista.find((o) => o.valor === v)?.rotulo ?? null
const valido = (lista: readonly Opcao[]) => (v: string) => lista.some((o) => o.valor === v)

export const RESULTADOS = [
  { valor: "homologada", rotulo: "Homologada sem ressalvas" },
  { valor: "com_ressalvas", rotulo: "Homologada com ressalvas" },
  { valor: "recusada", rotulo: "Não homologada" },
] as const
export type ResultadoHomologacao = (typeof RESULTADOS)[number]["valor"]
export const rotuloResultado = rotuloDe(RESULTADOS)
export const resultadoValido = valido(RESULTADOS)

/** As chaves são gravadas: não renomear. */
export const VERBAS = [
  { valor: "saldo_salario", rotulo: "Saldo de salário" },
  { valor: "aviso_previo", rotulo: "Aviso prévio indenizado" },
  { valor: "decimo_terceiro", rotulo: "13º salário proporcional" },
  { valor: "ferias_vencidas", rotulo: "Férias vencidas + 1/3" },
  { valor: "ferias_proporcionais", rotulo: "Férias proporcionais + 1/3" },
  { valor: "horas_extras", rotulo: "Horas extras e reflexos" },
  { valor: "adicionais", rotulo: "Adicionais (noturno, periculosidade, insalubridade)" },
  { valor: "fgts", rotulo: "FGTS do mês e da rescisão" },
  { valor: "multa_fgts", rotulo: "Multa do FGTS" },
  { valor: "plr", rotulo: "PLR proporcional" },
  { valor: "multa_477", rotulo: "Multa por atraso no pagamento (art. 477)" },
  { valor: "outra", rotulo: "Outra verba" },
] as const
export const rotuloVerba = rotuloDe(VERBAS)
export const verbaValida = valido(VERBAS)

export const IRREGULARIDADES = [
  { valor: "pagamento_atrasado", rotulo: "Pagamento fora do prazo" },
  { valor: "documentos_atrasados", rotulo: "Documentos fora do prazo ou não entregues" },
  { valor: "verba_a_menor", rotulo: "Verba paga a menor" },
  { valor: "verba_nao_paga", rotulo: "Verba não paga" },
  { valor: "fgts_nao_depositado", rotulo: "FGTS não depositado" },
  { valor: "multa_fgts_nao_paga", rotulo: "Multa do FGTS não paga" },
  { valor: "desconto_indevido", rotulo: "Desconto indevido" },
  { valor: "act_descumprido", rotulo: "Cláusula do acordo coletivo descumprida" },
  { valor: "estabilidade", rotulo: "Dispensa durante estabilidade" },
  { valor: "exame_demissional", rotulo: "Falta do exame demissional" },
  { valor: "motivo_divergente", rotulo: "Motivo da rescisão não corresponde ao que houve" },
  { valor: "outra", rotulo: "Outra irregularidade" },
] as const
export const rotuloIrregularidade = rotuloDe(IRREGULARIDADES)
export const irregularidadeValida = valido(IRREGULARIDADES)

export const FILTROS_SITUACAO = [
  { valor: "irregularidade", rotulo: "Com irregularidade em aberto" },
  { valor: "com_ressalvas", rotulo: "Homologadas com ressalvas" },
  { valor: "recusada", rotulo: "Não homologadas" },
  { valor: "fora_prazo", rotulo: "Pagas ou entregues fora do prazo" },
] as const
export const filtroSituacaoValido = valido(FILTROS_SITUACAO)

// ── Prazo da rescisão ────────────────────────────────────────────────────────

/** CLT, art. 477, § 6º: até dez dias a partir do término do contrato. */
export const DIAS_PRAZO_RESCISAO = 10

const dia = (iso: string) => Date.parse(`${iso}T00:00:00Z`)
const somarDias = (iso: string, n: number) => new Date(dia(iso) + n * 86_400_000).toISOString().slice(0, 10)

export type PrazoRescisao = { limite: string; atrasoPagamento: number | null; atrasoDocumentos: number | null }

/** Conta corrida a partir da data da demissão. Atraso nulo = data não informada; 0 = no prazo. */
export function prazoRescisao(h: {
  data_demissao: string | null
  data_pagamento: string | null
  data_entrega_documentos: string | null
}): PrazoRescisao | null {
  if (!h.data_demissao) return null
  const limite = somarDias(h.data_demissao, DIAS_PRAZO_RESCISAO)
  const atraso = (d: string | null) => (d ? Math.max(0, Math.round((dia(d) - dia(limite)) / 86_400_000)) : null)
  return { limite, atrasoPagamento: atraso(h.data_pagamento), atrasoDocumentos: atraso(h.data_entrega_documentos) }
}

// ── Verbas ───────────────────────────────────────────────────────────────────

export type Verba = { verba: string; descricao: string | null; valor_termo: number | null; valor_devido: number | null }

/** O que faltou pagar numa verba; sem o valor devido, não dá para dizer. */
export function diferencaVerba(v: Pick<Verba, "valor_termo" | "valor_devido">): number | null {
  if (v.valor_devido === null) return null
  return Math.max(0, Math.round((v.valor_devido - (v.valor_termo ?? 0)) * 100) / 100)
}

export function totaisVerbas(verbas: Verba[]): { termo: number; devido: number; diferenca: number } {
  const soma = (f: (v: Verba) => number) => Math.round(verbas.reduce((s, v) => s + f(v), 0) * 100) / 100
  return {
    termo: soma((v) => v.valor_termo ?? 0),
    devido: soma((v) => v.valor_devido ?? 0),
    diferenca: soma((v) => diferencaVerba(v) ?? 0),
  }
}

// ── Desfiliação a partir da homologação ──────────────────────────────────────

export const MODOS_DESFILIACAO = [
  {
    valor: "desligada",
    rotulo: "Não mexer na filiação",
    efeito: "A homologação fica só no Jurídico. O vínculo com a empresa continua aberto até alguém encerrar pela ficha.",
  },
  {
    valor: "confirmacao",
    rotulo: "Propor e esperar a confirmação",
    efeito: "Cada homologação de filiado com vínculo aberto na empresa vira uma proposta. Nada muda no cadastro até alguém da Gestão da filiação confirmar.",
  },
  {
    valor: "automatica",
    rotulo: "Desfiliar ao salvar a homologação",
    efeito:
      "Ao registrar ou editar uma homologação, o vínculo com a empresa é encerrado na data da demissão. Sem outro vínculo aberto, a pessoa passa a Inativo. Os casos com dúvida continuam como proposta.",
  },
] as const
export type ModoDesfiliacao = (typeof MODOS_DESFILIACAO)[number]["valor"]
export const modoDesfiliacaoValido = (v: string): v is ModoDesfiliacao => valido(MODOS_DESFILIACAO)(v)

/** Motivo de rescisão (MOTIVOS_RESCISAO) em que a pessoa não passa a Inativo. */
export const FALECIMENTO = "Falecimento do empregado"

/** O motivo que vai para o vínculo, na lista usada pelo indicador de saídas. */
export function motivoDaDesfiliacao(motivoRescisao: string | null): MotivoDesfiliacao {
  return motivoRescisao === FALECIMENTO ? "falecimento" : "desligamento"
}

export type Candidato = {
  vinculo_id: string
  vinculo_filiado_id: string
  vinculo_inicio: string | null
  candidatos: number
  outros_abertos: number
  tem_ativo: boolean
  paga_direto: boolean
}

export type Decisao =
  | { agir: true; vinculoId: string; data: string; inativar: boolean }
  | { agir: false; porque: string }

/**
 * A regra automática só age quando não há dúvida. O que ela deixa passar fica
 * como proposta, com o motivo na tela.
 */
export function decidirAutomatica(
  h: { data_demissao: string | null; resultado: string | null; motivo: string | null; desfiliacao_desfeita_em: string | null; legado: boolean },
  candidatos: Candidato[]
): Decisao {
  const nao = (porque: string): Decisao => ({ agir: false, porque })
  const c = candidatos[0]
  if (!c) return nao("Nenhum vínculo aberto com esta empresa.")
  if (h.legado) return nao("A homologação veio do sistema anterior.")
  if (h.desfiliacao_desfeita_em) return nao("A desfiliação desta homologação já foi desfeita ou reaberta uma vez.")
  if (h.resultado === "recusada") return nao("A rescisão não foi homologada.")
  if (!h.data_demissao) return nao("Falta a data da demissão.")
  if (candidatos.length > 1) return nao("Há mais de um vínculo aberto com esta empresa.")
  if (h.motivo === FALECIMENTO) return nao("Falecimento: a condição do cadastro é outra e precisa ser ajustada na ficha.")
  const inativar = c.outros_abertos === 0 && c.tem_ativo
  if (inativar && c.paga_direto) return nao("A pessoa paga por Pix ou boleto e pode continuar filiada sem a empresa.")
  return { agir: true, vinculoId: c.vinculo_id, data: h.data_demissao, inativar }
}
